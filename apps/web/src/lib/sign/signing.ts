
import 'server-only';
import { randomUUID } from 'node:crypto';
import { aclReadTransaction } from '@/lib/acl-transaction';
import { notifyOffice } from '@/lib/client-portal/office-events';
import { database, type Transaction } from '@/lib/database';
import { recordAudit } from '@/lib/office-audit/record';
import { currentAuditRequest } from '@/lib/office-audit/request';
import { objectStorage, storageKey } from '@/lib/storage';
import { appendSignAudit } from './audit';
import { MAX_SIGN_IMAGE_BYTES, MAX_SIGN_IMAGES, MAX_SIGN_IMAGES_BYTES, signerActionInput, type SignerSubmission } from './contracts';
import { canonicalJson } from './engine/canonical-json';
import { legalBr } from './engine/legal-br';
import { enqueueSignFinalization } from './finalization';
import { SignProcessorError } from './processor';
import {
  type Envelope, type EnvelopeKey, type Field, type Signer, EnvelopeError, invalidEnvelopeState, invalidSignInput,
  missingEnvelope, readEnvelope, readFields, readSigners, sha256,
} from './records';

type SignerAccess = EnvelopeKey & { signerId: string } & (
  { method: 'account'; userId: string; sessionId: string; clientName: string } | { method: 'email_code' }
);
type SignedStatus = 'in_progress' | 'finalizing';
export type AfterSignerSignature = (key: EnvelopeKey, status: SignedStatus) => void;

export function signerMayAct(envelope: Envelope, signer: Signer, signers: Signer[], at: string) {
  return (envelope.status === 'sent' || envelope.status === 'in_progress') &&
    (!envelope.expires_at || Date.parse(envelope.expires_at) > Date.parse(at)) &&
    (signer.status === 'pending' || signer.status === 'notified') &&
    !signers.some(other => other.sign_order < signer.sign_order && other.status !== 'signed');
}

const signatureField = (field: Field) => field.type === 'signature' || field.type === 'initials';
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
type FieldAnswer = Pick<Field, 'id' | 'value' | 'checked' | 'input_method' | 'image_key' | 'image_sha256' | 'image_size'>;

function decodeSignaturePng(base64: string) {
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > MAX_SIGN_IMAGE_BYTES) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(pngHeader) || bytes.readUInt32BE(8) !== 13 ||
    bytes.toString('ascii', 12, 16) !== 'IHDR' || !bytes.readUInt32BE(16) || !bytes.readUInt32BE(20)) {
    throw invalidSignInput('A assinatura desenhada precisa ser uma imagem PNG válida.');
  }
  if (bytes.readUInt32BE(16) > 2_048 || bytes.readUInt32BE(20) > 2_048) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
  return bytes;
}

function fieldChanges(key: EnvelopeKey, all: Field[], signerId: string, submissions: SignerSubmission[]) {
  const own = new Map(all.filter(field => field.signer_id === signerId).map(field => [field.id, field]));
  const updates = new Map<string, { row: FieldAnswer; image?: Buffer; retiredKey?: string }>();
  const seen = new Set<string>();
  for (const submission of submissions) {
    const field = own.get(submission.fieldId);
    if (!field || seen.has(field.id)) throw invalidSignInput('Envie apenas os seus campos, uma vez cada.');
    seen.add(field.id);
    const row: FieldAnswer = { id: field.id, value: null, checked: null, input_method: null,
      image_key: null, image_sha256: null, image_size: null };
    let image: Buffer | undefined;
    const toggle = field.type === 'checkbox' || field.type === 'radio';
    if (submission.kind === 'checked' && toggle) {
      row.checked = submission.checked;
    } else if (submission.kind === 'text' && !toggle) {
      row.value = submission.value;
      row.input_method = signatureField(field) ? 'typed' : null;
    } else if (submission.kind === 'drawn' && signatureField(field)) {
      image = decodeSignaturePng(submission.pngBase64);
      row.image_sha256 = sha256(image);
      row.image_size = image.length;
      row.input_method = 'drawn';
    } else {
      throw invalidSignInput('O valor enviado não corresponde ao tipo do campo.');
    }
    if (field.submitted_at && row.value === field.value && row.checked === field.checked
      && row.input_method === field.input_method && row.image_sha256 === field.image_sha256) continue;
    if (image) row.image_key = storageKey(key.officeId, key.envelopeId.slice('env-'.length), 'png');
    updates.set(field.id, { row, image, retiredKey: field.image_key ?? undefined });
  }

  const fields = all.map(field => {
    const update = updates.get(field.id);
    return update ? { ...field, ...update.row } : field;
  });
  const images = fields.filter(field => field.image_key);
  if (images.length > MAX_SIGN_IMAGES || images.reduce((sum, field) => sum + (field.image_size ?? 0), 0) > MAX_SIGN_IMAGES_BYTES) {
    throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
  }
  return { own: fields.filter(field => field.signer_id === signerId), updates: [...updates.values()] };
}

async function submitFields(tx: Transaction, key: EnvelopeKey, at: string, updates: ReturnType<typeof fieldChanges>['updates'], newKeys: string[]) {
  if (!updates.length) return;
  for (const { row, image, retiredKey } of updates) {
    if (image && row.image_key) {
      newKeys.push(row.image_key);
      try { await (await objectStorage()).put(row.image_key, image); }
      catch { throw new SignProcessorError('SIGN_STORAGE_UNAVAILABLE'); }
    }
    if (retiredKey) await tx.prepare("INSERT INTO vault_deletion_queue (id,office_id,target_kind,target_ref) VALUES (?,?, 'object',?)")
      .run(randomUUID(), key.officeId, retiredKey);
  }
  await tx.prepare(`UPDATE sign_field f SET value=u.value, checked=u.checked, input_method=u.input_method,
    image_key=u.image_key, image_sha256=u.image_sha256, image_size=u.image_size, submitted_at=?
    FROM jsonb_to_recordset(?::jsonb) AS u(id text,value text,checked boolean,input_method text,image_key text,image_sha256 text,image_size integer)
    WHERE f.office_id=? AND f.envelope_id=? AND f.id=u.id`).run(at, JSON.stringify(updates.map(update => update.row)), key.officeId, key.envelopeId);
}

function hasAnswer(field: Field) {
  return field.value !== null || field.checked !== null || field.image_key !== null;
}

/** The realm supplies authorization inside the transaction. Raw input never chooses the office or signer. */
export async function recordSignerAction(authorize: (tx: Transaction) => Promise<SignerAccess>, raw: unknown, afterSignature?: AfterSignerSignature) {
  const action = signerActionInput.parse(raw);
  const request = await currentAuditRequest();
  const newKeys: string[] = [];
  const result = await aclReadTransaction(async tx => {
      const access = await authorize(tx);
      const key = { officeId: access.officeId, envelopeId: access.envelopeId };
      const envelope = await readEnvelope(tx, key, true);
      const signers = await readSigners(tx, key);
      const signer = signers.find(row => row.id === access.signerId);
      if (!signer) throw missingEnvelope();
      const reply = (status: Envelope['status'], signerStatus: Signer['status']) =>
        ({ response: { id: key.envelopeId, status, signerStatus }, signed: null });
      if ((action.action === 'sign' && signer.status === 'signed') || (action.action === 'decline' && signer.status === 'declined')) {
        return reply(envelope.status, signer.status);
      }

      const time = await tx.prepare('SELECT clock_timestamp() AS at').get<{ at: string }>();
      if (!time) throw new Error('Relógio do banco indisponível.');
      const { at } = time;
      if (!signerMayAct(envelope, signer, signers, at)) {
        if (envelope.expires_at && Date.parse(envelope.expires_at) <= Date.parse(at)) {
          throw new EnvelopeError('SIGN_ENVELOPE_EXPIRED', 409, 'O prazo para assinar este envelope terminou.');
        }
        throw invalidEnvelopeState();
      }
      const evidence = { actorType: 'signer' as const, actorEmail: signer.email, ipAddress: request.ipAddress, userAgent: request.userAgent };
      if (action.action === 'decline') {
        await tx.prepare("UPDATE sign_signer SET status='declined', declined_at=?, decline_reason=? WHERE office_id=? AND envelope_id=? AND id=?")
          .run(at, action.reason, key.officeId, key.envelopeId, signer.id);
        await tx.prepare(`UPDATE sign_envelope SET status='declined', declined_at=?, version=version+1, updated_at=?
          WHERE office_id=? AND id=?`).run(at, at, key.officeId, key.envelopeId);
        await appendSignAudit(tx, key, { ...evidence, event: 'declined', metadata: { signerId: signer.id, reason: action.reason } }, at);
        return reply('declined', 'declined');
      }

      if (action.action === 'sign' && action.sourceSha256 !== envelope.source_pdf_sha256) {
        throw invalidSignInput('Confirme o arquivo deste envelope antes de assinar.');
      }
      const currentFields = await readFields(tx, key);
      const { own, updates } = fieldChanges(key, currentFields, signer.id, action.fields ?? []);
      if (action.action === 'sign' && (own.some(field => field.required && !hasAnswer(field))
        || !own.some(field => field.type === 'signature' && hasAnswer(field)))) {
        throw invalidSignInput('Preencha os campos obrigatórios e assine o documento.');
      }
      await submitFields(tx, key, at, updates, newKeys);
      if (action.action === 'submit') return reply(envelope.status, signer.status);

      await tx.prepare(`UPDATE sign_signer SET status='signed', signed_at=?, signer_ip=?, signer_user_agent=?
        WHERE office_id=? AND envelope_id=? AND id=?`).run(at, request.ipAddress, request.userAgent, key.officeId, key.envelopeId, signer.id);
      const last = signers.every(row => row.id === signer.id || row.status === 'signed');
      const status = last ? 'finalizing' : 'in_progress';
      await tx.prepare('UPDATE sign_envelope SET status=?, version=version+1, updated_at=? WHERE office_id=? AND id=?')
        .run(status, at, key.officeId, key.envelopeId);
      await appendSignAudit(tx, key, { ...evidence, event: 'consented', metadata: {
        signerId: signer.id, disclosureVersion: legalBr.version, consent: legalBr.consent, documentSha256: envelope.source_pdf_sha256,
      } }, at);
      const answered = own.filter(hasAnswer);
      const signatureMethods = [...new Set(answered.flatMap(field => field.input_method ?? []))];
      const fieldsSha256 = sha256(canonicalJson(answered.map(field => ({
        id: field.id, value: field.value, checked: field.checked, inputMethod: field.input_method, imageSha256: field.image_sha256,
      }))));
      await appendSignAudit(tx, key, { ...evidence, event: 'signed', metadata: {
        signerId: signer.id, signerName: signer.name, documentSha256: envelope.source_pdf_sha256, fieldsSha256,
        authMethods: [access.method], signatureMethods,
      } }, at);
      if (last) await enqueueSignFinalization(tx, key, at);
      if (access.method === 'account') {
        await notifyOffice(tx, { officeId: key.officeId, clientId: envelope.client_id, clientName: access.clientName,
          event: 'portal.document.signed', dedupeKey: `sign:${key.envelopeId}:${signer.id}` });
        await recordAudit(tx, { officeId: key.officeId, action: 'sign.envelope_signed', actorKind: 'client',
          actorUserId: access.userId, sessionId: access.sessionId, request,
          resource: { kind: 'sign_envelope', id: key.envelopeId, label: envelope.title, caseId: envelope.case_id } });
      }
      const signed: { key: EnvelopeKey; status: SignedStatus } = { key, status };
      return { response: reply(status, 'signed').response, signed };
  }).catch(async error => {
    for (const objectKey of newKeys) {
      const retained = await database.prepare('SELECT 1 FROM sign_field WHERE office_id=? AND image_key=?')
        .get(objectKey.split('/')[0], objectKey).catch(() => true);
      if (!retained) await objectStorage().then(storage => storage.delete(objectKey)).catch(() => undefined);
    }
    throw error;
  });
  if (result.signed) afterSignature?.(result.signed.key, result.signed.status);
  return result.response;
}
