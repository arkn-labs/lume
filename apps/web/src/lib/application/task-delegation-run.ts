import 'server-only';
import { database } from '@/lib/database';
import type { Owner } from '@/lib/ai-store';
import type { TurnLease } from '@/lib/chat-lease';
import type { PermissionMode } from '@k5/contracts/permission-mode';

const identity = 'd.conversation_id=? AND d.office_id=? AND d.user_id=?';
const holdsLease = `c.id=d.conversation_id AND c.office_id=d.office_id AND c.user_id=d.user_id
  AND c.run_token=? AND c.busy_until>EXTRACT(EPOCH FROM clock_timestamp())*1000`;

export async function delegationPermission(owner: Owner, id: string, requested?: PermissionMode) {
  const row = await database.prepare(`SELECT d.permission_mode FROM agenda_delegation d WHERE ${identity}`)
    .get<{ permission_mode: PermissionMode }>(id, owner.officeId, owner.userId);
  return row?.permission_mode === 'manual' ? 'manual' : requested;
}

export async function claimDelegation(owner: Owner, id: string, lease: TurnLease, caseId?: string) {
  return database.prepare(`UPDATE agenda_delegation d SET initial_turn='started'
    FROM ai_conversation c, agenda_activity a WHERE ${identity} AND ${holdsLease}
      AND a.id=d.activity_id AND a.case_id IS NOT DISTINCT FROM ? AND a.kind='task'
      AND a.status IN ('pending','in_progress') AND d.initial_turn='ready'
    RETURNING d.activity_id, d.permission_mode, a.version`)
    .get<{ activity_id: string; permission_mode: PermissionMode; version: number }>(id, owner.officeId, owner.userId, lease.token, caseId ?? null);
}

export async function delegationTaskAtLease(owner: Owner, id: string, lease: TurnLease) {
  return database.prepare(`SELECT a.status,a.version FROM agenda_delegation d
    JOIN agenda_activity a ON a.id=d.activity_id CROSS JOIN ai_conversation c WHERE ${identity} AND ${holdsLease}`)
    .get<{ status: string; version: number }>(id, owner.officeId, owner.userId, lease.token);
}

/** Only known transient provider failures; a refused request, source, or operation is not a retry. */
export function recoverableDelegationError(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== 'object' || depth === 4) return false;
  const { statusCode, name, code, cause, lastError } = error as Record<string, unknown>;
  if (typeof statusCode === 'number') return [408, 429, 500, 502, 503, 504, 529].includes(statusCode);
  return name === 'TimeoutError' || ['ECONNRESET', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT'].includes(String(code))
    || recoverableDelegationError(lastError, depth + 1) || recoverableDelegationError(cause, depth + 1);
}
