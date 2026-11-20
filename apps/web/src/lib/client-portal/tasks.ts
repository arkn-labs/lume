import 'server-only';
import { randomUUID } from 'node:crypto';
import { aclTransaction } from '@/lib/acl-transaction';
import { database, type Transaction } from '@/lib/database';
import { CapabilityError } from '@/lib/capabilities/errors';
import type { WorkspaceContext } from '@/lib/application/context';
import { recordAudit } from '@/lib/office-audit/record';
import type { AuditRequest } from '@/lib/office-audit/request';
import { notifyOffice } from './office-events';
import { requireClientPortalAccess, requirePortalStaff, type ClientContext } from './service';
import * as work from './work-contracts';

/*
 * Tasks the lawyer asks of the client ("pendências"): "enviar RG", "assinar procuração", with an
 * optional date. The client marks one as done and may attach files, which are portal files tied to
 * the task. The lawyer sees the state, and can reopen or cancel. A task never leaves its client:
 * every statement is keyed by the office and the client of the session, never by an id alone.
 */
const missing = () => new CapabilityError('NOT_FOUND', 'Pendência não encontrada.');
const stale = () => new CapabilityError('CONFLICT', 'A pendência mudou. Atualize a página antes de continuar.');
const fields = `t.id,t.title,t.description,t.due_on AS "dueOn",t.wants_file AS "wantsFile",t.state,t.version,t.created_at AS "createdAt",t.done_at AS "doneAt",
  (t.state='open' AND t.due_on IS NOT NULL AND t.due_on < (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date) AS overdue`;

async function listTasks(db: Pick<Transaction, 'prepare'>, officeId: string, clientId: string, filesBase: string, includeCancelled: boolean) {
  const rows = await db.prepare(`SELECT ${fields} FROM portal_task t WHERE t.office_id=? AND t.client_id=? ${includeCancelled ? '' : "AND t.state<>'cancelled'"}
    ORDER BY (t.state='open') DESC,t.due_on ASC NULLS LAST,t.created_at DESC,t.id DESC LIMIT 100`).all<Record<string, unknown> & { id: string }>(officeId, clientId);
  const attachments = await db.prepare(`SELECT id,task_id,name FROM client_portal_file WHERE office_id=? AND client_id=? AND task_id IS NOT NULL AND revoked_at IS NULL ORDER BY created_at,id`)
    .all<{ id: string; task_id: string; name: string }>(officeId, clientId);
  return work.portalTaskDto.array().parse(rows.map(row => ({ ...row,
    files: attachments.filter(file => file.task_id === row.id).map(file => ({ id: file.id, name: file.name, url: `${filesBase}/${encodeURIComponent(file.id)}` })) })));
}

export const officeTasks = (context: WorkspaceContext, clientId: string, db: Pick<Transaction, 'prepare'> = database) =>
  listTasks(db, context.officeId, clientId, `/api/client-portal/manage/${encodeURIComponent(clientId)}/files`, true);

export async function clientTasks(context: ClientContext, accessId: string) {
  const access = await requireClientPortalAccess(context, accessId);
  const tasks = await listTasks(database, access.office_id, access.client_id, `/api/client-portal/${accessId}/files`, false);
  await requireClientPortalAccess(context, accessId);
  return tasks;
}

export async function createTask(context: WorkspaceContext, raw: unknown) {
  const input = work.createTaskInput.parse(raw);
  context = await requirePortalStaff(context, input.clientId, true);
  return aclTransaction(async tx => {
    await requirePortalStaff(context, input.clientId, true, tx);
    if (!await tx.prepare('SELECT 1 FROM client_portal_access WHERE office_id=? AND client_id=? AND revoked_at IS NULL').get(context.officeId, input.clientId))
      throw new CapabilityError('CONFLICT', 'Libere o acesso do cliente ao portal antes de criar uma pendência.');
    const id = randomUUID();
    const inserted = await tx.prepare(`INSERT INTO portal_task(id,office_id,client_id,title,description,due_on,wants_file,created_by,idempotency_key)
      VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(office_id,created_by,idempotency_key) DO NOTHING`)
      .run(id, context.officeId, input.clientId, input.title, input.description || null, input.dueOn ?? null, input.wantsFile, context.userId, input.idempotencyKey);
    const row = await tx.prepare('SELECT id,client_id,title FROM portal_task WHERE office_id=? AND created_by=? AND idempotency_key=?').get<{ id: string; client_id: string; title: string }>(context.officeId, context.userId, input.idempotencyKey);
    if (!row || row.client_id !== input.clientId || row.title !== input.title) throw new CapabilityError('CONFLICT', 'Esta chave de envio já foi usada para outra pendência.');
    if (inserted.changes) await recordAudit(tx, { officeId: context.officeId, action: 'portal.task_created', actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
      resource: { kind: 'client', id: input.clientId, label: input.title } });
    return { id: row.id };
  });
}

/** The lawyer drops a task the client no longer needs to do. */
export async function cancelTask(context: WorkspaceContext, raw: unknown) {
  const input = work.taskActionInput.parse(raw);
  context = await requirePortalStaff(context, input.clientId, true);
  await aclTransaction(async tx => {
    await requirePortalStaff(context, input.clientId, true, tx);
    const result = await tx.prepare(`UPDATE portal_task SET state='cancelled',cancelled_at=clock_timestamp(),done_at=NULL,done_by=NULL,version=version+1,updated_at=clock_timestamp()
      WHERE office_id=? AND client_id=? AND id=? AND version=? AND state IN ('open','done')`).run(context.officeId, input.clientId, input.taskId, input.version);
    if (!result.changes) throw stale();
  });
  return { state: 'cancelled' as const };
}
/** The lawyer asks again: a done or cancelled task goes back to open. */
export async function reopenTask(context: WorkspaceContext, raw: unknown) {
  const input = work.taskActionInput.parse(raw);
  context = await requirePortalStaff(context, input.clientId, true);
  await aclTransaction(async tx => {
    await requirePortalStaff(context, input.clientId, true, tx);
    const result = await tx.prepare(`UPDATE portal_task SET state='open',done_at=NULL,done_by=NULL,cancelled_at=NULL,version=version+1,updated_at=clock_timestamp()
      WHERE office_id=? AND client_id=? AND id=? AND version=? AND state IN ('done','cancelled')`).run(context.officeId, input.clientId, input.taskId, input.version);
    if (!result.changes) throw stale();
  });
  return { state: 'open' as const };
}

/** The client says it is done. A task that asked for a file waits for at least one. */
export async function completeTask(context: ClientContext, accessId: string, raw: unknown, facts?: AuditRequest) {
  const input = work.completeTaskInput.parse(raw);
  const access = await requireClientPortalAccess(context, accessId);
  return aclTransaction(async tx => {
    await requireClientPortalAccess(context, accessId, tx, true);
    const row = await tx.prepare('SELECT title,state,wants_file FROM portal_task WHERE office_id=? AND client_id=? AND id=? FOR UPDATE')
      .get<{ title: string; state: string; wants_file: boolean }>(access.office_id, access.client_id, input.taskId);
    if (!row || row.state === 'cancelled') throw missing();
    if (row.state === 'done') return { state: 'done' as const };
    if (row.wants_file && !await tx.prepare('SELECT 1 FROM client_portal_file WHERE office_id=? AND client_id=? AND task_id=? AND revoked_at IS NULL').get(access.office_id, access.client_id, input.taskId))
      throw new CapabilityError('CONFLICT', 'Anexe o arquivo pedido antes de marcar como feita.');
    await tx.prepare("UPDATE portal_task SET state='done',done_at=clock_timestamp(),done_by=?,version=version+1,updated_at=clock_timestamp() WHERE office_id=? AND client_id=? AND id=?")
      .run(context.userId, access.office_id, access.client_id, input.taskId);
    await recordAudit(tx, { officeId: access.office_id, action: 'portal.task_completed', actorKind: 'client', actorUserId: context.userId, sessionId: context.sessionId,
      resource: { kind: 'client', id: access.client_id, label: row.title }, ...(facts ? { request: facts } : {}) });
    await notifyOffice(tx, { officeId: access.office_id, clientId: access.client_id, clientName: access.client_name, event: 'portal.task.completed', dedupeKey: `portal:task:${input.taskId}:${randomUUID()}` });
    return { state: 'done' as const };
  });
}
