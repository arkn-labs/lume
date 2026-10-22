import { randomBytes } from 'node:crypto';
import type { Database } from '@/lib/db/types';
import type { AuditAction, AuditOutcome } from './catalog';
import { recordAuditLater } from './record';
import { auditRequestFrom, DEVICE_COOKIE, type AuditRequest } from './request';

/*
 * Account events from Better Auth's hooks (frente 2). They belong to the person's own office;
 * a portal client has no office and therefore no trail of their own. The address is read with the
 * same trusted headers Better Auth uses for its rate limit.
 */

/** A year: long-lived, and under the 400-day ceiling the cookie serializer enforces. */
export const DEVICE_COOKIE_MAX_AGE = 365 * 24 * 60 * 60;
export const newDeviceCookie = () => randomBytes(24).toString('base64url');

const accountActions = ['auth.sign_in', 'auth.account_created'];

export function authAudit(db: Database, ipHeaders: string[]) {
  const officeOf = async (userId: string) =>
    (await db.prepare('SELECT office_id FROM office_member WHERE user_id=?').get<{ office_id: string }>(userId))?.office_id ?? null;

  return {
    request(headers: Headers | null | undefined, deviceCookie?: string | null): AuditRequest {
      return auditRequestFrom(headers, ipHeaders, deviceCookie);
    },
    /**
     * A device the trail never saw this person enter from. Someone with no recorded entry yet
     * (an account older than the trail) has nothing to compare with, so nothing is new.
     */
    async isNewDevice(userId: string, deviceId: string | null) {
      if (!deviceId) return false;
      const row = await db.prepare(`SELECT
          EXISTS(SELECT 1 FROM office_audit_event WHERE actor_user_id=? AND action = ANY(?::text[])) AS known_person,
          EXISTS(SELECT 1 FROM office_audit_event WHERE actor_user_id=? AND action = ANY(?::text[]) AND device_id=?) AS known_device`)
        .get<{ known_person: boolean; known_device: boolean }>(userId, accountActions, userId, accountActions, deviceId);
      return Boolean(row?.known_person && !row.known_device);
    },
    async record(userId: string, action: AuditAction, input: { request: AuditRequest; sessionId?: string | null; details?: unknown; outcome?: AuditOutcome; label?: string | null }) {
      const officeId = await officeOf(userId);
      if (!officeId) return null;
      return recordAuditLater(db, { officeId, action, actorKind: 'owner', actorUserId: userId, sessionId: input.sessionId ?? null,
        outcome: input.outcome, details: input.details, request: input.request,
        resource: input.label ? { kind: 'session', label: input.label } : null });
    },
  };
}

export { DEVICE_COOKIE };
