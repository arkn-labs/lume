import 'server-only';
import { database, type Database } from '@/lib/database';
import { browserFamily, maskIp } from './request';

/*
 * The person's open sessions (frente 2), for Perfil > Sessões e dispositivos. Session rows are
 * Better Auth's; ending one deletes it, which revokes it at once because the cookie cache is off.
 */

export type OpenSession = { id: string; device: string; ip: string | null; createdAt: string; lastUsedAt: string; current: boolean };

export async function listOpenSessions(userId: string, currentId: string | undefined, db: Database = database): Promise<OpenSession[]> {
  const rows = await db.prepare(`SELECT id, "userAgent" AS user_agent, "ipAddress" AS ip, "createdAt" AS created_at, "updatedAt" AS updated_at
    FROM session WHERE "userId"=? AND realm='office' AND "expiresAt">clock_timestamp() ORDER BY "updatedAt" DESC LIMIT 50`)
    .all<{ id: string; user_agent: string | null; ip: string | null; created_at: string | Date; updated_at: string | Date }>(userId);
  return rows.map(row => ({ id: row.id, device: browserFamily(row.user_agent), ip: maskIp(row.ip),
    createdAt: new Date(row.created_at).toISOString(), lastUsedAt: new Date(row.updated_at).toISOString(), current: row.id === currentId }));
}

/** Ends one of the person's own sessions; the user id in the WHERE keeps it to their own. */
export async function endSession(userId: string, sessionId: string, db: Database = database) {
  const row = await db.prepare('DELETE FROM session WHERE id=? AND "userId"=? RETURNING "userAgent" AS user_agent')
    .get<{ user_agent: string | null }>(sessionId, userId);
  return row ? { device: browserFamily(row.user_agent) } : null;
}
