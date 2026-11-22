import type { Database } from '@/lib/database';

/** Returns whether this portal account currently has a credential password configured. */
export async function portalHasPassword(db: Pick<Database, 'prepare'>, userId: string): Promise<boolean> {
  const row = await db.prepare(
    `SELECT 1 FROM account WHERE "userId"=? AND "providerId"='credential' AND password IS NOT NULL LIMIT 1`,
  ).get(userId);
  return Boolean(row);
}
