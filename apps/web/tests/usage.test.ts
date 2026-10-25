import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { assertUsage, chargeOcrPage, postUsage, usageAdminOverview, usageMeter, usageStatus, UsageLimitError } from '../src/lib/billing/usage';
import { recordUsage } from '../src/lib/ai-runtime';
import { withTransaction } from '../src/lib/database';
const luna = (officeId: string) => ({ provider: 'openai' as const, modelId: 'gpt-6-luna', apiKey: '', connectionId: `conn-${officeId}` });

async function office() {
  const officeId = randomUUID(), userId = randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório de teste');
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@example.test`, 'Pessoa');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId };
}
async function admin() {
  const { userId } = await office();
  await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(userId);
  return userId;
}
/** Uses up what is left of the current window with one entry. */
async function exhaust(officeId: string) {
  const status = await usageStatus(officeId);
  await withTransaction(tx => postUsage(tx, { officeId, kind: 'usage', amount: -(status.limitMicro - status.usedMicro), reference: `exhaust:${randomUUID()}` }));
}

test('platform administrators are neither blocked nor charged, and their cost is still recorded', async () => {
  const { officeId } = await office();
  const adminId = await admin();
  await exhaust(officeId);
  await assertUsage(officeId, adminId);
  const before = (await usageStatus(officeId)).usedMicro;
  await recordUsage(officeId, adminId, luna(officeId), 'agent.chat', 'completed', { inputTokens: 200_000, outputTokens: 0 });
  const row = await testDb.prepare('SELECT charged_usd_micro::float8 AS charged, cost_usd::float8 AS "costUsd" FROM ai_usage WHERE office_id=?').get<{ charged: number; costUsd: number }>(officeId);
  assert.equal(row!.charged, 0);
  assert.ok(Math.abs(row!.costUsd - 0.02) < 1e-9);
  await chargeOcrPage({ officeId, userId: adminId }, randomUUID(), 'página:1');
  assert.equal((await usageStatus(officeId)).usedMicro, before);
  assert.equal((await usageMeter(officeId, adminId)).exempt, true);
});

test('each OCR page is charged once, and a scanned page is refused at the limit', async () => {
  const { officeId, userId } = await office();
  const documentId = randomUUID();
  await chargeOcrPage({ officeId, userId }, documentId, 'página:1');
  await chargeOcrPage({ officeId, userId }, documentId, 'página:1');
  await chargeOcrPage({ officeId, userId }, documentId, 'página:2');
  assert.equal((await usageStatus(officeId)).usedMicro, 2 * 1_100);
  await exhaust(officeId);
  // A page already paid for is read again for free; a new one is refused.
  await chargeOcrPage({ officeId, userId }, documentId, 'página:2');
  await assert.rejects(chargeOcrPage({ officeId, userId }, documentId, 'página:3'), UsageLimitError);
});

test('the administrator\'s statement names the task behind each charge', async () => {
  const { officeId, userId } = await office();
  await recordUsage(officeId, userId, luna(officeId), 'summary.email_digest', 'completed', { inputTokens: 200_000, outputTokens: 0 });
  const overview = await usageAdminOverview(officeId);
  assert.equal(overview.entries[0].description, 'Panorama de e-mails');
  assert.equal(overview.usedMicro, 20_000);
});
