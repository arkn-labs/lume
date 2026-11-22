import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { aclTransaction } from '@/lib/acl-transaction';
import { database, type Transaction } from '@/lib/database';
import { CapabilityError } from '@/lib/capabilities/errors';
import type { WorkspaceContext } from '@/lib/application/context';
import { recordAudit } from '@/lib/office-audit/record';
import { clean, type AuditRequest } from '@/lib/office-audit/request';
import { requirePortalCase } from './cases';
import { notifyOffice } from './office-events';
import { publishPortalArtifact, publishPortalVaultDocument, readPortalFile, requireClientPortalAccess, requirePortalStaff, type ClientContext } from './service';
import * as work from './work-contracts';

/*
 * Documents to sign. The office asks for the signature of a file it already published to the
 * client; the client reads it and accepts with a typed full name and "li e concordo". The record
 * keeps the instant (the database's clock), the person (the portal account of that access), the
 * address the edge vouches for, the browser, the exact sentence accepted and the SHA-256 of the
 * file that was signed. It is a simple electronic acceptance, not an ICP-Brasil signature, and a
 * signed record is final (trigger in migration 0113).
 */
const missing = () => new CapabilityError('NOT_FOUND', 'Documento não encontrado.');
const columns = `r.id,r.file_id AS fileId,f.name AS fileName,r.title,r.message,r.state,r.case_id AS caseId,r.document_sha256 AS documentSha256,r.requested_at AS requestedAt,
  r.first_viewed_at AS firstViewedAt,r.signed_at AS signedAt,r.signer_name AS signerName,r.cancelled_at AS cancelledAt`;
const officeColumns = `${columns},r.signer_email AS signerEmail,r.signer_ip AS signerIp,r.signer_user_agent AS signerUserAgent,r.acceptance_text AS acceptanceText`;

export async function requestSignature(context: WorkspaceContext, raw: unknown) {
  const input = work.requestSignatureInput.parse(raw);
  context = await requirePortalStaff(context, input.clientId, true);
  const requestId = await aclTransaction(async tx => {
    await requirePortalStaff(context, input.clientId, true, tx);
    const caseId = input.caseId ?? null;
    if (caseId) await requirePortalCase(context, input.clientId, caseId, tx);
    const file = await tx.prepare(`SELECT id,sha256 FROM client_portal_file WHERE office_id=? AND client_id=? AND id=? AND kind='published' AND revoked_at IS NULL FOR SHARE`)
      .get<{ id: string; sha256: string }>(context.officeId, input.clientId, input.fileId);
    if (!file) throw missing();
    if (!await tx.prepare('SELECT 1 FROM client_portal_access WHERE office_id=? AND client_id=? AND revoked_at IS NULL').get(context.officeId, input.clientId))
      throw new CapabilityError('CONFLICT', 'Libere o acesso do cliente ao portal antes de pedir uma assinatura.');
    const id = randomUUID();
    const inserted = await tx.prepare(`INSERT INTO portal_signature_request(id,office_id,client_id,file_id,title,message,document_sha256,requested_by,idempotency_key,case_id)
      VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(office_id,requested_by,idempotency_key) DO NOTHING`)
      .run(id, context.officeId, input.clientId, file.id, input.title, input.message || null, file.sha256, context.userId, input.idempotencyKey, caseId);
    const row = await tx.prepare('SELECT id,file_id,client_id,case_id FROM portal_signature_request WHERE office_id=? AND requested_by=? AND idempotency_key=?')
      .get<{ id: string; file_id: string; client_id: string; case_id: string | null }>(context.officeId, context.userId, input.idempotencyKey);
    if (!row || row.file_id !== file.id || row.client_id !== input.clientId || row.case_id !== caseId)
      throw new CapabilityError('CONFLICT', 'Esta chave de envio já foi usada para outro documento.');
    if (inserted.changes) await recordAudit(tx, { officeId: context.officeId, action: 'portal.signature_requested', actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
      resource: { kind: 'client', id: input.clientId, label: input.title, caseId } });
    return row.id;
  }).catch(error => {
    // A second open request for the same file hits the partial unique index.
    if ((error as { code?: string }).code === '23505') throw new CapabilityError('CONFLICT', 'Este documento já tem um pedido de assinatura em aberto ou assinado.');
    throw error;
  });
  return { id: requestId };
}

/**
 * One step for the lawyer: the document (a file already in the portal, a PDF of the Cofre or a Lume
 * document) goes to the client and is asked for signature. The same key repeats safely: a retry
 * finds the file and the request it made before.
 */
export async function sendForSignature(context: WorkspaceContext, raw: unknown) {
  const input = work.sendForSignatureInput.parse(raw);
  const { source, clientId, idempotencyKey, caseId } = input;
  const file = source.kind === 'file' ? { id: source.fileId }
    : source.kind === 'vault' ? await publishPortalVaultDocument(context, { clientId, documentId: source.documentId, idempotencyKey, caseId })
    : await publishPortalArtifact(context, { clientId, artifactId: source.artifactId, version: source.version, idempotencyKey, caseId });
  return { ...await requestSignature(context, { clientId, fileId: file.id, title: input.title, message: input.message, idempotencyKey, caseId }), fileId: file.id };
}

export async function cancelSignature(context: WorkspaceContext, raw: unknown) {
  const input = work.cancelSignatureInput.parse(raw);
  context = await requirePortalStaff(context, input.clientId, true);
  await aclTransaction(async tx => {
    await requirePortalStaff(context, input.clientId, true, tx);
    const row = await tx.prepare('SELECT state,title FROM portal_signature_request WHERE office_id=? AND client_id=? AND id=? FOR UPDATE').get<{ state: string; title: string }>(context.officeId, input.clientId, input.requestId);
    if (!row) throw missing();
    if (row.state === 'signed') throw new CapabilityError('CONFLICT', 'Este documento já foi assinado e o pedido não pode ser cancelado.');
    if (row.state === 'cancelled') return;
    await tx.prepare("UPDATE portal_signature_request SET state='cancelled',cancelled_at=clock_timestamp(),cancelled_by=? WHERE office_id=? AND client_id=? AND id=?")
      .run(context.userId, context.officeId, input.clientId, input.requestId);
    await recordAudit(tx, { officeId: context.officeId, action: 'portal.signature_cancelled', actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
      resource: { kind: 'client', id: input.clientId, label: row.title } });
  });
  return { cancelled: true };
}

const documentUrl = (base: string, fileId: string) => `${base}/${encodeURIComponent(fileId)}`;

/** The signature requests of one client, newest first, with where each acceptance came from. */
export async function officeSignatures(context: WorkspaceContext, clientId: string, tx: Pick<Transaction, 'prepare'> = database) {
  const rows = await tx.prepare(`SELECT ${officeColumns} FROM portal_signature_request r JOIN client_portal_file f ON f.office_id=r.office_id AND f.id=r.file_id
    WHERE r.office_id=? AND r.client_id=? ORDER BY r.requested_at DESC,r.id DESC LIMIT 100`).all<Record<string, unknown>>(context.officeId, clientId);
  return work.officeSignatureDto.array().parse(rows.map(row => ({ ...row, documentUrl: documentUrl(`/api/client-portal/manage/${encodeURIComponent(clientId)}/files`, String(row.fileId)) })));
}

/** What the client sees: their own requests, without cancelled ones and without the address of the acceptance. */
export async function clientSignatures(context: ClientContext, accessId: string) {
  const access = await requireClientPortalAccess(context, accessId);
  const rows = await database.prepare(`SELECT ${columns} FROM portal_signature_request r JOIN client_portal_file f ON f.office_id=r.office_id AND f.id=r.file_id
    WHERE r.office_id=? AND r.client_id=? AND r.state<>'cancelled' AND f.revoked_at IS NULL ORDER BY r.requested_at DESC,r.id DESC LIMIT 100`).all<Record<string, unknown>>(access.office_id, access.client_id);
  await requireClientPortalAccess(context, accessId);
  return work.clientSignatureDto.array().parse(rows.map(row => ({ ...row, documentUrl: documentUrl(`/api/client-portal/${accessId}/files`, String(row.fileId)) })));
}

/** The client's acceptance. Every fact of the record comes from the session, the database or the request, never from the body. */
export async function signPortalDocument(context: ClientContext, accessId: string, requestId: string, raw: unknown, facts: AuditRequest) {
  const input = work.signDocumentInput.parse(raw);
  const access = await requireClientPortalAccess(context, accessId);
  const pending = await database.prepare(`SELECT r.file_id,r.state,r.document_sha256,r.first_viewed_at FROM portal_signature_request r
    WHERE r.office_id=? AND r.client_id=? AND r.id=?`).get<{ file_id: string; state: string; document_sha256: string; first_viewed_at: string | null }>(access.office_id, access.client_id, requestId);
  if (!pending) throw missing();
  if (pending.state !== 'pending') throw new CapabilityError('CONFLICT', pending.state === 'signed' ? 'Este documento já foi assinado.' : 'O escritório cancelou o pedido de assinatura deste documento.');
  if (!pending.first_viewed_at) throw new CapabilityError('CONFLICT', 'Abra e leia o documento antes de assinar.');
  // The signature covers the bytes the client can read now: the stored file is read back and hashed.
  const file = await readPortalFile(access.office_id, access.client_id, pending.file_id);
  const hash = createHash('sha256').update(file.bytes).digest('hex');
  if (hash !== pending.document_sha256) throw new CapabilityError('CONFLICT', 'O documento mudou depois do pedido. Peça um novo pedido ao escritório.');
  return aclTransaction(async tx => {
    await requireClientPortalAccess(context, accessId, tx, true);
    const row = await tx.prepare(`SELECT r.title,r.state,r.document_sha256,r.first_viewed_at,f.revoked_at FROM portal_signature_request r
      JOIN client_portal_file f ON f.office_id=r.office_id AND f.id=r.file_id WHERE r.office_id=? AND r.client_id=? AND r.id=? FOR UPDATE OF r`)
      .get<{ title: string; state: string; document_sha256: string; first_viewed_at: string | null; revoked_at: string | null }>(access.office_id, access.client_id, requestId);
    if (!row || row.revoked_at) throw missing();
    if (row.state !== 'pending') throw new CapabilityError('CONFLICT', row.state === 'signed' ? 'Este documento já foi assinado.' : 'O escritório cancelou o pedido de assinatura deste documento.');
    if (row.document_sha256 !== hash || !row.first_viewed_at) throw new CapabilityError('CONFLICT', 'O documento mudou depois do pedido. Atualize a página e confira de novo.');
    await tx.prepare(`UPDATE portal_signature_request SET state='signed',signed_at=clock_timestamp(),signer_access_id=?,signer_user_id=?,signer_name=?,signer_email=?,
      acceptance_text=?,signed_sha256=?,signer_ip=?,signer_user_agent=? WHERE office_id=? AND client_id=? AND id=?`)
      .run(access.id, context.userId, input.fullName, access.email, work.SIGNATURE_ACCEPTANCE_TEXT, hash, clean(facts.ipAddress, 64), clean(facts.userAgent, 300), access.office_id, access.client_id, requestId);
    await recordAudit(tx, { officeId: access.office_id, action: 'portal.document_signed', actorKind: 'client', actorUserId: context.userId, sessionId: context.sessionId,
      resource: { kind: 'client', id: access.client_id, label: row.title }, request: facts });
    await notifyOffice(tx, { officeId: access.office_id, clientId: access.client_id, clientName: access.client_name, event: 'portal.document.signed', dedupeKey: `portal:signed:${requestId}` });
    return { signed: true as const, signerName: input.fullName, documentSha256: hash };
  });
}
