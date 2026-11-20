import { z } from 'zod';
import type { Capability } from './contracts';

const identifier = z.string().min(1).max(64);
const source = {
  documentId: identifier.optional().describe('Documento do Cofre. Informe este ou attachmentId.'),
  attachmentId: z.string().uuid().optional().describe('Anexo desta conversa. Informe este ou documentId.'),
};
const edits = z.array(z.record(z.string(), z.unknown())).min(1).max(500).describe('Alterações no formato da skill legal-docx-revisor; key vem do id devolvido por k5_docx_read.');
const expectHash = z.string().min(8).max(128).describe('docHash devolvido por k5_docx_read; recusa se o arquivo mudou depois da leitura.');
const destination = {
  scope: z.enum(['library', 'case']), caseId: identifier.optional(), folderId: identifier.nullish(),
  fileName: z.string().trim().min(1).max(180).optional().describe('Nome do novo arquivo. Sem nome, usa o do original com "revisado".'),
};
const author = z.string().trim().min(2).max(120);
const savedDocument = z.object({
  id: z.string(), name: z.string(), caseId: z.string().nullable(), caseName: z.string().nullable(),
  folderId: z.string().nullable(), scope: z.enum(['library', 'case']), status: z.enum(['queued', 'processing', 'ready', 'failed']),
  progress: z.number(), errorMessage: z.string().nullable(), sourceCount: z.number(), createdAt: z.string(),
  version: z.number().optional(),
});
const saved = z.object({ document: savedDocument, warnings: z.array(z.string()) });

/** Tracked-change revision of a DOCX through z.ai's legal-dxe. The original is never changed. */
export const docxRevisionCapabilities = {
  k5_docx_read: { module: 'vault', effect: 'read', exposure: 'document', publish: ['agent'],
    description: 'Lê um DOCX do Cofre ou anexo da conversa para revisão: devolve a visão com o id de cada parágrafo e o docHash. O arquivo é enviado ao serviço de revisão de Word do z.ai. Carregue a skill legal-docx-revisor antes.',
    input: z.object({ ...source, part: z.string().trim().max(40).default('document').describe('document, header:rIdN, footer:rIdN, footnotes, endnotes ou styles.') }),
    output: z.object({ view: z.string(), docHash: z.string(), part: z.string() }) },
  k5_docx_inspect: { module: 'vault', effect: 'read', exposure: 'document', publish: ['agent'],
    description: 'Lista as alterações rastreadas, os comentários ou os cabeçalhos e rodapés de um DOCX. Use depois de k5_docx_save para conferir o resultado.',
    input: z.object({ ...source, what: z.enum(['revisions', 'comments', 'headers_footers']).default('revisions') }),
    output: z.object({ result: z.record(z.string(), z.unknown()) }) },
  k5_docx_validate: { module: 'vault', effect: 'read', exposure: 'document', publish: ['agent'],
    description: 'Confere um lote de alterações sem gerar arquivo. Se ok for false, error aponta edit[N] e o motivo; corrija e valide de novo antes de k5_docx_save.',
    input: z.object({ ...source, edits, expectHash }),
    output: z.object({ ok: z.boolean(), error: z.string().nullable() }) },
  k5_docx_save: { module: 'vault', effect: 'write', exposure: 'document', publish: ['agent'],
    description: 'Aplica um lote de alterações com controle de alterações e comentários e salva o resultado como novo arquivo no Cofre. O original não muda. O lote é tudo ou nada. author é o nome indicado pela pessoa; sem indicação, pergunte.',
    input: z.object({ ...source, edits, expectHash, author, ...destination }),
    output: saved },
  k5_docx_transform: { module: 'vault', effect: 'write', exposure: 'document', publish: ['agent'],
    description: 'Aceita ou rejeita alterações rastreadas de um DOCX e salva o resultado como novo arquivo no Cofre. O original não muda. Sem ids, vale para todas.',
    input: z.object({ ...source, op: z.enum(['accept', 'reject']), ids: z.array(z.number().int()).max(5000).optional(), author: author.optional(), ...destination }),
    output: saved },
  k5_docx_ensure_part: { module: 'vault', effect: 'write', exposure: 'document', publish: ['agent'],
    description: 'Cria cabeçalho ou rodapé em um DOCX que não tem e salva o resultado como novo arquivo no Cofre, de onde a revisão continua. O original não muda.',
    input: z.object({ ...source, part: z.enum(['header', 'footer']), kind: z.enum(['default', 'first', 'even']).default('default'), ...destination }),
    output: saved },
} as const satisfies Record<string, Capability>;
