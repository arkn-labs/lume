
import 'server-only';
import { createHash } from 'node:crypto';
import type { z } from 'zod';
import { assertWorkspaceSession, type WorkspaceContext } from '@/lib/application/context';
import { database, type Transaction } from '@/lib/database';
import { objectStorage, StorageError } from '@/lib/storage';
import type { fieldType, signStatus, signerStatus } from './contracts';
import { SignProcessorError } from './processor-contract';

export const envelopeColumns = `id, office_id, client_id, case_id, portal_access_id, portal_email, title, source_pdf_filename,
  source_pdf_key, source_pdf_sha256, source_pdf_pages, source_pdf_size, thumbnail_key, thumbnail_sha256,
  status, version, created_by, created_at, updated_at, expires_at, sent_at, completed_at,
  declined_at, voided_at, void_reason, expired_at`;

export type Envelope = {
  id: string; office_id: string; client_id: string; case_id: string | null; portal_access_id: string | null; portal_email: string | null;
  title: string; source_pdf_filename: string; source_pdf_key: string; source_pdf_sha256: string;
  source_pdf_pages: number; source_pdf_size: number; thumbnail_key: string; thumbnail_sha256: string | null;
  status: z.infer<typeof signStatus>; version: number; created_by: string; created_at: string; updated_at: string;
  expires_at: string | null; sent_at: string | null; completed_at: string | null; declined_at: string | null;
  voided_at: string | null; void_reason: string | null; expired_at: string | null;
};

export type EnvelopeKey = { officeId: string; envelopeId: string };

export type Signer = {
  id: string; name: string; email: string; sign_order: number; role: string; status: z.infer<typeof signerStatus>;
  portal_access_id: string | null; signed_at: string | null; declined_at: string | null; decline_reason: string | null;
  signer_ip: string | null; signer_user_agent: string | null;
};

export type Field = {
  id: string; signer_id: string; page: number; type: z.infer<typeof fieldType>;
  x: number; y: number; width: number; height: number; required: boolean; value: string | null; checked: boolean | null;
  input_method: 'typed' | 'drawn' | null; image_key: string | null; image_sha256: string | null;
  image_size: number | null; submitted_at: string | null;
};

export const signerColumns = `id, name, email, sign_order, role, status, portal_access_id, signed_at,
  declined_at, decline_reason, signer_ip, signer_user_agent`;
export const fieldColumns = `id, signer_id, page, type, x, y, width, height, required, value, checked,
  input_method, image_key, image_sha256, image_size, submitted_at`;

export function signerFieldView(field: Field, includeAnswers = true) {
  return {
    id: field.id, type: field.type, page: field.page, x: field.x, y: field.y, width: field.width, height: field.height,
    required: field.required, value: includeAnswers ? field.value : null, checked: includeAnswers ? field.checked : null,
    inputMethod: includeAnswers ? field.input_method : null,
  };
}

export class EnvelopeError extends Error {
  constructor(readonly code: string, readonly status: number, message: string) {
    super(message);
    this.name = 'EnvelopeError';
  }
}

export const missingEnvelope = () => new EnvelopeError('SIGN_ENVELOPE_NOT_FOUND', 404, 'Envelope não encontrado.');
export const invalidEnvelopeState = () => new EnvelopeError('SIGN_ENVELOPE_STATE', 409, 'O estado do envelope não permite esta operação.');
export const staleEnvelope = () => new EnvelopeError('SIGN_ENVELOPE_VERSION', 409, 'O envelope mudou. Atualize a página para continuar.');
export const invalidSignInput = (message: string) => new EnvelopeError('SIGN_INPUT_INVALID', 400, message);

export const sha256 = (value: Uint8Array | string) => createHash('sha256').update(value).digest('hex');
export const unixSeconds = (value: string) => Math.floor(Date.parse(value) / 1_000);

export async function requireSignOffice(context: WorkspaceContext, tx: Transaction = database) {
  await assertWorkspaceSession(context, tx);
  if (context.caseScope || !await tx.prepare("SELECT 1 FROM office_member WHERE office_id=? AND user_id=?")
    .get(context.officeId, context.userId)) {
    throw new EnvelopeError('SIGN_FORBIDDEN', 403, 'Esta operação exige acesso ao escritório.');
  }
}

export async function readEnvelope(db: Transaction, key: EnvelopeKey, lock = false) {
  const envelope = await db.prepare(`SELECT ${envelopeColumns} FROM sign_envelope
    WHERE office_id=? AND id=? AND deleted_at IS NULL ${lock ? 'FOR UPDATE' : ''}`).get<Envelope>(key.officeId, key.envelopeId);
  if (!envelope) throw missingEnvelope();
  return envelope;
}

export function readSigners(tx: Transaction, { officeId, envelopeId }: EnvelopeKey) {
  return tx.prepare(`SELECT ${signerColumns} FROM sign_signer WHERE office_id=? AND envelope_id=? ORDER BY sign_order,id`)
    .all<Signer>(officeId, envelopeId);
}

export function readFields(tx: Transaction, { officeId, envelopeId }: EnvelopeKey) {
  return tx.prepare(`SELECT ${fieldColumns} FROM sign_field WHERE office_id=? AND envelope_id=? ORDER BY page,id`)
    .all<Field>(officeId, envelopeId);
}

export function readCopyRecipients(tx: Transaction, { officeId, envelopeId }: EnvelopeKey) {
  return tx.prepare('SELECT id,name,email FROM sign_copy_recipient WHERE office_id=? AND envelope_id=? ORDER BY id')
    .all<{ id: string; name: string; email: string }>(officeId, envelopeId);
}

export async function readVerifiedSignObject(officeId: string, key: string, hash: string, size?: number) {
  if (!key.startsWith(`${officeId.toLowerCase()}/`)) throw new SignProcessorError('SIGN_INPUT_INVALID');
  let bytes: Buffer;
  try { bytes = await (await objectStorage()).get(key); }
  catch (error) {
    throw new SignProcessorError(error instanceof StorageError && error.code === 'not_found'
      ? 'SIGN_OBJECT_NOT_FOUND' : 'SIGN_STORAGE_UNAVAILABLE');
  }
  if ((size !== undefined && size !== bytes.length) || sha256(bytes) !== hash) {
    throw new EnvelopeError('SIGN_ARTIFACT_INTEGRITY', 503, 'Não foi possível conferir a integridade do arquivo.');
  }
  return bytes;
}
