import { z } from 'zod';

export const ufSchema = z.enum(['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO']);
export const oabIdentitySchema = z.object({
  oabNumber: z.string().trim().transform(value => value.replace(/[.\s-]/g, '').toUpperCase())
    .pipe(z.string().regex(/^\d{1,12}[A-Z]?$/, 'Informe o número da OAB, com a letra complementar quando houver.')),
  uf: z.string().trim().toUpperCase().pipe(ufSchema),
});
export type OabIdentity = z.infer<typeof oabIdentitySchema>;

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Informe uma data válida.');
export const oabSearchInputSchema = oabIdentitySchema.extend({ from: dateSchema, to: dateSchema, idempotencyKey: z.string().min(1).max(128) })
  .refine(value => value.from <= value.to && (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000 < 31,
    'Escolha um período de até 31 dias, com a data inicial antes da final.');
export type OabSearchInput = z.infer<typeof oabSearchInputSchema>;
export const oabWatchInputSchema = oabIdentitySchema;
export type OabWatchInput = z.infer<typeof oabWatchInputSchema>;
export const oabWatchChangeSchema = z.object({ status: z.enum(['active', 'paused', 'cancelled']), version: z.number().int().positive() });
export type OabWatchChange = z.infer<typeof oabWatchChangeSchema>;

export const oabSourceAvailabilitySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('available'), installationId: z.string(), courtName: z.string() }),
  z.object({ kind: z.literal('unavailable'), reason: z.enum(['missing', 'disabled', 'live_disabled', 'permission_required']), installationId: z.string().nullable() }),
]);
export type OabSourceAvailability = z.infer<typeof oabSourceAvailabilitySchema>;
export const oabCoverageSchema = z.object({
  from: z.string(), to: z.string(), complete: z.boolean(), pagesFetched: z.number(), rejected: z.number(), totalReported: z.number().nullable(),
});
export const oabJobSchema = z.object({
  id: z.string(), status: z.enum(['queued', 'running', 'completed', 'failed', 'cancelled', 'quarantined']),
  errorCode: z.string().nullable(), errorMessage: z.string().nullable(), createdAt: z.string(), completedAt: z.string().nullable(),
  coverage: oabCoverageSchema,
});
export type OabJob = z.infer<typeof oabJobSchema>;
export const oabWatchSchema = oabIdentitySchema.extend({
  id: z.string(), version: z.number().int().positive(), status: z.enum(['active', 'paused', 'suspended', 'cancelled']),
  suspendedReason: z.string().nullable(), lastSuccessAt: z.string().nullable(), nextRunAt: z.number(), latestJob: oabJobSchema.nullable(),
});
export type OabWatch = z.infer<typeof oabWatchSchema>;
export const oabStateSchema = z.object({ source: oabSourceAvailabilitySchema, watches: z.array(oabWatchSchema) });
export type OabState = z.infer<typeof oabStateSchema>;
/** A party the communication is addressed to, with its side when the source states one. */
export const publicationPartySchema = z.object({ name: z.string().min(1).max(300), pole: z.enum(['active', 'passive']).nullable() });
export type PublicationParty = z.infer<typeof publicationPartySchema>;
export const oabPublicationSchema = z.object({
  id: z.string(), cnjNumber: z.string().nullable(), courtName: z.string(), body: z.string(),
  madeAvailableOn: z.string().nullable(), publishedOn: z.string().nullable(), collectedAt: z.string(),
  revisionKind: z.enum(['original', 'republication', 'errata']),
  courtAcronym: z.string().nullable(), organName: z.string().nullable(), className: z.string().nullable(),
  communicationKind: z.string().nullable(), documentKind: z.string().nullable(),
  parties: z.array(publicationPartySchema).nullable().optional(),
  /** The case of the office this proceeding is linked to, by a confirmed active link. */
  caseId: z.string().nullable().optional(), caseName: z.string().nullable().optional(),
});
export type OabPublication = z.infer<typeof oabPublicationSchema>;
/** "Vincular a um caso" from a publication: a case of the office, or a new one under the given name. */
export const oabCaseLinkInputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('existing'), caseId: z.string().trim().min(1, 'Escolha um caso.').max(128) }),
  z.object({ kind: z.literal('new'), name: z.string().trim().min(2, 'Informe um nome de caso entre 2 e 180 caracteres.').max(180, 'Informe um nome de caso entre 2 e 180 caracteres.') }),
]);
export type OabCaseLinkInput = z.infer<typeof oabCaseLinkInputSchema>;
export const oabCaseLinkSchema = z.object({ caseId: z.string(), caseName: z.string(), createdCase: z.boolean(), createdLink: z.boolean() });
export type OabCaseLink = z.infer<typeof oabCaseLinkSchema>;
export const oabPublicationPageSchema = z.object({ publications: z.array(oabPublicationSchema), nextCursor: z.string().nullable() });
export type OabPublicationPage = z.infer<typeof oabPublicationPageSchema>;
export const oabRequestSchema = z.discriminatedUnion('kind', [
  oabIdentitySchema.extend({ kind: z.literal('oab_search'), requestedBy: z.string(), sessionId: z.string() }),
  oabIdentitySchema.extend({ kind: z.literal('oab_watch'), watchId: z.string(), version: z.number().int().positive() }),
]);
export type OabRequest = z.infer<typeof oabRequestSchema>;
