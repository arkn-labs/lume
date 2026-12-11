import { z } from 'zod';
import { quoteStates, quoteStatuses } from './negotiation';
import { proposalContentDto } from './quote-document';

/*
 * What crosses the wire while a proposal is negotiated. Office operations name a proposal of the
 * session's own office and person; portal operations name one published to the session's client.
 * Neither id is authorization: the services look the proposal up again from the session.
 */
const id = z.string().uuid();
const instant = z.string();
const day = z.iso.date();
const key = z.string().uuid();
const cents = z.number().int().min(1).max(99_999_999_999);
export const proposalMessage = z.string().trim().min(1, 'Escreva a mensagem.').max(4000, 'A mensagem pode ter até 4.000 caracteres.');

export const sendQuoteInput = z.object({ id, version: z.number().int().positive(), message: z.string().trim().max(4000).optional(), idempotencyKey: key });
export const replyQuoteInput = z.object({ id, body: proposalMessage, idempotencyKey: key });
export const withdrawQuoteInput = z.object({ id, idempotencyKey: key });
export const officeNegotiationInput = z.discriminatedUnion('operation', [
  sendQuoteInput.extend({ operation: z.literal('send') }),
  replyQuoteInput.extend({ operation: z.literal('reply') }),
  withdrawQuoteInput.extend({ operation: z.literal('withdraw') }),
]);

const fullName = z.string().trim().min(5, 'Digite o nome completo.').max(160)
  .refine(value => value.split(/\s+/).filter(Boolean).length >= 2, 'Digite o nome completo.');
export const answerProposalInput = z.object({
  body: proposalMessage,
  /** A counter-offer, when the client names one: a different total and/or other payment conditions. */
  proposedTotalCents: cents.optional(),
  proposedPaymentTerms: z.string().trim().min(1).max(2000, 'As condições podem ter até 2.000 caracteres.').optional(),
  idempotencyKey: key,
});
export const acceptProposalInput = z.object({
  version: z.number().int().positive(), contentSha256: z.string().regex(/^[0-9a-f]{64}$/),
  fullName, accept: z.literal(true, { error: 'Marque que leu e concorda para aceitar.' }), idempotencyKey: key,
});
export const declineProposalInput = z.object({ reason: z.string().trim().max(1000, 'O motivo pode ter até 1.000 caracteres.').optional(), idempotencyKey: key });
export const portalProposalAction = z.discriminatedUnion('action', [
  answerProposalInput.extend({ action: z.literal('answer') }),
  acceptProposalInput.extend({ action: z.literal('accept') }),
  declineProposalInput.extend({ action: z.literal('decline') }),
]);

export const negotiationEventKinds = ['sent', 'office_message', 'withdrawn', 'client_message', 'accepted', 'declined'] as const;
const eventFields = {
  kind: z.enum(negotiationEventKinds), version: z.number().int().positive(), author: z.enum(['office', 'client']),
  body: z.string().nullable(), proposedTotalCents: z.number().int().nullable(), proposedPaymentTerms: z.string().nullable(), at: instant,
};
/** The office reads who wrote each step. */
export const officeNegotiationEventDto = z.object({ id, ...eventFields, authorName: z.string() });
/** The client reads the steps without the office's people: the office speaks as the office. */
export const portalNegotiationEventDto = z.object(eventFields);

export const portalAccessStates = ['none', 'invited', 'expired', 'active', 'revoked'] as const;
export const officeNegotiationDto = z.object({
  quoteId: id, clientId: z.string(), clientName: z.string(),
  status: z.enum(quoteStatuses), state: z.enum(quoteStates),
  latestVersion: z.number().int().positive(), latestValidUntil: day.nullable(),
  sentVersion: z.number().int().nullable(), sentAt: instant.nullable(), sentValidUntil: day.nullable(),
  /** Whether the client can receive it in the portal, and where the lawyer grants access. */
  portal: z.object({ state: z.enum(portalAccessStates), href: z.string() }),
  events: z.array(officeNegotiationEventDto),
  acceptance: z.object({
    version: z.number().int().positive(), contentSha256: z.string(), acceptedAt: instant, signerName: z.string(), signerEmail: z.string(),
    signerIp: z.string().nullable(), signerUserAgent: z.string().nullable(), acceptanceText: z.string(),
  }).nullable(),
  actions: z.object({ send: z.boolean(), reply: z.boolean(), withdraw: z.boolean(), edit: z.boolean() }),
});

export const portalProposalSummaryDto = z.object({
  id, title: z.string(), state: z.enum(quoteStates), version: z.number().int().positive(), totalCents: z.number().int().nonnegative(),
  validUntil: day.nullable(), sentAt: instant, updatedAt: instant,
});
export const portalProposalDto = z.object({
  id, state: z.enum(quoteStates), version: z.number().int().positive(), sentAt: instant, validUntil: day.nullable(),
  /** The copy the client has; null once the office withdrew it. */
  content: proposalContentDto.nullable(), contentSha256: z.string().nullable(), pdfUrl: z.string().nullable(),
  events: z.array(portalNegotiationEventDto),
  acceptance: z.object({ version: z.number().int().positive(), acceptedAt: instant, signerName: z.string() }).nullable(),
  actions: z.object({ accept: z.boolean(), answer: z.boolean(), decline: z.boolean() }),
  acceptanceText: z.string(),
});

export type OfficeNegotiation = z.output<typeof officeNegotiationDto>;
export type PortalProposal = z.output<typeof portalProposalDto>;
export type PortalProposalSummary = z.output<typeof portalProposalSummaryDto>;
