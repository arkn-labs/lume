import { randomUUID } from 'node:crypto';
import type { Database } from '@/lib/db/types';
import { captureOperationalError } from '@/lib/observability/report';
import { auditCatalog, auditDetails, type AuditAction, type AuditActorKind, type AuditOutcome } from './catalog';
import { clean, currentAuditRequest, type AuditRequest } from './request';

/*
 * Writing the office audit trail (docs/plano-auditoria-escritorio.md, frente 1). The office and
 * the person always come from the caller's session context, never from a request body. Category,
 * sensitivity and retention come from the catalog, so a call site cannot mislabel an event.
 */

export type AuditResource = { kind: string; id?: string | null; label?: string | null; caseId?: string | null };
export type AuditEvent = {
  officeId: string;
  action: AuditAction;
  actorKind: AuditActorKind;
  actorUserId?: string | null;
  resource?: AuditResource | null;
  outcome?: AuditOutcome;
  sessionId?: string | null;
  details?: unknown;
  /** The request's facts; omitted, the current request's headers are read. */
  request?: AuditRequest;
  /** "Abriu" is recorded once per document and session, so browsing does not flood the trail. */
  oncePerSession?: boolean;
};

type Writer = Pick<Database, 'prepare'>;

/** Writes in the caller's transaction: if the action fails, its event goes with it, and the other way round. */
export async function recordAudit(db: Writer, event: AuditEvent): Promise<string | null> {
  const entry = auditCatalog[event.action];
  const request = event.request ?? await currentAuditRequest();
  const id = randomUUID();
  const values = [
    id, clean(event.officeId, 64), event.actorKind, clean(event.actorUserId, 64), event.action, entry.category, entry.sensitivity, entry.retention,
    clean(event.resource?.kind, 40), clean(event.resource?.id, 64), clean(event.resource?.label, 200), clean(event.resource?.caseId, 64),
    event.outcome ?? 'ok', request.ipAddress, request.region, request.userAgent, request.deviceId, clean(event.sessionId, 64), request.requestId,
    JSON.stringify(auditDetails(event.action, event.details)),
  ];
  const columns = `id,office_id,actor_kind,actor_user_id,action,category,sensitivity,retention,resource_kind,resource_id,resource_label,case_id,
    outcome,ip_address,region,user_agent,device_id,session_id,request_id,details`;
  if (event.oncePerSession && event.sessionId && event.resource?.id) {
    const result = await db.prepare(`INSERT INTO office_audit_event(${columns})
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb WHERE NOT EXISTS (SELECT 1 FROM office_audit_event
        WHERE office_id=? AND resource_kind=? AND resource_id=? AND action=? AND session_id=?)`)
      .run(...values, values[1], values[8], values[9], event.action, values[17]);
    return result.changes ? id : null;
  }
  await db.prepare(`INSERT INTO office_audit_event(${columns}) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb)`).run(...values);
  return id;
}

/**
 * Writes on its own, after the action: a failure is reported and the action stands. For reads and
 * other events the law does not make a condition of the action itself.
 */
export async function recordAuditLater(db: Writer, event: AuditEvent): Promise<string | null> {
  try {
    const id = await recordAudit(db, event);
    if (id) {
      const { evaluateAlerts } = await import('./alerts');
      await evaluateAlerts(db, event).catch(error => captureOperationalError(error, 'office-audit.alerts', { action: event.action }));
    }
    return id;
  } catch (error) {
    captureOperationalError(error, 'office-audit.record', { action: event.action });
    return null;
  }
}
