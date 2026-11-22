import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { MAX_PDF_BYTES, MAX_PDF_PAGES } from '../pdf-limits';
import { OBJECT_STORAGE_KEY } from '../storage/key-contract';
import type { PdfVerification } from './engine/verify-cms';

export const SIGN_BODY_LIMIT = 2_100_000;
export const SIGN_INLINE_PDF_LIMIT = 1024 * 1024;
export const SIGN_EXECUTION_MS = 90_000;
export const SIGN_RPC_MS = SIGN_EXECUTION_MS + 15_000;

export const signErrorStatus = {
  SIGN_INPUT_INVALID: 400,
  SIGN_INPUT_TOO_LARGE: 413,
  SIGN_OBJECT_NOT_FOUND: 404,
  SIGN_OUTPUT_CONFLICT: 409,
  SIGN_BUSY: 503,
  SIGN_SEAL_UNAVAILABLE: 503,
  SIGN_STORAGE_UNAVAILABLE: 503,
  SIGN_PROCESSOR_UNAVAILABLE: 503,
  SIGN_TIMEOUT: 504,
  SIGN_PROCESSING_FAILED: 500,
} as const;

export type SignProcessorCode = keyof typeof signErrorStatus;
const errorSchema = z.strictObject({
  code: z.custom<SignProcessorCode>((value) => typeof value === 'string' && Object.hasOwn(signErrorStatus, value)),
});

export class SignProcessorError extends Error {
  constructor(readonly code: SignProcessorCode) {
    super(code);
    this.name = 'SignProcessorError';
  }
}

export function parseSignError(value: unknown) {
  return parseSignInput(errorSchema, value, 'SIGN_PROCESSOR_UNAVAILABLE');
}

export function parseSignInput<T>(schema: z.ZodType<T>, value: unknown, code: SignProcessorCode = 'SIGN_INPUT_INVALID'): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new SignProcessorError(code);
  return result.data;
}

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const key = z.string().regex(OBJECT_STORAGE_KEY).refine((value) => !value.endsWith('.signmeta'));
const id = z.string().min(1).max(128);
const unixSeconds = z.number().int().min(0).max(253402300799);
const email = z.email().max(320);
const coordinate = z.number().min(0).max(1);
const dimension = coordinate.positive();
const name = z.string().min(1).max(500);
const object = z.strictObject({ key, sha256: hash });
const pem = z.string().max(16_384).regex(/^-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----\s*$/);
const encryptedFields = { iv: z.base64().length(16), tag: z.base64().length(24), data: z.base64().min(4) };
const encryptedPayload = z.discriminatedUnion('v', [
  z.strictObject({ v: z.literal(1), ...encryptedFields }),
  z.strictObject({ v: z.literal(2), kid: z.string().regex(/^[0-9a-f]{16}$/), ...encryptedFields }),
]);
const credentialBlob = z.string().max(32_768).refine((value) => {
  try { return encryptedPayload.safeParse(JSON.parse(value)).success; } catch { return false; }
});

export const signSealIdentityResult = z.strictObject({ certificatePem: pem, encryptedPrivateKey: credentialBlob });
const envelope = z.strictObject({
  id, title: name, status: z.enum(['draft', 'sent', 'completed', 'in_progress', 'finalizing']),
  sourcePdfFilename: name, sourcePdfHash: hash,
  completedAt: unixSeconds.nullish(), declinedAt: unixSeconds.nullish(), voidedAt: unixSeconds.nullish(),
});
const signer = z.strictObject({
  id, name, email, signOrder: z.number().int().nonnegative(),
  status: z.enum(['pending', 'notified', 'signed', 'declined']),
  signedAt: unixSeconds.nullish(), declinedAt: unixSeconds.nullish(),
});

const metadata = z.record(z.string().max(128), z.unknown()).refine((value) => {
  const pending: { value: unknown; depth: number }[] = [{ value, depth: 0 }];
  let count = 0;
  while (pending.length) {
    const item = pending.pop();
    if (!item) break;
    const data = item.value;
    if (++count > 256 || item.depth > 8) return false;
    if (data === null || typeof data === 'boolean') continue;
    if (typeof data === 'number' && Number.isFinite(data)) continue;
    if (typeof data === 'string' && data.length <= 4_000) continue;
    if (typeof data !== 'object' || !data || (!Array.isArray(data) && Object.getPrototypeOf(data) !== Object.prototype)) return false;
    const values: unknown[] = Object.values(data);
    if (values.length + count + pending.length > 256) return false;
    for (const child of values) pending.push({ value: child, depth: item.depth + 1 });
  }
  return true;
});
const auditEvent = z.strictObject({
  id, event: name, actorType: id, createdAt: unixSeconds,
  actorEmail: z.string().max(320).nullish(), ipAddress: z.string().max(128).nullish(),
  userAgent: z.string().max(2_048).nullish(), metadata: metadata.nullish(),
});
const field = z.strictObject({
  id, signerId: id, page: z.number().int().min(1).max(MAX_PDF_PAGES),
  type: z.enum(['signature', 'initials', 'date', 'text', 'number', 'dropdown', 'checkbox', 'radio', 'name', 'cpf_cnpj', 'oab']),
  x: coordinate, y: coordinate, width: dimension, height: dimension,
  value: z.string().max(8_000).nullish(), checked: z.boolean().nullish(),
  submittedAt: unixSeconds.nullish(), inputMethod: z.enum(['typed', 'drawn']).nullish(), imageKey: key.nullish(),
});

export const signFinalizeInput = z.strictObject({
  envelope, signers: z.array(signer).min(1).max(100), fields: z.array(field).max(500),
  auditEvents: z.array(auditEvent).max(1_000),
  copyRecipients: z.array(z.strictObject({ name, email })).max(100).optional(),
  includeAuditTrail: z.boolean().optional(),
  verifyUrl: z.url().max(512).refine((value) => /^https?:\/\//i.test(value)).optional(),
  sourcePdfKey: key, signedRevision: object.optional(), images: z.array(object).max(100).optional(),
  sealIdentity: signSealIdentityResult.optional(), signingTime: unixSeconds,
  outputs: z.strictObject({ signedPdf: key, certificate: key, recipientCertificate: key }),
}).refine((input) => {
  const images = input.images ?? [];
  const imageKeys = new Set(images.map((image) => image.key));
  const signerIds = new Set(input.signers.map((item) => item.id));
  const outputs = Object.values(input.outputs);
  const inputs = [input.sourcePdfKey, ...imageKeys, ...(input.signedRevision ? [input.signedRevision.key] : [])];
  const office = input.sourcePdfKey.split('/')[0];
  return imageKeys.size === images.length && signerIds.size === input.signers.length &&
    new Set(input.fields.map((item) => item.id)).size === input.fields.length &&
    input.fields.every((item) => {
      const needsImage = !input.signedRevision && item.submittedAt != null && item.inputMethod === 'drawn' &&
        (item.type === 'signature' || item.type === 'initials');
      return signerIds.has(item.signerId) && (item.imageKey ? imageKeys.has(item.imageKey) : !needsImage);
    }) &&
    new Set(outputs).size === outputs.length && outputs.every((output) => !inputs.includes(output)) &&
    [...outputs, ...inputs].every((item) => item.split('/')[0] === office);
});

const verifyOptions = {
  trustStore: z.array(pem).max(32).optional(),
  timestampTrustStore: z.array(pem).max(32).optional(),
  at: unixSeconds.optional(),
};

export const signVerifyPdfInput = z.strictObject({
  ...verifyOptions,
  source: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('storage'), key }),
    z.strictObject({ kind: z.literal('inline'), bytes: z.instanceof(Uint8Array).refine((bytes) => bytes.byteLength > 0) }),
  ]),
});

export const signVerifyWireInput = z.strictObject({
  ...verifyOptions,
  source: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('storage'), key }),
    z.strictObject({ kind: z.literal('inline'), base64: z.base64().min(4).max(4 * Math.ceil(SIGN_INLINE_PDF_LIMIT / 3)) }),
  ]),
});

export const signSealIdentityInput = z.strictObject({});
export const signThumbnailInput = z.strictObject({ source: object, outputKey: key }).refine(({ source, outputKey }) =>
  source.key !== outputKey && source.key.split('/')[0] === outputKey.split('/')[0]);

const artifact = z.strictObject({ key, sha256: hash, byteSize: z.number().int().positive().max(MAX_PDF_BYTES) });
export const signFinalizeResult = z.strictObject({
  generatedAt: unixSeconds, signedPdf: artifact, certificate: artifact, recipientCertificate: artifact,
});
export const signVerifyPdfResult = z.strictObject({
  sha256: hash, intact: z.boolean(), unsignedTailBytes: z.number().int().min(0).max(MAX_PDF_BYTES),
  signatures: z.array(z.discriminatedUnion('valid', [
    z.strictObject({ valid: z.literal(false), problem: z.string() }),
    z.strictObject({
      kind: z.enum(['signature', 'timestamp']), valid: z.literal(true),
      revisionEnd: z.number().int().positive().max(MAX_PDF_BYTES), certificateFingerprint: z.string(),
      trusted: z.boolean(), qualified: z.boolean(), timestamped: z.boolean(),
    }),
  ])),
}) satisfies z.ZodType<PdfVerification>;
export const signThumbnailResult = artifact;

export type SignFinalizeInput = z.infer<typeof signFinalizeInput>;
export type SignFinalizeResult = z.infer<typeof signFinalizeResult>;
export type SignVerifyPdfInput = z.infer<typeof signVerifyPdfInput>;
export type SignSealIdentityResult = z.infer<typeof signSealIdentityResult>;
export type SignThumbnailInput = z.infer<typeof signThumbnailInput>;
export type SignThumbnailResult = z.infer<typeof signThumbnailResult>;

export type SignProcessor = {
  signFinalize(input: SignFinalizeInput): Promise<SignFinalizeResult>;
  signVerifyPdf(input: SignVerifyPdfInput): Promise<PdfVerification>;
  signSealIdentity(): Promise<SignSealIdentityResult>;
  signThumbnail(input: SignThumbnailInput): Promise<SignThumbnailResult>;
};

export type SignProcessorReply<T> = { ok: true; result: T } | { ok: false; code: SignProcessorCode };
export type SignProcessorRpc = {
  [Method in keyof SignProcessor]: (...args: Parameters<SignProcessor[Method]>) =>
    Promise<SignProcessorReply<Awaited<ReturnType<SignProcessor[Method]>>>>;
};

export const signPaths = {
  signFinalize: '/sign/finalize',
  signVerifyPdf: '/sign/verify-pdf',
  signSealIdentity: '/sign/seal-identity',
  signThumbnail: '/sign/thumbnail',
} as const satisfies Record<keyof SignProcessor, string>;

export type SignPath = (typeof signPaths)[keyof SignProcessor];

export function isSignPath(value: string | undefined): value is SignPath {
  return Object.values(signPaths).some((path) => path === value);
}

export function serializeSignInput(input: unknown): string {
  let body: string | undefined;
  try { body = JSON.stringify(input); } catch { throw new SignProcessorError('SIGN_INPUT_INVALID'); }
  if (body === undefined) throw new SignProcessorError('SIGN_INPUT_INVALID');
  if (Buffer.byteLength(body) > SIGN_BODY_LIMIT) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
  return body;
}

export function assertSignInlinePdfSize(input: SignVerifyPdfInput) {
  if (input.source.kind === 'inline' && input.source.bytes.length > SIGN_INLINE_PDF_LIMIT) {
    throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
  }
}

export function signVerifyWirePayload(input: SignVerifyPdfInput) {
  assertSignInlinePdfSize(input);
  if (input.source.kind === 'storage') return { ...input, source: input.source };
  return { ...input, source: { kind: 'inline', base64: Buffer.from(input.source.bytes).toString('base64') } };
}

/** A receipt belongs to the destination key and shares its storage lifecycle. */
export function signOutputReceiptKey(outputKey: string) {
  const objectKey = parseSignInput(key, outputKey);
  const prefix = objectKey.slice(0, objectKey.lastIndexOf('/') + 1);
  const digest = createHash('sha256').update(objectKey).digest('hex');
  return `${prefix}${digest.slice(0, 8)}-${digest.slice(8, 12)}-${digest.slice(12, 16)}-${digest.slice(16, 20)}-${digest.slice(20, 32)}.signmeta`;
}

export async function withSignRpcDeadline<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const error = new SignProcessorError('SIGN_TIMEOUT');
          abort.abort(error);
          reject(error);
        }, SIGN_RPC_MS);
      }),
      operation(abort.signal),
    ]);
  } finally { clearTimeout(timer); }
}
