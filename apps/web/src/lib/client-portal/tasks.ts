import 'server-only';
import { randomUUID } from 'node:crypto';
import { aclTransaction } from '@/lib/acl-transaction';
import { database, type Transaction } from '@/lib/database';
import { CapabilityError } from '@/lib/capabilities/errors';
import type { WorkspaceContext } from '@/lib/application/context';
import { recordAudit } from '@/lib/office-audit/record';
import type { AuditRequest } from '@/lib/office-audit/request';
import { requirePortalCase } from './cases';
import { requireClientPortalAccess, requirePortalStaff, type ClientContext } from './service';
import { finishTask, hasCurrentTaskFile, lockTask, missingItemFile, missingTask, missingTaskItem, taskItem, type TaskKey } from './task-submission';
import * as work from './work-contracts';

const stale = () => new CapabilityError('CONFLICT', 'A pendência mudou. Atualize a página antes de continuar.');
const fields = `t.id,t.title,t.description,t.due_on AS "dueOn",t.wants_file AS "wantsFile",t.state,t.version,t.created_at AS "createdAt",t.done_at AS "doneAt",
  t.case_id AS "caseId",t.accepted,t.return_reason AS "returnReason",
  (t.state='open' AND t.due_on IS NOT NULL AND t.due_on < (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date) AS overdue`;

async function listTasks(db: Pick<Transaction, 'prepare'>, officeId: string, clientId: string, filesBase: string, includeCancelled: boolean) {
  const rows = await db.prepare(`SELECT ${fields} FROM portal_task t WHERE t.office_id=? AND t.client_id=? ${includeCancelled ? '' : "AND t.state<>'cancelled'"}
    ORDER BY (t.state='open') DESC,t.due_on ASC NULLS LAST,t.created_at DESC,t.id DESC LIMIT 100`)
    .all<Record<string, unknown> & { id: string; state: string; accepted: boolean; returnReason: string | null }>(officeId, clientId);
  if (!rows.length) return [];
  const ids = rows.map(row => row.id);
  const attachments = await db.prepare(`SELECT f.id,f.task_id,f.name,f.item_id AS "itemId",f.case_id AS "caseId",
      (COALESCE(i.returned_at,t.returned_at) IS NULL OR f.created_at > COALESCE(i.returned_at,t.returned_at)) AS "currentSubmission"
    FROM client_portal_file f JOIN portal_task t ON (t.office_id,t.client_id,t.id)=(f.office_id,f.client_id,f.task_id)
    LEFT JOIN portal_task_item i ON (i.office_id,i.client_id,i.task_id,i.id)=(f.office_id,f.client_id,f.task_id,f.item_id)
    WHERE f.office_id=? AND f.client_id=? AND f.task_id=ANY(?::text[]) AND f.revoked_at IS NULL ORDER BY f.created_at,f.id`)
    .all<{ id: string; task_id: string; name: string; itemId: string | null; caseId: string | null; currentSubmission: boolean }>(officeId, clientId, ids);
  const checklist = await db.prepare(`SELECT id,task_id,title,position,accepted,return_reason AS "returnReason"
    FROM portal_task_item WHERE office_id=? AND client_id=? AND task_id=ANY(?::text[]) ORDER BY position`)
    .all<{ id: string; task_id: string; title: string; position: number; accepted: boolean; returnReason: string | null }>(officeId, clientId, ids);
  const filesByTask = Map.groupBy(attachments, file => file.task_id);
  const itemsByTask = Map.groupBy(checklist, item => item.task_id);
  return work.portalTaskDto.array().parse(rows.map(row => {
    const files = (filesByTask.get(row.id) ?? []).map(file => ({ ...file, url: `${filesBase}/${encodeURIComponent(file.id)}` }));
    const filesByItem = Map.groupBy(files, file => file.itemId);
    const items = (itemsByTask.get(row.id) ?? []).map(item => {
      const files = filesByItem.get(item.id) ?? [];
      const state = item.accepted ? 'accepted' : files.some(file => file.currentSubmission) ? 'submitted'
        : item.returnReason || row.returnReason ? 'returned' : 'pending';
      return { ...item, files, state, returnReason: state === 'returned' ? item.returnReason : null };
    });
    const reviewState = row.accepted ? 'accepted' : row.state === 'done' ? 'submitted'
      : row.state === 'open' && (row.returnReason || items.some(item => item.state === 'returned')) ? 'returned' : 'pending';
    return { ...row, files, items, reviewState };
  }));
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
    const caseId = input.caseId ?? null;
    if (caseId) await requirePortalCase(context, input.clientId, caseId, tx);
    const wantsFile = input.wantsFile || input.items.length > 0;
    const id = randomUUID();
    const inserted = await tx.prepare(`INSERT INTO portal_task(id,office_id,client_id,title,description,due_on,wants_file,created_by,idempotency_key,case_id)
      VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(office_id,created_by,idempotency_key) DO NOTHING`)
      .run(id, context.officeId, input.clientId, input.title, input.description || null, input.dueOn ?? null, wantsFile, context.userId, input.idempotencyKey, caseId);
    if (inserted.changes) {
      for (const [position, item] of input.items.entries()) {
        await tx.prepare('INSERT INTO portal_task_item(id,office_id,client_id,task_id,title,position) VALUES(?,?,?,?,?,?)')
          .run(randomUUID(), context.officeId, input.clientId, id, item.title, position);
      }
      await recordAudit(tx, { officeId: context.officeId, action: 'portal.task_created', actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
        resource: { kind: 'client', id: input.clientId, label: input.title, caseId } });
      return { id };
    }
    const reused = () => new CapabilityError('CONFLICT', 'Esta chave de envio já foi usada para outra pendência.');
    const row = await tx.prepare('SELECT id,client_id,title,case_id FROM portal_task WHERE office_id=? AND created_by=? AND idempotency_key=?')
      .get<{ id: string; client_id: string; title: string; case_id: string | null }>(context.officeId, context.userId, input.idempotencyKey);
    if (!row || row.client_id !== input.clientId || row.title !== input.title || row.case_id !== caseId) throw reused();
    const items = await tx.prepare('SELECT title FROM portal_task_item WHERE office_id=? AND client_id=? AND task_id=? ORDER BY position')
      .all<{ title: string }>(context.officeId, input.clientId, row.id);
    if (items.length !== input.items.length || items.some((item, index) => item.title !== input.items[index]?.title)) throw reused();
    return { id: row.id };
  });
}

/** The lawyer drops a task the client no longer needs to do. */
export async function cancelTask(context: WorkspaceContext, raw: unknown) {
  const input = work.taskActionInput.parse(raw);
  context = await requirePortalStaff(context, input.clientId, true);
  await aclTransaction(async tx => {
    await requirePortalStaff(context, input.clientId, true, tx);
    const result = await tx.prepare(`UPDATE portal_task SET state='cancelled',cancelled_at=clock_timestamp(),done_at=NULL,done_by=NULL,accepted=FALSE,version=version+1,updated_at=clock_timestamp()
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
    const result = await tx.prepare(`UPDATE portal_task SET state='open',done_at=NULL,done_by=NULL,cancelled_at=NULL,accepted=FALSE,return_reason=NULL,version=version+1,updated_at=clock_timestamp()
      WHERE office_id=? AND client_id=? AND id=? AND version=? AND state IN ('done','cancelled')`).run(context.officeId, input.clientId, input.taskId, input.version);
    if (!result.changes) throw stale();
    await tx.prepare('UPDATE portal_task_item SET accepted=FALSE,return_reason=NULL WHERE office_id=? AND client_id=? AND task_id=?')
      .run(context.officeId, input.clientId, input.taskId);
  });
  return { state: 'open' as const };
}

/** The client says it is done. A task that asked for a file waits for at least one. */
export async function completeTask(context: ClientContext, accessId: string, raw: unknown, facts?: AuditRequest) {
  const input = work.completeTaskInput.parse(raw);
  const access = await requireClientPortalAccess(context, accessId);
  return aclTransaction(async tx => {
    await requireClientPortalAccess(context, accessId, tx, true);
    const key: TaskKey = [access.office_id, access.client_id, input.taskId];
    const row = await lockTask(tx, key);
    if (!row || row.state === 'cancelled') throw missingTask();
    if (row.state === 'done') return { state: 'done' as const };
    if (row.has_items && await missingItemFile(tx, key))
      throw new CapabilityError('CONFLICT', 'Anexe um arquivo a cada item da pendência.');
    if (!row.has_items && row.wants_file && !await hasCurrentTaskFile(tx, key))
      throw new CapabilityError('CONFLICT', 'Anexe o arquivo pedido antes de marcar como feita.');
    await finishTask(tx, key, { title: row.title, caseId: row.case_id, clientName: access.client_name, userId: context.userId, sessionId: context.sessionId, facts });
    return { state: 'done' as const };
  });
}

export async function reviewTask(context: WorkspaceContext, raw: unknown) {
  const input = work.reviewTaskInput.parse(raw);
  context = await requirePortalStaff(context, input.clientId, true);
  return aclTransaction(async tx => {
    await requirePortalStaff(context, input.clientId, true, tx);
    const key: TaskKey = [context.officeId, input.clientId, input.taskId];
    const row = await lockTask(tx, key);
    if (!row) throw missingTask();
    const item = input.itemId ? await taskItem(tx, key, input.itemId) : null;
    if (input.itemId && !item) throw missingTaskItem();
    if (row.version !== input.version) throw stale();
    if (row.state !== 'done' || row.accepted || item?.accepted)
      throw new CapabilityError('CONFLICT', 'Só é possível revisar uma pendência enviada e ainda não aceita.');

    const returning = input.decision === 'return';
    let accepted = false;
    if (returning) {
      await tx.prepare(`UPDATE portal_task_item SET accepted=FALSE,returned_at=clock_timestamp(),return_reason=?
        WHERE office_id=? AND client_id=? AND task_id=? AND (?::text IS NULL OR id=?)`)
        .run(input.itemId ? input.reason : null, ...key, input.itemId ?? null, input.itemId ?? null);
      await tx.prepare(`UPDATE portal_task SET state='open',done_at=NULL,done_by=NULL,returned_at=CASE WHEN ?::text IS NULL THEN clock_timestamp() ELSE returned_at END,
        return_reason=?,version=version+1,updated_at=clock_timestamp() WHERE office_id=? AND client_id=? AND id=?`)
        .run(input.itemId ?? null, input.itemId ? null : input.reason, ...key);
    } else {
      const filesMissing = row.has_items ? await missingItemFile(tx, key, input.itemId)
        : row.wants_file && !await hasCurrentTaskFile(tx, key);
      if (filesMissing) throw new CapabilityError('CONFLICT', 'Falta um arquivo para aceitar a pendência.');
      await tx.prepare(`UPDATE portal_task_item SET accepted=TRUE,return_reason=NULL
        WHERE office_id=? AND client_id=? AND task_id=? AND (?::text IS NULL OR id=?)`)
        .run(...key, input.itemId ?? null, input.itemId ?? null);
      accepted = !input.itemId || !await tx.prepare('SELECT 1 FROM portal_task_item WHERE office_id=? AND client_id=? AND task_id=? AND NOT accepted LIMIT 1').get(...key);
      await tx.prepare(`UPDATE portal_task SET accepted=?,version=version+1,updated_at=clock_timestamp() WHERE office_id=? AND client_id=? AND id=?`)
        .run(accepted, ...key);
    }
    await recordAudit(tx, { officeId: context.officeId, action: returning ? 'portal.task_returned' : 'portal.task_accepted',
      actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
      resource: { kind: 'client', id: input.clientId, label: item?.title ?? row.title, caseId: row.case_id },
      details: { taskId: input.taskId, itemId: input.itemId } });
    return { state: returning ? 'open' as const : 'done' as const,
      reviewState: returning ? 'returned' as const : accepted ? 'accepted' as const : 'submitted' as const, version: row.version + 1 };
  });
}
