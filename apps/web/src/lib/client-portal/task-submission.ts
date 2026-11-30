import 'server-only';
import { CapabilityError } from '@/lib/capabilities/errors';
import type { Transaction } from '@/lib/database';
import { recordAudit } from '@/lib/office-audit/record';
import type { AuditRequest } from '@/lib/office-audit/request';
import { notifyOffice } from './office-events';

export type TaskKey = [officeId: string, clientId: string, taskId: string];
export const missingTask = () => new CapabilityError('NOT_FOUND', 'Pendência não encontrada.');
export const missingTaskItem = () => new CapabilityError('NOT_FOUND', 'Item da pendência não encontrado.');

export function lockTask(tx: Transaction, key: TaskKey) {
  return tx.prepare(`SELECT t.title,t.state,t.version,t.wants_file,t.case_id,t.accepted,
    EXISTS(SELECT 1 FROM portal_task_item i WHERE (i.office_id,i.client_id,i.task_id)=(t.office_id,t.client_id,t.id)) AS has_items
    FROM portal_task t WHERE office_id=? AND client_id=? AND id=? FOR UPDATE OF t`)
    .get<{ title: string; state: 'open' | 'done' | 'cancelled'; version: number; wants_file: boolean;
      case_id: string | null; accepted: boolean; has_items: boolean }>(...key);
}

export function taskItem(tx: Transaction, key: TaskKey, itemId: string) {
  return tx.prepare('SELECT title,accepted FROM portal_task_item WHERE office_id=? AND client_id=? AND task_id=? AND id=?')
    .get<{ title: string; accepted: boolean }>(...key, itemId);
}

export async function hasCurrentTaskFile(tx: Transaction, key: TaskKey) {
  return Boolean(await tx.prepare(`SELECT 1 FROM portal_task t JOIN client_portal_file f
    ON (f.office_id,f.client_id,f.task_id)=(t.office_id,t.client_id,t.id)
    WHERE t.office_id=? AND t.client_id=? AND t.id=? AND f.revoked_at IS NULL
      AND (t.returned_at IS NULL OR f.created_at > t.returned_at) LIMIT 1`).get(...key));
}

export async function missingItemFile(tx: Transaction, key: TaskKey, itemId: string | null = null) {
  return Boolean(await tx.prepare(`SELECT 1 FROM portal_task_item i
    WHERE i.office_id=? AND i.client_id=? AND i.task_id=? AND (?::text IS NULL OR i.id=?)
      AND NOT EXISTS (SELECT 1 FROM client_portal_file f
        WHERE (f.office_id,f.client_id,f.task_id,f.item_id)=(i.office_id,i.client_id,i.task_id,i.id)
          AND f.revoked_at IS NULL AND (i.returned_at IS NULL OR f.created_at > i.returned_at))
    LIMIT 1`).get(...key, itemId, itemId));
}

export async function finishTask(tx: Transaction, key: TaskKey, input: {
  title: string; caseId: string | null; clientName: string; userId: string; sessionId: string; facts?: AuditRequest;
}) {
  const [officeId, clientId, taskId] = key;
  const row = await tx.prepare(`UPDATE portal_task SET state='done',done_at=clock_timestamp(),done_by=?,return_reason=NULL,
    version=version+1,updated_at=clock_timestamp() WHERE office_id=? AND client_id=? AND id=? RETURNING version`)
    .get<{ version: number }>(input.userId, ...key);
  if (!row) throw missingTask();
  await tx.prepare('UPDATE portal_task_item SET return_reason=NULL WHERE office_id=? AND client_id=? AND task_id=? AND return_reason IS NOT NULL').run(...key);
  await recordAudit(tx, { officeId, action: 'portal.task_completed', actorKind: 'client', actorUserId: input.userId, sessionId: input.sessionId,
    resource: { kind: 'client', id: clientId, label: input.title, caseId: input.caseId }, request: input.facts });
  await notifyOffice(tx, { officeId, clientId, clientName: input.clientName, event: 'portal.task.completed', dedupeKey: `portal:task:${taskId}:${row.version}` });
}
