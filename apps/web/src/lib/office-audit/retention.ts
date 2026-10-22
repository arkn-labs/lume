import type { Database } from '@/lib/db/types';

/**
 * Applies the trail's retention (frente 7) in batches: access records lose their IP and browser
 * after 6 months and leave at 12, content records at 12 months, governance records at 5 years.
 * Runs with the hourly retention of the notification schedule; a pass is bounded by `maxBatches`.
 */
export async function cleanAuditRetention(db: Pick<Database, 'prepare'>, batch = 5000, maxBatches = 10) {
  let total = 0;
  for (let index = 0; index < maxBatches; index++) {
    const changed = (await db.prepare('SELECT office_audit_retention(?) AS changed').get<{ changed: number }>(batch))?.changed ?? 0;
    total += changed;
    if (changed < batch) break;
  }
  return total;
}
