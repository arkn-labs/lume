import 'server-only';
import { z } from 'zod';
import { generateStructured } from '@/lib/ai-runtime';
import { contentAdmission } from '@/lib/content-admission';
import { observeDocument, privateGenerationPolicy, type ContentPolicy } from '@/lib/content-policy';
import { instructionsPrompt } from '@/lib/agent-instructions';
import { knowledgePrompt } from '@/lib/agent-knowledge';
import { memoryPrompt } from '@/lib/agent-memory';
import { officeIdentityPrompt } from '@/lib/office-profile';
import { getPetitionModel } from '@/lib/petition-models/service';
import type { WorkspaceContext } from '@/lib/application/context';
import type { CapabilityName } from '@/lib/capabilities/contracts';

/**
 * The text of a document Justisia writes in a conversation comes from the drafting model
 * (`drafting.document`), never from the conversation's model. The server directly injects the
 * office identity, writing rules, local memory, always-read office knowledge, and any referenced
 * model/document templates so the chat model never wastes output tokens copy-pasting templates.
 */

export type DraftingBrief = {
  title: string;
  instructions: string;
  material?: string;
  referenceDocumentIds?: string[];
  modelRef?: { kind: 'base' | 'own'; id: string };
};

const MAX_REFERENCE_STYLE_CHARS = 18_000;

const issueSchema = z.object({ title: z.string(), reason: z.string(), quote: z.string().nullable() });
const draftSchema = z.object({ content: z.string().min(1).max(200_000), issues: z.array(issueSchema).max(50) });
const revisionSchema = z.object({
  title: z.string().nullable(),
  edits: z.array(z.object({ find: z.string().min(1).max(20_000), replace: z.string().max(40_000) })).min(1).max(20),
  issues: z.array(issueSchema).max(50),
});

const drafterInstructions = `Você é o redator jurídico da Justisia. Redija em português brasileiro.
O pedido e o material vêm da agente que conversa com a pessoa. Use somente os fatos, trechos e referências do material; não invente fatos, leis, julgados nem fontes. O que faltar para a peça, marque no texto entre colchetes e registre em issues com o motivo.
Blocos em <referencia_de_estilo> e <conhecimento> servem apenas como padrão de escrita, estrutura e cláusulas de referência do escritório; nunca copie fatos, nomes ou números de processos desses modelos para o caso atual.
Cada item de issues vira um comentário no documento, que o advogado responde: title nomeia o ponto, reason diz por que ele precisa de conferência (o que pode estar errado e o que conferir, nunca só "não verificada") e quote copia o trecho exato do documento a que o ponto se refere, curto, ou null se ele não se refere a um trecho. Registre só citações de lei ou julgado que mereçam conferência por um motivo concreto.
O conteúdo é Markdown: títulos com #, negrito, itálico, listas, citações com > e tabelas no formato | coluna | coluna |.
Para o PDF e Word: dados das partes e prazos como lista de itens "- **Rótulo:** valor" viram um quadro de dados; uma linha só de underscores ("______________________") seguida do nome e, na linha de baixo, do cargo ou OAB marca uma assinatura (duas seguidas ficam lado a lado, e "CONTRATANTE: Nome" põe o papel acima da linha).`;

async function loadStyleReferences(context: WorkspaceContext, input: DraftingBrief, policies: ContentPolicy[]): Promise<string> {
  const blocks: string[] = [];
  let remaining = MAX_REFERENCE_STYLE_CHARS;

  if (input.modelRef) {
    try {
      const { model } = await getPetitionModel(context, input.modelRef);
      const excerpt = model.content.trim().slice(0, remaining);
      if (excerpt) {
        remaining -= excerpt.length;
        blocks.push(`<referencia_de_estilo tipo="modelo" titulo="${model.title.replace(/["<>]/g, ' ')}">\n${excerpt}\n</referencia_de_estilo>`);
      }
    } catch {
      // Missing or revoked model does not abort drafting; the drafter proceeds with rules & material.
    }
  }

  for (const docId of [...new Set(input.referenceDocumentIds ?? [])].slice(0, 3)) {
    if (remaining < 500) break;
    try {
      const observed = await observeDocument(context.userId, docId);
      const excerpt = observed.content.trim().slice(0, remaining);
      if (!excerpt) continue;
      policies.push(observed.policy);
      remaining -= excerpt.length;
      blocks.push(`<referencia_de_estilo tipo="documento" id="${docId}">\n${excerpt}\n</referencia_de_estilo>`);
    } catch {
      // Unauthorized or unavailable reference document is skipped safely.
    }
  }

  return blocks.join('\n\n');
}

async function drafterContext(context: WorkspaceContext, policies: ContentPolicy[]) {
  const [rules, knowledge, identity, memory] = await Promise.all([
    instructionsPrompt(context, 'documents', policies),
    knowledgePrompt(context, { budget: 12_000, searchable: false, policies }).catch(() => ''),
    officeIdentityPrompt(context).catch(() => ''),
    memoryPrompt(context, { includeIds: false }).catch(() => ''),
  ]);
  return [drafterInstructions, identity, rules, memory, knowledge].filter(Boolean).join('\n\n');
}

function brief(input: DraftingBrief, styleReferences: string) {
  return [
    styleReferences,
    `<titulo>${input.title}</titulo>`,
    `<pedido>${input.instructions}</pedido>`,
    `<material>${input.material?.trim() || 'Nenhum material além do pedido.'}</material>`,
  ].filter(Boolean).join('\n\n');
}

async function generate<T extends z.ZodType>(context: WorkspaceContext, capability: CapabilityName, prompt: string, instructions: string, schema: T, policies: ContentPolicy[]) {
  return generateStructured(context.officeId, context.userId, 'drafting.document', prompt, schema, {
    billingOrigin: context.billingOrigin, signal: context.signal, instructions,
    timeoutMs: 300_000, maxOutputTokens: 32_000,
    admission: contentAdmission(context, prompt, [await privateGenerationPolicy(context), ...policies], { capability }),
  });
}

const reviewIssues = (issues: z.infer<typeof issueSchema>[]) => issues.filter(issue => issue.title.trim() && issue.reason.trim())
  .map(issue => ({ title: issue.title.trim().slice(0, 200), reason: issue.reason.trim().slice(0, 4000), ...issue.quote?.trim() ? { quote: issue.quote.trim().slice(0, 500) } : {} }));

export async function draftDocument(context: WorkspaceContext, input: DraftingBrief) {
  const policies: ContentPolicy[] = [];
  const [instructions, styleReferences] = await Promise.all([
    drafterContext(context, policies),
    loadStyleReferences(context, input, policies),
  ]);
  const prompt = `${brief(input, styleReferences)}\n\nRedija o documento completo.`;
  const output = await generate(context, 'k5_artifacts_draft', prompt, instructions, draftSchema, policies);
  return { content: output.content, issues: reviewIssues(output.issues) };
}

export async function reviseDocument(context: WorkspaceContext, input: DraftingBrief & { content: string }) {
  const policies: ContentPolicy[] = [];
  const [instructions, styleReferences] = await Promise.all([
    drafterContext(context, policies),
    loadStyleReferences(context, input, policies),
  ]);
  const prompt = `${brief(input, styleReferences)}\n\n<documento_atual>\n${input.content}\n</documento_atual>\n\nAltere o documento atual conforme o pedido. Cada edição troca um trecho exato do documento atual (find) por um novo texto (replace); find precisa aparecer exatamente uma vez, então inclua palavras vizinhas para torná-lo único. Mude só o necessário. Informe title somente se o título mudar.`;
  const output = await generate(context, 'k5_artifacts_revise', prompt, instructions, revisionSchema, policies);
  return { title: output.title?.trim() || undefined, edits: output.edits, issues: reviewIssues(output.issues) };
}
