import { z } from 'zod';
import { portalEnvelopeDto } from '../sign/portal-contract';
import { clientId, optionalPortalCaseId, portalCaseId } from './contracts';

/*
 * What the portal carries beyond files and charges: documents to sign, the conversation with the
 * office and the tasks the lawyer asks of the client. Office-side operations take a clientId the
 * session's office owns; client-side ones take the access id of the client's own session.
 * Neither id is authorization: the services re-read the owner from the session.
 */
const id = z.string().uuid();
const instant = z.iso.datetime({ offset: true });

/** The sentence the client agrees to. It is stored with the signature, word for word. */
export const SIGNATURE_ACCEPTANCE_TEXT = 'Li o documento e concordo com o seu conteúdo. Declaro que este nome digitado me identifica e que este aceite eletrônico tem o mesmo efeito de uma assinatura minha neste documento.';

export const signatureDto = z.object({
  id, fileId: id, fileName: z.string(), title: z.string(), message: z.string().nullable(), caseId: portalCaseId.nullable(),
  state: z.enum(['pending', 'signed', 'cancelled']), documentSha256: z.string(),
  requestedAt: instant, firstViewedAt: instant.nullable(), signedAt: instant.nullable(),
  signerName: z.string().nullable(), cancelledAt: instant.nullable(), documentUrl: z.string(),
});
export const clientSignatureDto = signatureDto;
/** The office also sees where the acceptance came from. */
export const officeSignatureDto = signatureDto.extend({
  signerEmail: z.string().nullable(), signerIp: z.string().nullable(), signerUserAgent: z.string().nullable(), acceptanceText: z.string().nullable(),
});

export const taskFileDto = z.object({ id, name: z.string(), url: z.string(), itemId: id.nullable(), caseId: portalCaseId.nullable(), currentSubmission: z.boolean() });
export const taskReviewState = z.enum(['pending', 'submitted', 'accepted', 'returned']);
export const portalTaskItemDto = z.object({
  id, title: z.string(), position: z.number().int().nonnegative(), state: taskReviewState,
  returnReason: z.string().nullable(), files: z.array(taskFileDto),
});
export const portalTaskDto = z.object({
  id, title: z.string(), description: z.string().nullable(), dueOn: z.iso.date().nullable(), wantsFile: z.boolean(),
  state: z.enum(['open', 'done', 'cancelled']), version: z.number().int(), createdAt: instant, doneAt: instant.nullable(),
  overdue: z.boolean(), files: z.array(taskFileDto), caseId: portalCaseId.nullable(),
  reviewState: taskReviewState, returnReason: z.string().nullable(), items: z.array(portalTaskItemDto),
});

export const portalMessageDto = z.object({ id, from: z.enum(['client', 'office']), senderName: z.string(), body: z.string(), createdAt: instant, readAt: instant.nullable() });
export const portalThreadDto = z.object({ messages: z.array(portalMessageDto), unread: z.number().int().nonnegative() });

export const clientWorkDto = z.object({ signatures: z.array(clientSignatureDto), envelopes: z.array(portalEnvelopeDto).optional(), tasks: z.array(portalTaskDto), unreadMessages: z.number().int().nonnegative() });
export const portalWorkDto = z.object({
  signatures: z.array(officeSignatureDto), tasks: z.array(portalTaskDto),
  vaultDocuments: z.array(z.object({ id: z.string(), name: z.string() })),
  messages: z.object({ unread: z.number().int().nonnegative(), total: z.number().int().nonnegative() }),
});

const fullName = z.string().trim().min(5, 'Digite o nome completo.').max(160)
  .refine(value => value.split(/\s+/).filter(Boolean).length >= 2, 'Digite o nome completo.');
export const signDocumentInput = z.object({ fullName, accept: z.literal(true, { error: 'Marque que leu e concorda para assinar.' }) });
export const requestSignatureInput = z.object({
  clientId, fileId: id, title: z.string().trim().min(1).max(200), message: z.string().trim().max(1000).optional(), idempotencyKey: id, caseId: optionalPortalCaseId,
});
export const sendForSignatureInput = z.object({
  clientId, title: z.string().trim().min(1).max(200), message: z.string().trim().max(1000).optional(), idempotencyKey: id, caseId: optionalPortalCaseId,
  source: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('file'), fileId: id }),
    z.object({ kind: z.literal('vault'), documentId: z.string().min(1).max(64) }),
    z.object({ kind: z.literal('artifact'), artifactId: z.string().min(1).max(64), version: z.number().int().positive() }),
  ]),
});
export const cancelSignatureInput = z.object({ clientId, requestId: id });

export const createTaskInput = z.object({
  clientId, title: z.string().trim().min(1).max(160), description: z.string().trim().max(2000).optional(),
  dueOn: z.iso.date().optional(), wantsFile: z.boolean().default(false), idempotencyKey: id, caseId: optionalPortalCaseId,
  items: z.array(z.object({ title: z.string().trim().min(1).max(160) })).max(20).default([]),
});
export const taskActionInput = z.object({ clientId, taskId: id, version: z.number().int().positive() });
const reviewTarget = taskActionInput.extend({ itemId: id.optional() });
export const reviewTaskInput = z.discriminatedUnion('decision', [
  reviewTarget.extend({ decision: z.literal('accept') }),
  reviewTarget.extend({ decision: z.literal('return'), reason: z.string().trim().min(1).max(300) }),
]);
export const completeTaskInput = z.object({ taskId: id });

export const messageBody = z.string().trim().min(1, 'Escreva a mensagem.').max(4000, 'A mensagem pode ter até 4.000 caracteres.');
export const sendOfficeMessageInput = z.object({ clientId, body: messageBody, idempotencyKey: id });
export const sendClientMessageInput = z.object({ body: messageBody, idempotencyKey: id });

export type ClientWork = z.output<typeof clientWorkDto>;
export type PortalWork = z.output<typeof portalWorkDto>;
export type PortalThread = z.output<typeof portalThreadDto>;
export type PortalTask = z.output<typeof portalTaskDto>;
export type SendForSignature = z.input<typeof sendForSignatureInput>;
export type OfficeSignature = z.output<typeof officeSignatureDto>;
export type ClientSignature = z.output<typeof clientSignatureDto>;
/** A task's situation in the office's words. */
export const portalTaskStateWords = { open: 'Aberta', done: 'Feita pelo cliente', cancelled: 'Cancelada' } as const satisfies Record<PortalTask['state'], string>;

/** A signature request's state in one word, and in a sentence with who signed and whether the client opened it. */
export const signatureStateWords = { pending: 'Pendente', signed: 'Assinado', cancelled: 'Cancelado' } as const satisfies Record<OfficeSignature['state'], string>;
export function signatureStatus(signature: OfficeSignature, when: (instant: string) => string) {
  if (signature.state === 'signed') return `Assinado por ${signature.signerName} em ${when(signature.signedAt!)}`;
  if (signature.state === 'cancelled') return 'Pedido cancelado';
  return signature.firstViewedAt ? `Aguardando assinatura · o cliente abriu o documento em ${when(signature.firstViewedAt)}` : 'Aguardando assinatura · o cliente ainda não abriu o documento';
}
/** The signed file's hash, shortened for reading: the start and the end. */
export const shortHash = (hash: string) => `${hash.slice(0, 12)}…${hash.slice(-6)}`;
/** The signer's browser without the parenthesised platform details. */
export const browserName = (agent: string | null) => (agent ? agent.replace(/\s*\(.*?\)\s*/g, ' ').trim().slice(0, 80) : null);
