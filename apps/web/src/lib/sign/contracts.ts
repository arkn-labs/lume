
import { z } from 'zod';
import { MAX_PDF_PAGES } from '@/lib/pdf-limits';
import { signFinalizeInput } from './processor-contract';
import { envelopeId, signStatus } from './portal-contract';

export { envelopeId, signStatus, signerStatus } from './portal-contract';
export const fieldType = signFinalizeInput.shape.fields.element.shape.type;
export const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);
const reference = z.string().trim().min(1).max(64);
const uuid = z.uuid();
const title = z.string().trim().min(1).max(200);
const expiry = z.iso.datetime({ offset: true }).nullish();
const email = z.email().max(320).toLowerCase();
const recipient = { id: uuid, name: z.string().trim().min(1).max(160), email };
const signer = z.strictObject({
  ...recipient,
  role: z.enum(['client', 'spouse', 'witness', 'lawyer', 'other']),
  order: z.number().int().min(0).max(99),
  portalAccessId: uuid.nullish(),
});
const coordinate = z.number().min(0).max(1);
const field = z.strictObject({
  id: uuid, signerId: uuid, type: fieldType, page: z.number().int().min(1).max(MAX_PDF_PAGES),
  x: coordinate, y: coordinate, width: coordinate.positive(), height: coordinate.positive(),
  required: z.boolean().default(true),
}).refine(({ x, y, width, height }) => x + width <= 1 && y + height <= 1);

export const createEnvelopeInput = z.strictObject({
  title, expiresAt: expiry, clientId: reference, caseId: reference.nullish(), portalAccessId: uuid.nullish(),
  source: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('vault'), documentId: reference }),
    z.strictObject({ kind: z.literal('artifact'), artifactId: reference, version: z.number().int().positive() }),
    z.strictObject({ kind: z.literal('portal'), fileId: uuid }),
    z.strictObject({ kind: z.literal('proposal'), quoteId: uuid, version: z.number().int().positive() }),
  ]),
});
export const signSourceKind = z.enum(['vault', 'artifact', 'portal', 'proposal']);
/** The picker of "Pedir assinatura": one source at a time, searched and paged on the server. */
export const signSourceSearchInput = z.strictObject({
  clientId: reference, kind: signSourceKind, q: z.string().trim().max(120).default(''),
  scope: z.enum(['client', 'all']).default('client'), caseId: reference.optional(),
  offset: z.coerce.number().int().min(0).max(5_000).default(0), limit: z.coerce.number().int().min(1).max(50).default(20),
});
export const versionInput = z.strictObject({ version: z.number().int().positive() });
export const editEnvelopeInput = versionInput.extend({
  title: title.optional(), expiresAt: expiry,
  layout: z.strictObject({
    signers: z.array(signer).max(100), fields: z.array(field).max(500),
    copyRecipients: z.array(z.strictObject(recipient)).max(100),
  }).optional(),
}).refine(input => input.title !== undefined || input.expiresAt !== undefined || input.layout !== undefined);
const reason = z.string().trim().min(1).max(300);
export const voidEnvelopeInput = versionInput.extend({ reason });
export const listEnvelopeInput = z.strictObject({
  clientId: reference.optional(), status: signStatus.optional(), before: envelopeId.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const MAX_SIGN_IMAGE_BYTES = 1024 * 1024;
export const MAX_SIGN_IMAGES_BYTES = 8 * MAX_SIGN_IMAGE_BYTES;
export const MAX_SIGN_IMAGES = 100;
export const SIGN_ACTION_BODY_LIMIT = 13 * 1024 * 1024;
const submissions = z.array(z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('text'), fieldId: uuid, value: z.string().trim().min(1).max(2_048)
    .refine(value => Buffer.byteLength(JSON.stringify(value)) <= 2_048) }),
  z.strictObject({ kind: z.literal('checked'), fieldId: uuid, checked: z.boolean() }),
  z.strictObject({ kind: z.literal('drawn'), fieldId: uuid, pngBase64: z.base64().max(4 * Math.ceil(MAX_SIGN_IMAGE_BYTES / 3)) }),
])).max(500);

export const signerActionInput = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('submit'), fields: submissions.min(1) }),
  z.strictObject({ action: z.literal('sign'), fields: submissions.optional(), consent: z.literal(true), sourceSha256: sha256Schema }),
  z.strictObject({ action: z.literal('decline'), reason }),
]);
export type SignerAction = z.infer<typeof signerActionInput>;
export type SignerSubmission = z.infer<typeof submissions>[number];

