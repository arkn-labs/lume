import 'server-only';
import { randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { aclReadTransaction } from '@/lib/acl-transaction';
import { database, type Transaction } from '@/lib/database';
import { currentAuditRequest } from '@/lib/office-audit/request';
import { sendPersonalEmail } from '@/lib/personal-chat/email-transport';
import { limitedJson } from '@/lib/workspace-api';
import { appendSignAudit } from './audit';
import { SIGN_ACTION_BODY_LIMIT } from './contracts';
import { readSignEnvelopeFile } from './downloads';
import { legalBr } from './engine/legal-br';
import { SIGN_CODE_MINUTES, signCodeEmail } from './emails';
import { enforceSignRateLimit } from './rate-limit';
import {
  EnvelopeError, invalidEnvelopeState, missingEnvelope, readEnvelope, readFields, readSigners, sha256, signerFieldView,
  type Envelope, type EnvelopeKey,
} from './records';
import { recordSignerAction, signerMayAct, type AfterSignerSignature } from './signing';
import { hasSignerSession, makeSignerSession, sameSignHash, signerCodeHash, signKeyring, type SignOpaqueToken } from './tokens';

const CODE_ATTEMPTS = 5;
const emailCode = z.strictObject({ code: z.string().regex(/^\d{6}$/) });
const invalidCode = () => new EnvelopeError('SIGN_CODE_INVALID', 401, 'Código inválido ou vencido. Confira o código ou solicite outro.');
const sessionRequired = () => new EnvelopeError('SIGN_SESSION_REQUIRED', 401, 'Valide o código enviado ao seu e-mail para continuar.');

type PublicSigner = EnvelopeKey & { signerId: string; tokenHash: string };

async function signerForToken(token: SignOpaqueToken, tx: Transaction = database): Promise<PublicSigner> {
  const digest = sha256(token);
  const row = await tx.prepare(`SELECT office_id AS "officeId",envelope_id AS "envelopeId",id AS "signerId",
    access_token_hash AS "tokenHash" FROM sign_signer WHERE access_token_hash=? AND portal_access_id IS NULL`).get<PublicSigner>(digest);
  if (!row || !sameSignHash(digest, row.tokenHash)) throw missingEnvelope();
  return row;
}

function publicStatus(envelope: Envelope, at: string): Envelope['status'] {
  if ((envelope.status === 'sent' || envelope.status === 'in_progress') && envelope.expires_at &&
      Date.parse(envelope.expires_at) <= Date.parse(at)) return 'expired';
  return envelope.status;
}

async function signerState(tx: Transaction, access: PublicSigner, lock = false) {
  const envelope = await readEnvelope(tx, access, lock);
  const signers = await readSigners(tx, access);
  const signer = signers.find(row => row.id === access.signerId);
  const time = await tx.prepare('SELECT clock_timestamp() AS at').get<{ at: string }>();
  if (!signer || !time) throw missingEnvelope();
  const status = publicStatus(envelope, time.at);
  const canSign = signer.status === 'notified' && signerMayAct(envelope, signer, signers, time.at);
  return { envelope, signer, status, canSign, at: time.at };
}

function requireOpenStatus(status: Envelope['status']) {
  if (status === 'sent' || status === 'in_progress') return;
  if (status === 'draft') throw missingEnvelope();
  if (status === 'finalizing') throw invalidEnvelopeState();
  throw new EnvelopeError('SIGN_LINK_CLOSED', 410, 'O link de assinatura está encerrado.');
}

export async function getPublicSignEnvelope(token: SignOpaqueToken, headers: Headers) {
  return aclReadTransaction(async tx => {
    const access = await signerForToken(token, tx);
    const { envelope, signer, status, canSign } = await signerState(tx, access, true);
    if (status === 'draft') throw missingEnvelope();
    if (status !== 'sent' && status !== 'in_progress') return { status, canSign: false };
    if (!canSign) return { status, signerStatus: signer.status, canSign: false };
    const verified = hasSignerSession(headers, access);
    const office = await tx.prepare('SELECT name FROM office WHERE id=?').get<{ name: string }>(access.officeId);
    if (!office) throw missingEnvelope();
    const fields = (await readFields(tx, access)).filter(field => field.signer_id === signer.id).map(field => signerFieldView(field, verified));
    return {
      status, signerStatus: signer.status, canSign, verified, title: envelope.title, officeName: office.name,
      // The name fills the typed signature; like the answers, it waits for the code.
      ...(verified ? { signerName: signer.name } : {}),
      expiresAt: envelope.expires_at, consent: legalBr.consent, fields,
    };
  });
}

export async function downloadPublicSignSource(token: SignOpaqueToken, headers: Headers) {
  const access = await signerForToken(token);
  const authorize = async () => {
    const { envelope, status, canSign } = await signerState(database, access);
    requireOpenStatus(status);
    if (!canSign) throw invalidEnvelopeState();
    if (!hasSignerSession(headers, access)) throw sessionRequired();
    return envelope;
  };
  const envelope = await authorize();
  const file = await readSignEnvelopeFile(database, envelope, 'source');
  await authorize();
  return { file, sha256: envelope.source_pdf_sha256 };
}

async function codeAudit(tx: Transaction, access: PublicSigner, event: 'code_sent' | 'code_verified' | 'code_failed', email: string) {
  const { ipAddress, userAgent } = await currentAuditRequest();
  await appendSignAudit(tx, { officeId: access.officeId, envelopeId: access.envelopeId }, { event, actorType: 'signer', actorEmail: email, ipAddress, userAgent, metadata: { signerId: access.signerId } });
}

export async function requestSignerCode(token: SignOpaqueToken) {
  const access = await signerForToken(token);
  await enforceSignRateLimit('code-send-signer', access.tokenHash, 1, 60);
  await enforceSignRateLimit('code-send-signer-hour', access.tokenHash, 5, 3600);
  const delivered = await aclReadTransaction(async tx => {
    const { signer, status, canSign, at } = await signerState(tx, access, true);
    requireOpenStatus(status);
    if (!canSign) throw invalidEnvelopeState();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const id = randomUUID();
    const hash = signerCodeHash(signKeyring().current.key, id, code);
    await tx.prepare(`UPDATE sign_email_code SET consumed_at=? WHERE office_id=? AND envelope_id=? AND signer_id=? AND consumed_at IS NULL`)
      .run(at, access.officeId, access.envelopeId, signer.id);
    await tx.prepare(`INSERT INTO sign_email_code (id,office_id,envelope_id,signer_id,code_hash,created_at,expires_at)
      VALUES (?,?,?,?,?,?::timestamptz,?::timestamptz+make_interval(mins=>?))`)
      .run(id, access.officeId, access.envelopeId, signer.id, hash, at, at, SIGN_CODE_MINUTES);
    const result = await sendPersonalEmail({ to: signer.email, ...signCodeEmail(code) });
    if (result.state === 'accepted' || result.state === 'unknown') {
      await codeAudit(tx, access, 'code_sent', signer.email);
      return true;
    }
    await tx.prepare('UPDATE sign_email_code SET consumed_at=clock_timestamp() WHERE office_id=? AND envelope_id=? AND id=?')
      .run(access.officeId, access.envelopeId, id);
    return false;
  });
  if (!delivered) throw new EnvelopeError('SIGN_CODE_UNAVAILABLE', 503, 'Não foi possível enviar o código. Tente novamente em instantes.');
}

export async function verifySignerCode(token: SignOpaqueToken, raw: unknown) {
  const access = await signerForToken(token);
  await enforceSignRateLimit('code-verify-signer', access.tokenHash, 10, 600);
  const { code } = emailCode.parse(raw);
  const cookie = await aclReadTransaction(async tx => {
    const { signer, status, canSign, at } = await signerState(tx, access, true);
    requireOpenStatus(status);
    if (!canSign) throw invalidEnvelopeState();
    const issued = await tx.prepare(`SELECT id,code_hash,attempts FROM sign_email_code WHERE office_id=? AND envelope_id=?
      AND signer_id=? AND consumed_at IS NULL AND expires_at>? AND attempts<? ORDER BY created_at DESC LIMIT 1`)
      .get<{ id: string; code_hash: string; attempts: number }>(access.officeId, access.envelopeId, signer.id, at, CODE_ATTEMPTS);
    const verified = Boolean(issued && [...signKeyring().keys.values()].some(key => sameSignHash(signerCodeHash(key, issued.id, code), issued.code_hash)));
    if (issued) {
      await tx.prepare(`UPDATE sign_email_code SET attempts=attempts+1,consumed_at=CASE WHEN ? THEN ?::timestamptz END
        WHERE office_id=? AND envelope_id=? AND id=?`)
        .run(verified || issued.attempts + 1 >= CODE_ATTEMPTS, at, access.officeId, access.envelopeId, issued.id);
    }
    await codeAudit(tx, access, verified ? 'code_verified' : 'code_failed', signer.email);
    return verified ? makeSignerSession(access) : null;
  });
  if (!cookie) throw invalidCode();
  return cookie;
}

export async function actOnPublicSignEnvelope(token: SignOpaqueToken, request: Request, afterSignature?: AfterSignerSignature) {
  const access = await signerForToken(token);
  if (!hasSignerSession(request.headers, access)) throw sessionRequired();
  const raw = await limitedJson(request, SIGN_ACTION_BODY_LIMIT);
  return recordSignerAction(async tx => {
    const live = await signerForToken(token, tx);
    const { status } = await signerState(tx, live, true);
    requireOpenStatus(status);
    if (!hasSignerSession(request.headers, live)) throw sessionRequired();
    return { ...live, method: 'email_code' };
  }, raw, afterSignature);
}
