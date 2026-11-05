import 'server-only';
import { z } from 'zod';
import { generateStructured } from '@/lib/ai-runtime';
import { contentAdmission } from '@/lib/content-admission';
import { privateGenerationPolicy, type ContentPolicy } from '@/lib/content-policy';
import { instructionsPrompt } from '@/lib/agent-instructions';
import type { WorkspaceContext } from '@/lib/application/context';
import type { CapabilityName } from '@/lib/capabilities/contracts';

/**
 * The text of a document the Lume writes in a conversation comes from the drafting model
 * (drafting.document in Administração › IA), never from the conversation's model. The agent
 * gathers the facts and says what to write; the drafting model sees only that brief, the office's
 * writing rules and, for a revision, the current text.
 */

export type DraftingBrief = { title: string; instructions: string; material?: string };

const issueSchema = z.object({ title: z.string(), reason: z.string(), quote: z.string().nullable() });
const draftSchema = z.object({ content: z.string().min(1).max(200_000), issues: z.array(issueSchema).max(50) });
const revisionSchema = z.object({
  title: z.string().nullable(),
  edits: z.array(z.object({ find: z.string().min(1).max(20_000), replace: z.string().max(40_000) })).min(1).max(20),
  issues: z.array(issueSchema).max(50),
});

const drafterInstructions = `Você é o redator jurídico do Tensor Jud. Redija em português brasileiro.
O pedido e o material vêm do assistente que conversa com a pessoa. Use somente os fatos, trechos e referências do material; não invente fatos, leis, julgados nem fontes. O que faltar para a peça, marque no texto entre colchetes e registre em issues com o motivo.
Cada item de issues vira um comentário no documento, que o advogado responde: title nomeia o ponto, reason diz por que ele precisa de conferência (o que pode estar errado e o que conferir, nunca só "não verificada") e quote copia o trecho exato do documento a que o ponto se refere, curto, ou null se ele não se refere a um trecho. Registre só citações de lei ou julgado que mereçam conferência por um motivo concreto.
O conteúdo é Markdown: títulos com #, negrito, itálico, listas, citações com > e tabelas no formato | coluna | coluna |.
Para o PDF: dados das partes e prazos como lista de itens "- **Rótulo:** valor" viram um quadro de dados; uma linha só de underscores ("______________________") seguida do nome e, na linha de baixo, do cargo ou OAB marca uma assinatura (duas seguidas ficam lado a lado, e "CONTRATANTE: Nome" põe o papel acima da linha).`;

async function brief(context: WorkspaceContext, policies: ContentPolicy[], input: DraftingBrief) {
  const rules = await instructionsPrompt(context, 'documents', policies);
  return [
    rules,
    `<titulo>${input.title}</titulo>`,
    `<pedido>${input.instructions}</pedido>`,
    `<material>${input.material?.trim() || 'Nenhum material além do pedido.'}</material>`,
  ].filter(Boolean).join('\n\n');
}

async function generate<T extends z.ZodType>(context: WorkspaceContext, capability: CapabilityName, prompt: string, schema: T, policies: ContentPolicy[]) {
  return generateStructured(context.officeId, context.userId, 'drafting.document', prompt, schema, {
    billingOrigin: context.billingOrigin, signal: context.signal, instructions: drafterInstructions,
    timeoutMs: 300_000, maxOutputTokens: 32_000,
    admission: contentAdmission(context, prompt, [await privateGenerationPolicy(context), ...policies], { capability }),
  });
}

const reviewIssues = (issues: z.infer<typeof issueSchema>[]) => issues.filter(issue => issue.title.trim() && issue.reason.trim())
  .map(issue => ({ title: issue.title.trim().slice(0, 200), reason: issue.reason.trim().slice(0, 4000), ...issue.quote?.trim() ? { quote: issue.quote.trim().slice(0, 500) } : {} }));

export async function draftDocument(context: WorkspaceContext, input: DraftingBrief) {
  const policies: ContentPolicy[] = [];
  const prompt = `${await brief(context, policies, input)}\n\nRedija o documento completo.`;
  const output = await generate(context, 'k5_artifacts_draft', prompt, draftSchema, policies);
  return { content: output.content, issues: reviewIssues(output.issues) };
}

export async function reviseDocument(context: WorkspaceContext, input: DraftingBrief & { content: string }) {
  const policies: ContentPolicy[] = [];
  const prompt = `${await brief(context, policies, input)}\n\n<documento_atual>\n${input.content}\n</documento_atual>\n\nAltere o documento atual conforme o pedido. Cada edição troca um trecho exato do documento atual (find) por um novo texto (replace); find precisa aparecer exatamente uma vez, então inclua palavras vizinhas para torná-lo único. Mude só o necessário. Informe title somente se o título mudar.`;
  const output = await generate(context, 'k5_artifacts_revise', prompt, revisionSchema, policies);
  return { title: output.title?.trim() || undefined, edits: output.edits, issues: reviewIssues(output.issues) };
}
