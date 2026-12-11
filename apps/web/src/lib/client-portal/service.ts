import 'server-only';
import { aclReadTransaction, aclTransaction } from '@/lib/acl-transaction';
import { pinnedArtifactTemplate } from '@/lib/artifact-file';
import { artifactPolicy, assertPolicyAccess, vaultPolicy, assertExternalDelivery, combinePolicy, parsePolicy, personPolicy, type ContentPolicy } from '@/lib/content-policy';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { database, type Transaction } from '@/lib/database';
import { assertCapabilityAllowed, assertSourcesAdmitted, type WorkspaceContext } from '@/lib/application/context';
import { CapabilityError } from '@/lib/capabilities/errors';
import { objectStorage, storageKey } from '@/lib/storage';
import { validatedFileName } from '@/lib/application/uploads-service';
import { ownedArtifact } from '@/lib/ai-store';
import { readVaultDocumentFile } from '@/lib/vault';
import { exportDocument } from '@/lib/document-export';
import { exportPdf } from '@/lib/document-pdf';
import { chargeDocumentTitle, getCharge } from '@/lib/honorarios/charges';
import type { AuditRequest } from '@/lib/office-audit/request';
import { listPortalSignEnvelopes } from '@/lib/sign/portal-read';
import { requirePortalCase } from './cases';
import { invitationHash } from './invitations';
import { notifyOffice } from './office-events';
import { finishTask, lockTask, missingItemFile, missingTaskItem, taskItem, type TaskKey } from './task-submission';
import * as contract from './contracts';

export type ClientContext = { userId: string; sessionId: string; signal?: AbortSignal };
type Access = { id: string; office_id: string; client_id: string; office_name: string; client_name: string; email: string };
const missing = () => new CapabilityError('NOT_FOUND', 'Acesso ou arquivo não encontrado.');
const conflict = () => new CapabilityError('CONFLICT', 'O acesso mudou. Atualize a página antes de continuar.');
const cancelled = () => new CapabilityError('CONFLICT', 'Esta cobrança foi cancelada.');
const fileFields = `f.id,f.name,f.kind,f.mime_type AS mimeType,f.byte_size AS byteSize,f.created_at AS createdAt,f.installment_id AS installmentId,
  f.task_id AS taskId,f.item_id AS itemId,f.case_id AS caseId,u.name AS createdByName`;

async function clientAccess(context: ClientContext, accessId: string, tx: Transaction = database, lock = false) {
  context.signal?.throwIfAborted();
  if (!await tx.prepare(`SELECT 1 FROM session WHERE id=? AND userId=? AND realm='portal' AND expiresAt>clock_timestamp()${lock ? ' FOR SHARE' : ''}`).get(context.sessionId, context.userId))
    throw new CapabilityError('UNAUTHENTICATED', 'Sua sessão foi encerrada. Entre novamente para continuar.');
  const row = await tx.prepare(`SELECT p.id,p.office_id,p.client_id,p.email,o.name AS office_name,c.name AS client_name
    FROM client_portal_access p JOIN office o ON o.id=p.office_id JOIN crm_client c ON c.office_id=p.office_id AND c.id=p.client_id
    WHERE p.id=? AND p.user_id=? AND p.revoked_at IS NULL AND p.accepted_at IS NOT NULL ${lock ? 'FOR SHARE OF p' : ''}`)
    .get<Access>(accessId, context.userId);
  if (!row) throw missing();
  return row;
}
async function staff(context: WorkspaceContext, clientId: string, write = false, tx: Transaction = database) {
  context = await assertCapabilityAllowed(context, write ? 'k5_crm_update_client' : 'k5_crm_get_client', tx);
  if (context.caseScope || !await tx.prepare('SELECT 1 FROM crm_client WHERE office_id=? AND id=?').get(context.officeId, clientId)) throw missing();
  return context;
}
export { clientAccess as requireClientPortalAccess, staff as requirePortalStaff };
export type { Access as PortalAccess };
/** The client's name for an audit line; read in the office of the session. */
export async function portalClientName(context: Pick<WorkspaceContext, 'officeId'>, clientId: string) {
  return (await database.prepare('SELECT name FROM crm_client WHERE office_id=? AND id=?').get<{ name: string }>(context.officeId, clientId))?.name ?? null;
}
function files(rows: unknown[], base: string) {
  return contract.portalFileDto.array().parse(rows.map(row => {
    const file = z.object({ id: z.string() }).passthrough().parse(row);
    return { ...file, url: `${base}/${encodeURIComponent(file.id)}` };
  }));
}

export async function managePortal(context: WorkspaceContext, clientId: string) {
  context = await staff(context, clientId);
  const access = await database.prepare(`SELECT id,email,version,expires_at AS expiresAt,accepted_at AS acceptedAt,last_access_at AS lastAccessAt,
    invite_sent_at AS inviteSentAt,invite_delivery AS inviteDelivery,
    CASE WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN accepted_at IS NOT NULL THEN 'active' WHEN expires_at<=CURRENT_TIMESTAMP THEN 'expired' ELSE 'invited' END AS state
    FROM client_portal_access WHERE office_id=? AND client_id=?`).get(context.officeId, clientId);
  const rows = await database.prepare(`SELECT ${fileFields},f.content_policy,f.sha256,f.source_ref,f.created_by FROM client_portal_file f JOIN "user" u ON u.id=f.created_by
    WHERE f.office_id=? AND f.client_id=? AND f.revoked_at IS NULL ORDER BY f.created_at DESC,f.id DESC LIMIT 100`).all(context.officeId, clientId);
  const candidates = await database.prepare('SELECT id,title,version FROM ai_artifact WHERE office_id=? AND user_id=? ORDER BY updated_at DESC LIMIT 50').all(context.officeId, context.userId);
  const artifacts = [];
  for (const candidate of candidates) {
    try { await assertExternalDelivery(context.userId, await artifactPolicy(context, String(candidate.id))); artifacts.push(candidate); }
    catch (error) { if (!(error instanceof CapabilityError)) throw error; }
  }
  // The lawyer's WhatsApp messages name the office (whatsapp.tsx).
  const office = await database.prepare('SELECT name FROM office WHERE id=?').get<{ name: string }>(context.officeId);
  return contract.portalManageDto.parse({ officeName: office?.name, access: access ?? null, files: files(await visiblePortalFiles(rows), `/api/client-portal/manage/${encodeURIComponent(clientId)}/files`), artifacts });
}
export async function invitePortal(context: WorkspaceContext, raw: unknown) {
  const input = contract.invitePortalInput.parse(raw); context = await staff(context, input.clientId, true);
  const token = randomBytes(32).toString('base64url');
  await aclTransaction(async tx => {
    await tx.prepare('SELECT id FROM crm_client WHERE office_id=? AND id=? FOR UPDATE').get(context.officeId, input.clientId);
    await staff(context, input.clientId, true, tx);
    const current = await tx.prepare('SELECT version FROM client_portal_access WHERE office_id=? AND client_id=?').get<{ version: number }>(context.officeId, input.clientId);
    if ((current?.version ?? 0) !== input.version) throw conflict();
    await tx.prepare(`INSERT INTO client_portal_access(id,office_id,client_id,email,token_hash,expires_at,invited_by)
      VALUES(?,?,?,?,?,CURRENT_TIMESTAMP+INTERVAL '7 days',?) ON CONFLICT(office_id,client_id) DO UPDATE SET email=EXCLUDED.email,token_hash=EXCLUDED.token_hash,
      expires_at=EXCLUDED.expires_at,invited_by=EXCLUDED.invited_by,user_id=NULL,accepted_at=NULL,revoked_at=NULL,last_access_at=NULL,invite_sent_at=NULL,invite_delivery=NULL,
      version=client_portal_access.version+1,updated_at=CURRENT_TIMESTAMP`)
      .run(randomUUID(), context.officeId, input.clientId, input.email, invitationHash(token), context.userId);
    await staff(context, input.clientId, true, tx);
  });
  return { ...(await managePortal(context, input.clientId)), invitationPath: `/client/invite/${token}` };
}
export async function revokePortal(context: WorkspaceContext, raw: unknown) {
  const input = contract.revokePortalInput.parse(raw); context = await staff(context, input.clientId, true);
  await aclTransaction(async tx => {
    await tx.prepare('SELECT id FROM crm_client WHERE office_id=? AND id=? FOR UPDATE').get(context.officeId, input.clientId);
    await staff(context, input.clientId, true, tx);
    const current = await tx.prepare('SELECT user_id FROM client_portal_access WHERE office_id=? AND client_id=? AND version=? FOR UPDATE')
      .get<{ user_id: string | null }>(context.officeId, input.clientId, input.version);
    if (!current) throw conflict();
    await tx.prepare(`UPDATE client_portal_access SET revoked_at=CURRENT_TIMESTAMP,token_hash=NULL,version=version+1,updated_at=CURRENT_TIMESTAMP
      WHERE office_id=? AND client_id=?`).run(context.officeId, input.clientId);
    if (current.user_id) await tx.prepare(`DELETE FROM session s WHERE s."userId"=? AND s.realm='portal' AND NOT EXISTS (
      SELECT 1 FROM client_portal_access p WHERE p.user_id=s."userId" AND p.accepted_at IS NOT NULL AND p.revoked_at IS NULL)`).run(current.user_id);
    await staff(context, input.clientId, true, tx);
  });
  return managePortal(context, input.clientId);
}
/** A new link for an invitation that has not been accepted, to the same address. The old link stops working. */
export async function resendPortalInvite(context: WorkspaceContext, raw: unknown) {
  const input = contract.resendPortalInput.parse(raw); context = await staff(context, input.clientId, true);
  const token = randomBytes(32).toString('base64url');
  await aclTransaction(async tx => {
    await tx.prepare('SELECT id FROM crm_client WHERE office_id=? AND id=? FOR UPDATE').get(context.officeId, input.clientId);
    await staff(context, input.clientId, true, tx);
    const result = await tx.prepare(`UPDATE client_portal_access SET token_hash=?,expires_at=CURRENT_TIMESTAMP+INTERVAL '7 days',invited_by=?,invite_sent_at=NULL,invite_delivery=NULL,
      version=version+1,updated_at=CURRENT_TIMESTAMP WHERE office_id=? AND client_id=? AND version=? AND accepted_at IS NULL AND revoked_at IS NULL`)
      .run(invitationHash(token), context.userId, context.officeId, input.clientId, input.version);
    if (!result.changes) throw conflict();
    await staff(context, input.clientId, true, tx);
  });
  return { ...(await managePortal(context, input.clientId)), invitationPath: `/client/invite/${token}` };
}
export async function portalChoices(context: ClientContext) {
  if (!await database.prepare("SELECT 1 FROM session WHERE id=? AND userId=? AND realm='portal' AND expiresAt>clock_timestamp()").get(context.sessionId, context.userId))
    throw new CapabilityError('UNAUTHENTICATED', 'Entre novamente para continuar.');
  const accesses = await database.prepare(`SELECT p.id,o.name AS officeName,c.name AS clientName FROM client_portal_access p
    JOIN office o ON o.id=p.office_id JOIN crm_client c ON c.office_id=p.office_id AND c.id=p.client_id
    WHERE p.user_id=? AND p.revoked_at IS NULL AND p.accepted_at IS NOT NULL ORDER BY o.name,c.name`).all(context.userId);
  return contract.portalChoicesDto.parse({ accesses });
}
async function chargeForClient(access: Access, installmentId: string, payable = false) {
  const row = await database.prepare(`SELECT p.published_by FROM client_portal_charge p JOIN office_member m ON m.office_id=p.office_id AND m.user_id=p.published_by
    WHERE p.office_id=? AND p.client_id=? AND p.installment_id=?`).get<{ published_by: string }>(access.office_id, access.client_id, installmentId);
  if (!row) throw missing();
  const charge = await getCharge({ userId: row.published_by, officeId: access.office_id }, { installmentId });
  if (charge.installment.status === 'cancelled') { if (payable) throw cancelled(); return { ...charge, boleto: null }; }
  if (charge.boleto) await assertExternalDelivery(row.published_by, await vaultPolicy(charge.boleto.id));
  return charge;
}
export async function clientPortal(context: ClientContext, accessId: string) {
  const access = await clientAccess(context, accessId);
  const rows = await database.prepare(`SELECT ${fileFields},f.content_policy,f.sha256,f.source_ref,f.created_by FROM client_portal_file f JOIN "user" u ON u.id=f.created_by
    WHERE f.office_id=? AND f.client_id=? AND f.revoked_at IS NULL ORDER BY f.created_at DESC,f.id DESC LIMIT 100`).all(access.office_id, access.client_id);
  const ids = await database.prepare('SELECT installment_id FROM client_portal_charge WHERE office_id=? AND client_id=? ORDER BY published_at DESC LIMIT 100')
    .all<{ installment_id: string }>(access.office_id, access.client_id);
  const charges: z.output<typeof contract.portalChargeDto>[] = [];
  for (const { installment_id: id } of ids) {
    try {
      const charge = await chargeForClient(access, id);
      charges.push({ id, title: charge.installment.title, number: charge.installment.number, dueOn: charge.installment.dueOn, pendingCents: charge.installment.pendingCents,
        status: charge.installment.status, message: charge.message,
        pdfUrl: charge.pdfUrl ? `/api/client-portal/${accessId}/charges/${encodeURIComponent(id)}/pdf?version=${charge.version}` : null,
        boletoUrl: charge.boleto ? `/api/client-portal/${accessId}/charges/${encodeURIComponent(id)}/boleto` : null });
    } catch (error) { if (!(error instanceof CapabilityError && ['NOT_FOUND','FORBIDDEN'].includes(error.code))) throw error; }
  }
  const visible = await visiblePortalFiles(rows);
  const currentAccess = await clientAccess(context, accessId);
  const envelopes = await listPortalSignEnvelopes(currentAccess);
  return contract.portalViewDto.parse({ accessId, officeName: access.office_name, clientName: access.client_name,
    files: files(visible, `/api/client-portal/${accessId}/files`), charges, envelopes });
}
export async function publishPortalCharge(context: WorkspaceContext, raw: unknown) {
  const input = contract.publishChargeInput.parse(raw); context = await staff(context, input.clientId, true);
  const charge = await getCharge(context, { installmentId: input.installmentId });
  if (charge.installment.clientId !== input.clientId || charge.version !== input.version || !charge.pdfUrl) throw conflict();
  if (charge.boleto) await assertExternalDelivery(context.userId, await vaultPolicy(charge.boleto.id));
  await database.prepare(`INSERT INTO client_portal_charge(office_id,client_id,installment_id,published_by) VALUES(?,?,?,?)
    ON CONFLICT(office_id,installment_id) DO UPDATE SET published_by=EXCLUDED.published_by,published_at=CURRENT_TIMESTAMP`)
    .run(context.officeId, input.clientId, input.installmentId, context.userId);
  return { published: true };
}
export async function withdrawPortalCharge(context: WorkspaceContext, raw: unknown) {
  const input = contract.publishChargeInput.parse(raw); context = await staff(context, input.clientId, true);
  const charge = await getCharge(context, { installmentId: input.installmentId });
  if (charge.installment.clientId !== input.clientId || charge.version !== input.version) throw conflict();
  await database.prepare('DELETE FROM client_portal_charge WHERE office_id=? AND client_id=? AND installment_id=? AND published_by=?')
    .run(context.officeId, input.clientId, input.installmentId, context.userId);
  return { published: false };
}

const MAX_BYTES = 20_000_000;
function validateFile(file: File, published: boolean) {
  const name = validatedFileName(file.name);
  const allowed = published ? ['.pdf'] : ['.pdf','.docx','.png','.jpg','.jpeg'];
  if (!allowed.includes(name.extension) || file.size < 1 || file.size > MAX_BYTES || name.file.length > 255)
    throw new CapabilityError('INVALID', published ? 'Publique um PDF de até 20 MB.' : 'Envie PDF, DOCX, PNG ou JPG de até 20 MB.');
  return name;
}
type PublishedFileOptions = { caseId?: string | null; sourceRef?: string; policy?: ContentPolicy; authorization?: ContentPolicy };
type StoredFileTarget = { caseId: string | null; onStored?: (fileId: string) => Promise<void> };
async function storeFile(context: WorkspaceContext | ClientContext, input: PublishedFileOptions & {
  officeId: string; clientId: string; file: File; kind: 'published' | 'upload' | 'proof';
  installmentId: string | null; taskId?: string | null; itemId?: string | null; idempotencyKey: string;
}, authorize: (tx: Transaction) => Promise<StoredFileTarget>) {
  z.string().uuid().parse(input.idempotencyKey);
  const name = validateFile(input.file, input.kind === 'published');
  const bytes = Buffer.from(await input.file.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new CapabilityError('INVALID', 'O arquivo excede 20 MB.');
  if (name.extension === '.pdf' && bytes.subarray(0,5).toString() !== '%PDF-') throw new CapabilityError('INVALID', 'O arquivo não é um PDF válido.');
  const hash = createHash('sha256').update(bytes).digest('hex');
  const id = randomUUID(), key = storageKey(input.officeId, id, name.extension), storage = await objectStorage();
  await storage.put(key, bytes);
  let retained = false;
  try {
    const result = await aclReadTransaction(async tx => {
      context.signal?.throwIfAborted();
      if (!await tx.prepare('SELECT id FROM crm_client WHERE office_id=? AND id=? FOR KEY SHARE').get(input.officeId, input.clientId)) throw missing();
      const target = await authorize(tx);
      if (input.authorization) await assertPolicyAccess(context.userId, input.authorization, tx);
      if (input.sourceRef && !input.policy) throw missing();
      const policy = { ...input.policy ?? personPolicy('', ''), digest: hash };
      await assertExternalDelivery(context.userId, policy, tx);
      if ('officeId' in context && context.invocation) await assertSourcesAdmitted(policy, tx);
      await tx.prepare(`INSERT INTO client_portal_file(id,office_id,client_id,kind,installment_id,task_id,item_id,case_id,name,mime_type,byte_size,storage_key,sha256,created_by,idempotency_key,source_ref,content_policy,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,clock_timestamp()) ON CONFLICT(office_id,client_id,created_by,idempotency_key) DO NOTHING`)
        .run(id, input.officeId, input.clientId, input.kind, input.installmentId, input.taskId ?? null, input.itemId ?? null, target.caseId,
          name.file, name.mimeType, bytes.length, key, hash, context.userId, input.idempotencyKey, input.sourceRef ?? null, JSON.stringify(policy));
      const row = await tx.prepare(`SELECT id,name,kind,installment_id,task_id,item_id,case_id,sha256,source_ref
        FROM client_portal_file WHERE office_id=? AND client_id=? AND created_by=? AND idempotency_key=?`)
        .get<{ id: string; name: string; kind: string; installment_id: string | null; task_id: string | null; item_id: string | null;
          case_id: string | null; sha256: string; source_ref: string | null }>(input.officeId, input.clientId, context.userId, input.idempotencyKey);
      if (!row || (row.sha256 !== hash && !input.sourceRef) || row.name !== name.file || row.kind !== input.kind
        || row.installment_id !== input.installmentId || row.task_id !== (input.taskId ?? null) || row.item_id !== (input.itemId ?? null)
        || row.case_id !== target.caseId || row.source_ref !== (input.sourceRef ?? null)) throw conflict();
      if (row.id === id) await target.onStored?.(id);
      await authorize(tx);
      if (input.authorization) await assertPolicyAccess(context.userId, input.authorization, tx);
      await assertExternalDelivery(context.userId, policy, tx);
      if ('officeId' in context && context.invocation) await assertSourcesAdmitted(policy, tx);
      context.signal?.throwIfAborted();
      return row;
    });
    retained = result.id === id;
    return { id: result.id };
  } finally { if (!retained) await storage.delete(key).catch(() => undefined); }
}
export async function publishPortalFile(context: WorkspaceContext, clientId: string, file: File, idempotencyKey: string, options: PublishedFileOptions = {}) {
  context = await staff(context, clientId, true);
  const caseId = contract.optionalPortalCaseId.parse(options.caseId) ?? null;
  return storeFile(context, { ...options, officeId: context.officeId, clientId, file, kind: 'published', installmentId: null, idempotencyKey }, async tx => {
    await staff(context, clientId, true, tx);
    if (caseId) await requirePortalCase(context, clientId, caseId, tx);
    return { caseId };
  });
}
export async function publishPortalArtifact(context: WorkspaceContext, raw: unknown) {
  const input = contract.publishArtifactInput.parse(raw); context = await staff(context, input.clientId, true);
  const artifact = await ownedArtifact(database, context, input.artifactId);
  if (!artifact || artifact.version !== input.version) throw conflict();
  const source = await artifactPolicy(context, artifact.id);
  const template = await pinnedArtifactTemplate(context, artifact, true);
  const policy = combinePolicy('', '', [source, ...(template ? [template.policy] : [])], source.origin);
  await assertExternalDelivery(context.userId, policy);
  if (context.invocation) await assertSourcesAdmitted(policy);
  const sourceRef = `artifact:${input.artifactId}:v${input.version}:template:${template ? JSON.stringify(template.identity) : 'none'}`;
  const caseId = input.caseId ?? null;
  const replay = await database.prepare('SELECT id,source_ref,case_id FROM client_portal_file WHERE office_id=? AND client_id=? AND created_by=? AND idempotency_key=?')
    .get<{ id: string; source_ref: string | null; case_id: string | null }>(context.officeId, input.clientId, context.userId, input.idempotencyKey);
  if (replay) {
    if (replay.source_ref !== sourceRef || replay.case_id !== caseId) throw conflict();
    await readPortalFile(context.officeId, input.clientId, replay.id);
    await staff(context, input.clientId, true);
    if (caseId) await requirePortalCase(context, input.clientId, caseId);
    return { id: replay.id };
  }
  if (caseId) await requirePortalCase(context, input.clientId, caseId);
  const bytes = await exportPdf(await exportDocument(artifact.content, template?.bytes));
  return publishPortalFile(context, input.clientId, new File([new Uint8Array(bytes)], `${artifact.title.slice(0,220)}.pdf`, { type: 'application/pdf' }),
    input.idempotencyKey, { sourceRef, policy, authorization: template?.authorization, caseId });

}
export async function uploadClientFile(context: ClientContext, accessId: string, file: File, idempotencyKey: string, installmentId: string | null,
  taskId: string | null = null, itemId: string | null = null, facts?: AuditRequest) {
  const access = await clientAccess(context, accessId);
  if (installmentId && taskId) throw new CapabilityError('INVALID', 'Escolha uma cobrança ou uma pendência, não as duas.');
  if (itemId && !taskId) throw new CapabilityError('INVALID', 'Escolha a pendência do item.');
  if (installmentId) await chargeForClient(access, installmentId, true);
  const kind = installmentId ? 'proof' : 'upload';
  return storeFile(context, { officeId: access.office_id, clientId: access.client_id, file, kind, installmentId, taskId, itemId, idempotencyKey }, async tx => {
    const currentAccess = await clientAccess(context, accessId, tx, true);
    const key: TaskKey | null = taskId ? [access.office_id, access.client_id, taskId] : null;
    const task = key ? await lockTask(tx, key) : null;
    if (key && (!task || task.state === 'cancelled')) throw missing();
    if (task?.has_items && !itemId) throw new CapabilityError('INVALID', 'Escolha um item da pendência.');
    const item = key && itemId ? await taskItem(tx, key, itemId) : null;
    if (itemId && !item) throw missingTaskItem();
    if (installmentId) {
      const charge = await tx.prepare(`SELECT a.cancelled_at FROM client_portal_charge p JOIN honorario_installment i ON i.office_id=p.office_id AND i.id=p.installment_id
        JOIN honorario_agreement a ON a.office_id=i.office_id AND a.id=i.agreement_id WHERE p.office_id=? AND p.client_id=? AND p.installment_id=? FOR SHARE OF a,p`)
        .get<{ cancelled_at: string | null }>(access.office_id, access.client_id, installmentId);
      if (!charge) throw missing();
      if (charge.cancelled_at) throw cancelled();
    }
    return {
      caseId: task?.case_id ?? null,
      onStored: async fileId => {
        if (key && task) {
          if ((task.state === 'done' && !item) || task.accepted || item?.accepted) throw missing();
          if (item && itemId) {
            if (task.state === 'open' && !await missingItemFile(tx, key)) {
              await finishTask(tx, key, { ...context, title: task.title, caseId: task.case_id, clientName: currentAccess.client_name, facts });
            } else {
              await tx.prepare('UPDATE portal_task SET version=version+1,updated_at=clock_timestamp() WHERE office_id=? AND client_id=? AND id=?').run(...key);
            }
          }
        }
        await notifyOffice(tx, { officeId: access.office_id, clientId: access.client_id, clientName: currentAccess.client_name,
          event: 'portal.file.uploaded', fileKind: kind, dedupeKey: `portal:file:${fileId}` });
      },
    };
  });
}
async function assertPortalPolicy(row: { content_policy: unknown; sha256: string; source_ref: string | null; created_by: string }) {
  const missingRenderPolicy = Boolean(row.source_ref) && !row.content_policy;
  if (missingRenderPolicy) throw missing();
  if (row.content_policy) return assertExternalDelivery(row.created_by, parsePolicy(row.content_policy, row.sha256));
}
export async function visiblePortalFiles(rows: Record<string, unknown>[]) {
  const visible = [];
  for (const row of rows) {
    try {
      await assertPortalPolicy(row as Parameters<typeof assertPortalPolicy>[0]);
      visible.push(row);
    } catch (error) { if (!(error instanceof CapabilityError)) throw error; }
  }
  return visible;
}
export async function readPortalFile(officeId: string, clientId: string, fileId: string) {
  const row = await database.prepare('SELECT name,mime_type,storage_key,sha256,created_by,source_ref,content_policy FROM client_portal_file WHERE id=? AND office_id=? AND client_id=? AND revoked_at IS NULL')
    .get<{ name: string; mime_type: string; storage_key: string; sha256: string; created_by: string; source_ref: string | null; content_policy: unknown }>(fileId, officeId, clientId);
  if (!row) throw missing();
  await assertPortalPolicy(row);
  const bytes = await (await objectStorage()).get(row.storage_key);
  if (createHash('sha256').update(bytes).digest('hex') !== row.sha256) throw new CapabilityError('NOT_READY', 'Não foi possível conferir a integridade do arquivo. Avise o escritório.');
  await assertPortalPolicy(row);
  return { bytes, name: row.name, mimeType: row.mime_type };
}
export async function downloadClientFile(context: ClientContext, accessId: string, fileId: string) {
  const access = await clientAccess(context, accessId);
  const file = await readPortalFile(access.office_id, access.client_id, fileId);
  await aclReadTransaction(async tx => {
    await clientAccess(context, accessId, tx, true);
    if (!await tx.prepare('SELECT 1 FROM client_portal_file WHERE id=? AND office_id=? AND client_id=? AND revoked_at IS NULL').get(fileId, access.office_id, access.client_id)) throw missing();
    // The first time the client gets the bytes of a document waiting for a signature is part of its record.
    await tx.prepare("UPDATE portal_signature_request SET first_viewed_at=clock_timestamp() WHERE office_id=? AND client_id=? AND file_id=? AND state='pending' AND first_viewed_at IS NULL")
      .run(access.office_id, access.client_id, fileId);
  });
  return file;
}
export async function downloadManagedFile(context: WorkspaceContext, clientId: string, fileId: string) {
  context = await staff(context, clientId);
  const file = await readPortalFile(context.officeId, clientId, fileId); await staff(context, clientId);
  return file;
}
export async function removePortalFile(context: WorkspaceContext, clientId: string, fileId: string) {
  context = await staff(context, clientId, true);
  await aclTransaction(async tx => {
    await staff(context, clientId, true, tx);
    // A signed document is the record of the signature: it stays. A pending request goes with the file.
    if (await tx.prepare("SELECT 1 FROM portal_signature_request WHERE office_id=? AND client_id=? AND file_id=? AND state='signed'").get(context.officeId, clientId, fileId))
      throw new CapabilityError('CONFLICT', 'Este documento já foi assinado e não pode ser retirado do portal.');
    await tx.prepare("UPDATE portal_signature_request SET state='cancelled',cancelled_at=CURRENT_TIMESTAMP,cancelled_by=? WHERE office_id=? AND client_id=? AND file_id=? AND state='pending'")
      .run(context.userId, context.officeId, clientId, fileId);
    await tx.prepare('UPDATE client_portal_file SET revoked_at=CURRENT_TIMESTAMP WHERE id=? AND office_id=? AND client_id=?').run(fileId, context.officeId, clientId);
  });
  return { removed: true };
}
export async function downloadClientCharge(context: ClientContext, accessId: string, installmentId: string, format: 'pdf' | 'boleto', version: string | null) {
  const access = await clientAccess(context, accessId);
  const charge = await chargeForClient(access, installmentId, true);
  if (format === 'boleto') {
    if (!charge.boleto) throw missing();
    const publisher = await database.prepare('SELECT published_by AS created_by FROM client_portal_charge WHERE office_id=? AND installment_id=?').get<{ created_by: string }>(access.office_id, installmentId);
    if (!publisher) throw missing();
    await assertExternalDelivery(publisher.created_by, await vaultPolicy(charge.boleto.id));
    const file = await readVaultDocumentFile(access.office_id, charge.boleto.id, publisher.created_by);
    await assertExternalDelivery(publisher.created_by, await vaultPolicy(charge.boleto.id));
    const current = await chargeForClient(access, installmentId, true);
    await clientAccess(context, accessId);
    if (current.boleto?.id !== charge.boleto.id) throw conflict();
    return { bytes: file.buffer, name: file.name, mimeType: file.mimeType };
  }
  if (!charge.pdfUrl || version !== String(charge.version)) throw conflict();
  const bytes = await exportPdf(await exportDocument(`# ${chargeDocumentTitle(charge)}\n\n${charge.message.split('\n').join('\n\n')}`));
  const current = await chargeForClient(access, installmentId, true);
  await clientAccess(context, accessId);
  if (!current.pdfUrl || current.version !== charge.version || current.installment.pendingCents !== charge.installment.pendingCents) throw conflict();
  return { bytes, name: 'cobranca.pdf', mimeType: 'application/pdf' };
}
/** A PDF of the Cofre goes to the client as a copy: the original stays, with the policy of the version that was read. */
export async function publishPortalVaultDocument(context: WorkspaceContext, raw: unknown) {
  const input = contract.publishVaultInput.parse(raw); context = await staff(context, input.clientId, true);
  if (input.caseId) await requirePortalCase(context, input.clientId, input.caseId);
  const before = await vaultPolicy(input.documentId);
  await assertExternalDelivery(context.userId, before);
  if (context.invocation) await assertSourcesAdmitted(before);
  const document = await readVaultDocumentFile(context.officeId, input.documentId, context.userId);
  if (document.mimeType !== 'application/pdf') throw new CapabilityError('INVALID', 'Publique no portal um PDF do Cofre.');
  const policy = await vaultPolicy(input.documentId);
  if (policy.digest !== before.digest) throw conflict();
  const name = /\.pdf$/i.test(document.name) ? document.name : `${document.name.slice(0, 250)}.pdf`;
  return publishPortalFile(context, input.clientId, new File([new Uint8Array(document.buffer)], name, { type: 'application/pdf' }),
    input.idempotencyKey, { sourceRef: `vault:${input.documentId}:${policy.digest}`, policy, caseId: input.caseId });
}
