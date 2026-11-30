
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { aclReadTransaction } from '@/lib/acl-transaction';
import type { WorkspaceContext } from '@/lib/application/context';
import { requirePortalCase } from '@/lib/client-portal/cases';
import { database, type Transaction } from '@/lib/database';
import { recordAudit } from '@/lib/office-audit/record';
import type { AuditAction } from '@/lib/office-audit/catalog';
import { captureOperationalError } from '@/lib/observability/report';
import { objectStorage, storageKey } from '@/lib/storage';
import { appendSignAudit, readSignAudit } from './audit';
import { createEnvelopeInput, editEnvelopeInput, listEnvelopeInput, versionInput, voidEnvelopeInput } from './contracts';
import { mintSignerLinks } from './delivery';
import { SignProcessorError, signOutputReceiptKey, signThumbnail } from './processor';
import {
  type Envelope, type EnvelopeKey, envelopeColumns, invalidEnvelopeState, invalidSignInput, missingEnvelope,
  readCopyRecipients, readEnvelope, readFields, readSigners, requireSignOffice, sha256, staleEnvelope,
} from './records';
import { prepareSourcePdf, sourcePdfPages } from './sources';
import { readSignVaultArchive } from './vault-archive';

function view(row: Envelope) {
  return {
    id: row.id, clientId: row.client_id, caseId: row.case_id, portalAccessId: row.portal_access_id,
    title: row.title, status: row.status, version: row.version, createdAt: row.created_at, updatedAt: row.updated_at,
    expiresAt: row.expires_at, sentAt: row.sent_at, completedAt: row.completed_at, declinedAt: row.declined_at,
    voidedAt: row.voided_at, voidReason: row.void_reason, expiredAt: row.expired_at,
    source: { filename: row.source_pdf_filename, sha256: row.source_pdf_sha256, pages: row.source_pdf_pages, byteSize: row.source_pdf_size },
    thumbnailAvailable: row.thumbnail_sha256 !== null,
  };
}

async function auditOffice(tx: Transaction, context: WorkspaceContext, row: Envelope, action: AuditAction) {
  await recordAudit(tx, {
    officeId: context.officeId, action, actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
    resource: { kind: 'sign_envelope', id: row.id, label: row.title, caseId: row.case_id },
  });
}

async function activePortalAccess(tx: Transaction, { office_id, client_id, portal_access_id }: Pick<Envelope, 'office_id' | 'client_id' | 'portal_access_id'>) {
  if (!portal_access_id) return null;
  const access = await tx.prepare(`SELECT email FROM client_portal_access WHERE office_id=? AND client_id=? AND id=?
    AND revoked_at IS NULL AND (accepted_at IS NOT NULL OR expires_at>clock_timestamp()) FOR SHARE`)
    .get<{ email: string }>(office_id, client_id, portal_access_id);
  if (!access) throw invalidSignInput('O acesso do cliente ao portal está indisponível.');
  return { id: portal_access_id, email: access.email };
}

function assertFutureExpiry(expiresAt: string | null | undefined) {
  if (expiresAt && Date.parse(expiresAt) <= Date.now()) throw invalidSignInput('O prazo de assinatura deve estar no futuro.');
}

export async function createSignEnvelope(context: WorkspaceContext, raw: unknown) {
  const input = createEnvelopeInput.parse(raw);
  await requireSignOffice(context);
  assertFutureExpiry(input.expiresAt);
  const source = await prepareSourcePdf(context, input.clientId, input.source);
  const pages = await sourcePdfPages(source.bytes);
  const digest = sha256(source.bytes);
  const objectId = randomUUID();
  const id = `env-${objectId}`;
  const key = { officeId: context.officeId, envelopeId: id };
  const sourceKey = storageKey(context.officeId, objectId, 'pdf');
  const thumbnailKey = storageKey(context.officeId, objectId, 'jpg');
  const storage = await objectStorage();
  let writing = false;
  try {
    return await aclReadTransaction(async tx => {
      await requireSignOffice(context, tx);
      if (!await tx.prepare('SELECT 1 FROM crm_client WHERE office_id=? AND id=? FOR SHARE').get(context.officeId, input.clientId)) throw missingEnvelope();
      if (input.caseId) await requirePortalCase(context, input.clientId, input.caseId, tx);
      const access = await activePortalAccess(tx, { office_id: context.officeId, client_id: input.clientId, portal_access_id: input.portalAccessId ?? null });
      await source.authorize(tx);
      await tx.prepare(`INSERT INTO sign_envelope (id,office_id,client_id,case_id,portal_access_id,portal_email,title,source_pdf_filename,
        source_pdf_key,source_pdf_sha256,source_pdf_pages,source_pdf_size,thumbnail_key,expires_at,created_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, context.officeId, input.clientId, input.caseId ?? null, access?.id ?? null, access?.email.toLowerCase() ?? null,
        input.title, source.filename.slice(0, 500), sourceKey, digest, pages, source.bytes.length, thumbnailKey, input.expiresAt ?? null, context.userId);
      const row = await readEnvelope(tx, key);
      await appendSignAudit(tx, key, { event: 'created', actorType: 'sender', metadata: { documentSha256: digest } }, row.created_at);
      await auditOffice(tx, context, row, 'sign.envelope_created');
      writing = true;
      await storage.put(sourceKey, Buffer.from(source.bytes)).catch(() => { throw new SignProcessorError('SIGN_STORAGE_UNAVAILABLE'); });
      return view(row);
    });
  } catch (error) {
    // On an ambiguous commit, keep a copy the committed envelope may already reference.
    if (writing) {
      const committed = await database.prepare('SELECT 1 FROM sign_envelope WHERE office_id=? AND id=?')
        .get(key.officeId, id).catch(() => true);
      if (!committed) await storage.delete(sourceKey).catch(() => undefined);
    }
    throw error;
  }
}

export async function generateSignThumbnail(key: EnvelopeKey) {
  try {
    await aclReadTransaction(async tx => {
      const row = await readEnvelope(tx, key, true);
      if (row.thumbnail_sha256) return;
      const result = await signThumbnail({
        source: { key: row.source_pdf_key, sha256: row.source_pdf_sha256 }, outputKey: row.thumbnail_key,
      });
      if (result.key !== row.thumbnail_key) throw new SignProcessorError('SIGN_OUTPUT_CONFLICT');
      await tx.prepare('UPDATE sign_envelope SET thumbnail_sha256=? WHERE office_id=? AND id=?')
        .run(result.sha256, key.officeId, key.envelopeId);
    });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'SIGN_ENVELOPE_NOT_FOUND') return;
    const code = error instanceof SignProcessorError ? error.code : 'SIGN_PROCESSING_FAILED';
    captureOperationalError(new SignProcessorError(code), 'sign.thumbnail', { code });
  }
}

export async function listSignEnvelopes(context: WorkspaceContext, raw: unknown = {}) {
  await requireSignOffice(context);
  const input = listEnvelopeInput.parse(raw);
  const rows = await database.prepare(`SELECT ${envelopeColumns} FROM sign_envelope
    WHERE office_id=? AND deleted_at IS NULL AND (?::text IS NULL OR client_id=?) AND (?::text IS NULL OR status=?)
    AND (?::text IS NULL OR (created_at,id)<(SELECT created_at,id FROM sign_envelope WHERE office_id=? AND id=?))
    ORDER BY created_at DESC,id DESC LIMIT ?`)
    .all<Envelope>(context.officeId, input.clientId ?? null, input.clientId ?? null, input.status ?? null, input.status ?? null,
      input.before ?? null, context.officeId, input.before ?? null, input.limit + 1);
  const page = rows.slice(0, input.limit);
  // The office's list shows how far each envelope got: signers who signed or declined, and a failed seal.
  const progress = page.length ? await database.prepare(`SELECT e.id,
      (SELECT count(*)::int FROM sign_signer s WHERE s.office_id=e.office_id AND s.envelope_id=e.id) AS signers,
      (SELECT count(*)::int FROM sign_signer s WHERE s.office_id=e.office_id AND s.envelope_id=e.id AND s.status='signed') AS signed,
      (SELECT count(*)::int FROM sign_signer s WHERE s.office_id=e.office_id AND s.envelope_id=e.id AND s.status='declined') AS declined,
      j.status AS job_status, j.last_error_code AS job_error
    FROM sign_envelope e LEFT JOIN sign_finalization_job j ON j.office_id=e.office_id AND j.envelope_id=e.id
    WHERE e.office_id=? AND e.id=ANY(?::text[])`)
    .all<{ id: string; signers: number; signed: number; declined: number; job_status: string | null; job_error: string | null }>(
      context.officeId, page.map(row => row.id)) : [];
  const byId = new Map(progress.map(row => [row.id, row]));
  const items = page.map(row => {
    const facts = byId.get(row.id);
    return {
      ...view(row),
      progress: { signers: facts?.signers ?? 0, signed: facts?.signed ?? 0, declined: facts?.declined ?? 0 },
      finalization: facts?.job_status ? { status: facts.job_status, lastErrorCode: facts.job_error } : null,
    };
  });
  return { items, next: rows.length > input.limit ? items.at(-1)?.id ?? null : null };
}

export async function getSignEnvelope(context: WorkspaceContext, envelopeId: string) {
  return aclReadTransaction(async tx => {
    await requireSignOffice(context, tx);
    const key = { officeId: context.officeId, envelopeId };
    const row = await readEnvelope(tx, key, true);
    const signers = (await readSigners(tx, key)).map(signer => ({
      id: signer.id, name: signer.name, email: signer.email, role: signer.role, order: signer.sign_order, status: signer.status,
      portalAccessId: signer.portal_access_id, signedAt: signer.signed_at, declinedAt: signer.declined_at, declineReason: signer.decline_reason,
      ipAddress: signer.signer_ip, userAgent: signer.signer_user_agent,
    }));
    const fields = (await readFields(tx, key)).map(field => ({
      id: field.id, signerId: field.signer_id, page: field.page, type: field.type,
      x: field.x, y: field.y, width: field.width, height: field.height, required: field.required,
      value: field.value, checked: field.checked, inputMethod: field.input_method, imageSha256: field.image_sha256,
    }));
    const copyRecipients = await readCopyRecipients(tx, key);
    const audit = await readSignAudit(tx, key);
    const finalization = await tx.prepare(`SELECT status, attempts, last_error_code AS "lastErrorCode",
      signed_pdf_sha256 AS "signedPdfSha256", certificate_sha256 AS "certificateSha256"
      FROM sign_finalization_job WHERE office_id=? AND envelope_id=?`).get(key.officeId, envelopeId);
    const vaultArchive = await readSignVaultArchive(tx, key, context.userId);
    return { ...view(row), signers, fields, copyRecipients, audit, finalization: finalization ?? null, vaultArchive };
  });
}

export async function getSignEnvelopeAudit(context: WorkspaceContext, envelopeId: string) {
  await requireSignOffice(context);
  const key = { officeId: context.officeId, envelopeId };
  await readEnvelope(database, key);
  return readSignAudit(database, key);
}

type DraftLayout = NonNullable<z.infer<typeof editEnvelopeInput>['layout']>;

async function writeLayout(tx: Transaction, row: Envelope, layout: DraftLayout) {
  const ids = new Set(layout.signers.map(signer => signer.id));
  const unique = <T>(items: T[], value: (item: T) => string) => new Set(items.map(value)).size === items.length;
  if (ids.size !== layout.signers.length || !unique(layout.signers, item => item.email) || !unique(layout.fields, field => field.id)
    || !unique(layout.copyRecipients, item => item.id) || !unique(layout.copyRecipients, item => item.email)
    || layout.fields.some(field => !ids.has(field.signerId) || field.page > row.source_pdf_pages)) {
    throw invalidSignInput('Confira os signatários, os campos e os destinatários de cópia.');
  }
  const linked = layout.signers.filter(signer => signer.portalAccessId);
  if (linked.length) {
    const access = await activePortalAccess(tx, row);
    if (linked.length > 1 || !access || linked.some(signer => signer.role !== 'client'
      || signer.portalAccessId !== access.id || signer.email !== access.email.toLowerCase())) {
      throw invalidSignInput('Vincule ao portal apenas o signatário que corresponde ao acesso do cliente.');
    }
  }

  const key = [row.office_id, row.id];
  for (const table of ['sign_field', 'sign_signer', 'sign_copy_recipient']) {
    await tx.prepare(`DELETE FROM ${table} WHERE office_id=? AND envelope_id=?`).run(...key);
  }
  await tx.prepare(`INSERT INTO sign_signer (office_id,envelope_id,id,name,email,role,sign_order,portal_access_id)
    SELECT ?,?,id,name,email,role,"order","portalAccessId" FROM jsonb_to_recordset(?::jsonb)
      AS s(id text,name text,email text,role text,"order" integer,"portalAccessId" text)`).run(...key, JSON.stringify(layout.signers));
  await tx.prepare(`INSERT INTO sign_field (office_id,envelope_id,id,signer_id,page,type,x,y,width,height,required)
    SELECT ?,?,id,"signerId",page,type,x,y,width,height,required FROM jsonb_to_recordset(?::jsonb)
      AS f(id text,"signerId" text,page integer,type text,x double precision,y double precision,width double precision,height double precision,required boolean)`)
    .run(...key, JSON.stringify(layout.fields));
  await tx.prepare(`INSERT INTO sign_copy_recipient (office_id,envelope_id,id,name,email)
    SELECT ?,?,id,name,email FROM jsonb_to_recordset(?::jsonb) AS r(id text,name text,email text)`).run(...key, JSON.stringify(layout.copyRecipients));
}

async function lockOfficeEnvelope(tx: Transaction, context: WorkspaceContext, envelopeId: string, version: number) {
  await requireSignOffice(context, tx);
  const row = await readEnvelope(tx, { officeId: context.officeId, envelopeId }, true);
  if (row.version !== version) throw staleEnvelope();
  return row;
}

export async function editSignEnvelope(context: WorkspaceContext, envelopeId: string, raw: unknown) {
  const input = editEnvelopeInput.parse(raw);
  assertFutureExpiry(input.expiresAt);
  return aclReadTransaction(async tx => {
    const row = await lockOfficeEnvelope(tx, context, envelopeId, input.version);
    if (row.status !== 'draft') throw invalidEnvelopeState();
    if (input.layout) await writeLayout(tx, row, input.layout);
    await tx.prepare(`UPDATE sign_envelope SET title=?, expires_at=?, version=version+1, updated_at=clock_timestamp()
      WHERE office_id=? AND id=?`).run(input.title ?? row.title, input.expiresAt === undefined ? row.expires_at : input.expiresAt, context.officeId, envelopeId);
    const updated = await readEnvelope(tx, { officeId: context.officeId, envelopeId });
    await auditOffice(tx, context, updated, 'sign.envelope_edited');
    return view(updated);
  });
}

export async function sendSignEnvelope(context: WorkspaceContext, envelopeId: string, raw: unknown) {
  const { version } = versionInput.parse(raw);
  const key = { officeId: context.officeId, envelopeId };
  return aclReadTransaction(async tx => {
    const row = await lockOfficeEnvelope(tx, context, envelopeId, version);
    if (row.status !== 'draft') throw invalidEnvelopeState();
    assertFutureExpiry(row.expires_at);
    const access = await activePortalAccess(tx, row);
    if (access && access.email.toLowerCase() !== row.portal_email) throw invalidSignInput('O e-mail do acesso ao portal mudou.');
    const signers = await readSigners(tx, key);
    const fields = await readFields(tx, key);
    const signatureHolders = new Set(fields.filter(field => field.type === 'signature').map(field => field.signer_id));
    if (!signers.length || signers.some(signer => !signatureHolders.has(signer.id))) {
      throw invalidSignInput('Inclua ao menos um campo de assinatura para cada signatário.');
    }
    const portalSigner = signers.find(signer => signer.portal_access_id);
    if (portalSigner && portalSigner.email !== access?.email.toLowerCase()) throw invalidSignInput('O e-mail do acesso ao portal mudou.');
    await mintSignerLinks(tx, key, signers);
    await tx.prepare(`UPDATE sign_envelope SET status='sent', sent_at=clock_timestamp(), updated_at=clock_timestamp(), version=version+1
      WHERE office_id=? AND id=?`).run(context.officeId, envelopeId);
    const updated = await readEnvelope(tx, key);
    await appendSignAudit(tx, key, { event: 'sent', actorType: 'sender', metadata: { documentSha256: row.source_pdf_sha256 } });
    await auditOffice(tx, context, updated, 'sign.envelope_sent');
    return view(updated);
  });
}

export async function retrySignEnvelope(context: WorkspaceContext, envelopeId: string, raw: unknown) {
  const { version } = versionInput.parse(raw);
  const key = { officeId: context.officeId, envelopeId };
  return aclReadTransaction(async tx => {
    const row = await lockOfficeEnvelope(tx, context, envelopeId, version);
    if (row.status !== 'finalizing') throw invalidEnvelopeState();
    const reset = await tx.prepare(`UPDATE sign_finalization_job SET status='queued',attempts=0,
      run_after=clock_timestamp(),finished_at=NULL,last_error_code=NULL,lease_token=NULL,lease_until=NULL
      WHERE office_id=? AND envelope_id=? AND status='failed' RETURNING id`).get<{ id: string }>(key.officeId, envelopeId);
    if (!reset) throw invalidEnvelopeState();
    await tx.prepare('UPDATE sign_envelope SET version=version+1,updated_at=clock_timestamp() WHERE office_id=? AND id=?')
      .run(key.officeId, envelopeId);
    await appendSignAudit(tx, key, { event: 'finalization_retried', actorType: 'sender', metadata: { jobId: reset.id } });
    const updated = await readEnvelope(tx, key);
    await auditOffice(tx, context, updated, 'sign.envelope_finalization_retried');
    return view(updated);
  });
}

export async function voidSignEnvelope(context: WorkspaceContext, envelopeId: string, raw: unknown) {
  const input = voidEnvelopeInput.parse(raw);
  const key = { officeId: context.officeId, envelopeId };
  return aclReadTransaction(async tx => {
    const row = await lockOfficeEnvelope(tx, context, envelopeId, input.version);
    const failed = row.status === 'finalizing' && await tx.prepare(`SELECT 1 FROM sign_finalization_job
      WHERE office_id=? AND envelope_id=? AND status='failed'`).get(context.officeId, envelopeId);
    if (row.status !== 'sent' && row.status !== 'in_progress' && !failed) throw invalidEnvelopeState();
    await tx.prepare(`UPDATE sign_envelope SET status='voided', voided_at=clock_timestamp(), void_reason=?,
      updated_at=clock_timestamp(), version=version+1 WHERE office_id=? AND id=?`).run(input.reason, context.officeId, envelopeId);
    const updated = await readEnvelope(tx, key);
    await appendSignAudit(tx, key, { event: 'voided', actorType: 'sender', metadata: { reason: input.reason } });
    await auditOffice(tx, context, updated, 'sign.envelope_voided');
    return view(updated);
  });
}

export async function deleteSignDraft(context: WorkspaceContext, envelopeId: string, raw: unknown) {
  const { version } = versionInput.parse(raw);
  const key = { officeId: context.officeId, envelopeId };
  return aclReadTransaction(async tx => {
    const row = await lockOfficeEnvelope(tx, context, envelopeId, version);
    if (row.status !== 'draft') throw invalidEnvelopeState();
    await appendSignAudit(tx, key, { event: 'deleted', actorType: 'sender' });
    await auditOffice(tx, context, row, 'sign.envelope_deleted');
    await tx.prepare(`UPDATE sign_envelope SET deleted_at=clock_timestamp(), updated_at=clock_timestamp(), version=version+1
      WHERE office_id=? AND id=?`).run(context.officeId, envelopeId);
    for (const objectKey of [row.source_pdf_key, row.thumbnail_key, signOutputReceiptKey(row.thumbnail_key)]) {
      await tx.prepare("INSERT INTO vault_deletion_queue (id,office_id,target_kind,target_ref) VALUES (?,?,'object',?)")
        .run(randomUUID(), context.officeId, objectKey);
    }
    return { id: envelopeId, deleted: true };
  });
}
