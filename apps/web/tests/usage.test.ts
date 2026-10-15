import { testDb } from './test-setup';
import { captureBillingOrigin, restoreBillingOrigin } from '../src/lib/billing/origin';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { callUsage, extraUsageMicro, extraUsagePriceCents, formatUsd, microForUsd, usageCostUsd, type ModelPrice, type UsageSettings } from '../src/lib/billing/usage-pricing';
import { assertUsage, chargeOcrPage, grantUsageByAdmin, postUsage, usageAdminOverview, usageMeter, usageStatus, UsageLimitError } from '../src/lib/billing/usage';
import { recordUsage } from '../src/lib/ai-runtime';
import { withTransaction } from '../src/lib/database';

const settings: UsageSettings = { margin: 0.3, taxRate: 0.06, feeRate: 0.03, usdBrl: 5.5, planUsageMicro: 20_000_000, initialUsageMicro: 5_000_000, ocrPageMicro: 1_100 };
const sol: ModelPrice = { inputUsdMtok: 2, cachedInputUsdMtok: 0.1, cacheWriteUsdMtok: 2.5, outputUsdMtok: 10, webSearchUsdCall: 0.01, longContextTokens: 272_000, longInputMultiplier: 2, longOutputMultiplier: 1.5 };
const luna = (officeId: string) => ({ provider: 'openai' as const, modelId: 'gpt-6-luna', apiKey: '', connectionId: `conn-${officeId}` });
const claude = (officeId: string, modelId: string) => ({ provider: 'anthropic' as const, modelId, apiKey: '', connectionId: `conn-${officeId}` });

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
/** A paid month of the plan around now, as a settled checkout records it. */
async function paidMonth(officeId: string, start = "CURRENT_TIMESTAMP - interval '3 days'", end = "CURRENT_TIMESTAMP + interval '27 days'") {
  const id = randomUUID();
  await testDb.prepare(`INSERT INTO billing_checkout(id,office_id,product_id,amount,status,url,kind,paid_at,period_start,period_end)
    VALUES(?,?,'plano',19900,'PAID','https://pagamento.test','ONE_TIME',CURRENT_TIMESTAMP,${start},${end})`).run(id, officeId);
  return id;
}

test('usage is counted in micro-USD, rounded up, and extra usage is priced with margin, taxes and fee', () => {
  assert.equal(microForUsd(0.111), 111_000);
  assert.equal(microForUsd(0.0000001), 1);
  assert.equal(microForUsd(0), 0);
  assert.equal(extraUsageMicro(25, settings), 5_000_000);
  assert.equal(extraUsageMicro(100, settings), 20_000_000);
  // US$ 5 at R$ 5,50 is R$ 27,50; after 30% margin, 6% tax and 3% fee it sells at R$ 45,09 (rounded up).
  assert.equal(extraUsagePriceCents(5_000_000, settings), 4509);
  assert.equal(formatUsd(20_000_000), '$20.00');
  assert.equal(formatUsd(111_000), '$0.111');
});

test('cache reads, cache writes, long context and web searches are priced as the provider bills them', () => {
  // 10.000 input of which 7.000 read from cache and 1.000 written, 2.000 output.
  const usd = usageCostUsd(sol, [{ inputTokens: 10_000, cachedInputTokens: 7_000, cacheWriteTokens: 1_000, outputTokens: 2_000 }]);
  assert.ok(Math.abs(usd - (2_000 * 2 + 7_000 * 0.1 + 1_000 * 2.5 + 2_000 * 10) / 1e6) < 1e-12);
  // The long-context rate applies per call: two calls of 200 thousand stay standard, one of 400 thousand does not.
  const split = usageCostUsd(sol, [{ inputTokens: 200_000 }, { inputTokens: 200_000 }]);
  const long = usageCostUsd(sol, [{ inputTokens: 400_000, outputTokens: 1_000 }]);
  assert.ok(Math.abs(split - 0.8) < 1e-12);
  assert.ok(Math.abs(long - (400_000 * 2 * 2 + 1_000 * 10 * 1.5) / 1e6) < 1e-12);
  assert.ok(Math.abs(usageCostUsd(sol, [], 3) - 0.03) < 1e-12);
});

test('usage reported by Mastra and by the AI SDK reads the same', () => {
  assert.deepEqual(callUsage({ inputTokens: 100, outputTokens: 20, cachedInputTokens: 60, cacheCreationInputTokens: 10, reasoningTokens: 5 }),
    { inputTokens: 100, outputTokens: 20, cachedInputTokens: 60, cacheWriteTokens: 10, reasoningTokens: 5 });
  assert.deepEqual(callUsage({ inputTokens: 100, outputTokens: 20, inputTokenDetails: { cacheReadTokens: 60, cacheWriteTokens: 10 }, outputTokenDetails: { reasoningTokens: 5 } }),
    { inputTokens: 100, outputTokens: 20, cachedInputTokens: 60, cacheWriteTokens: 10, reasoningTokens: 5 });
  assert.deepEqual(callUsage(undefined), { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 });
});

test('the settings allow US$ 20 per paid month and US$ 5 once without a plan', async () => {
  const row = await testDb.prepare('SELECT plan_usage_micro::float8 AS plan, initial_usage_micro::float8 AS initial FROM usage_settings').get<{ plan: number; initial: number }>();
  assert.deepEqual(row, { plan: 20_000_000, initial: 5_000_000 });
});

test('Claude Opus 5.5, Sonnet 5.5 and Haiku 5.5 are charged at their own list prices', async () => {
  const { officeId, userId } = await office();
  const calls = { inputTokens: 100_000, cachedInputTokens: 50_000, outputTokens: 10_000 };
  for (const modelId of ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'])
    await recordUsage(officeId, userId, claude(officeId, modelId), 'agent.chat', 'completed', calls);
  const rows = await testDb.prepare('SELECT model_id AS "modelId", cost_usd::float8 AS "costUsd", charged_usd_micro::float8 AS charged FROM ai_usage WHERE office_id=?')
    .all<{ modelId: string; costUsd: number; charged: number }>(officeId);
  const cost = Object.fromEntries(rows.map(row => [row.modelId, row]));
  // 50 thousand fresh, 50 thousand cached and 10 thousand out, at each model's rates.
  assert.ok(Math.abs(cost['claude-opus-5-5'].costUsd - (50_000 * 4 + 50_000 * 0.2 + 10_000 * 20) / 1e6) < 1e-9);
  assert.ok(Math.abs(cost['claude-sonnet-5-5'].costUsd - (50_000 * 2 + 50_000 * 0.2 + 10_000 * 10) / 1e6) < 1e-9);
  assert.ok(Math.abs(cost['claude-haiku-5-5'].costUsd - (50_000 * 0.1 + 50_000 * 0.01 + 10_000 * 0.5) / 1e6) < 1e-9);
  assert.equal(cost['claude-opus-5-5'].charged, microForUsd(cost['claude-opus-5-5'].costUsd));
});

test('a new office is in its trial window, with the initial usage and nothing used', async () => {
  const { officeId } = await office();
  const status = await usageStatus(officeId);
  assert.deepEqual(status, { window: { kind: 'trial', start: null, end: null }, usedMicro: 0, extraMicro: 0, limitMicro: 5_000_000 });
});

test('a completed call is charged with its usage record; a failed one is recorded but not charged', async () => {
  const { officeId, userId } = await office();
  const config = luna(officeId);
  await recordUsage(officeId, userId, config, 'summary.email_digest', 'completed', { inputTokens: 200_000, outputTokens: 200_000, cachedInputTokens: 100_000 });
  await recordUsage(officeId, userId, config, 'summary.email_digest', 'failed', { inputTokens: 200_000, outputTokens: 200_000 });
  const rows = await testDb.prepare(`SELECT id, status, charged_usd_micro::float8 AS charged, cost_usd::float8 AS "costUsd", cached_input_tokens::int AS cached
    FROM ai_usage WHERE office_id=? ORDER BY status`).all<{ id: string; status: string; charged: number | null; costUsd: number | null; cached: number }>(officeId);
  const completed = rows.find(row => row.status === 'completed')!;
  // 100 thousand fresh at 0,10 + 100 thousand cached at 0,01 + 200 thousand out at 0,50 = US$ 0,111.
  assert.ok(Math.abs(completed.costUsd! - 0.111) < 1e-9);
  assert.equal(completed.charged, 111_000);
  assert.equal(completed.cached, 100_000);
  assert.equal(rows.find(row => row.status === 'failed')!.charged, null);
  assert.equal((await usageStatus(officeId)).usedMicro, 111_000);
  const entry = await testDb.prepare('SELECT amount::float8 AS amount FROM credit_entry WHERE reference=?').get<{ amount: number }>(`usage:${completed.id}`);
  assert.equal(entry!.amount, -111_000);
});

test('a turn that fails after some steps records their tokens and cost without charging them', async () => {
  const { officeId, userId } = await office();
  const calls = [{ inputTokens: 100_000, outputTokens: 1_000 }, { inputTokens: 100_000, outputTokens: 1_000 }];
  await recordUsage(officeId, userId, luna(officeId), 'agent.chat', 'failed', undefined, { calls, webSearchCalls: 1, errorClass: 'http_400' });
  const row = await testDb.prepare(`SELECT input_tokens::int AS input, output_tokens::int AS output, cost_usd::float8 AS "costUsd", charged_usd_micro AS charged
    FROM ai_usage WHERE office_id=?`).get<{ input: number; output: number; costUsd: number; charged: number | null }>(officeId);
  assert.equal(row!.input, 200_000);
  assert.equal(row!.output, 2_000);
  // 200 thousand in at 0,10 + 2 thousand out at 0,50 + one search at 0,01 = US$ 0,031.
  assert.ok(Math.abs(row!.costUsd - 0.031) < 1e-9);
  assert.equal(row!.charged, null);
  assert.equal((await usageStatus(officeId)).usedMicro, 0);
});

test('a model without a price of its own is charged at the fallback rates, the most expensive in use', async () => {
  const { officeId, userId } = await office();
  await recordUsage(officeId, userId, { ...luna(officeId), modelId: 'unpriced-model' }, 'agent.chat', 'completed', { inputTokens: 200_000, outputTokens: 0 });
  const row = await testDb.prepare('SELECT cost_usd::float8 AS "costUsd" FROM ai_usage WHERE office_id=?').get<{ costUsd: number }>(officeId);
  assert.ok(Math.abs(row!.costUsd - 0.8) < 1e-9);
});

test('the AI is refused at the limit, with the reason, and works again after extra usage', async () => {
  const { officeId, userId } = await office();
  await assertUsage(officeId, userId);
  await exhaust(officeId);
  await assert.rejects(assertUsage(officeId, userId), (error: unknown) => error instanceof UsageLimitError && error.status === 402 && /uso inicial/.test(error.message));
  await withTransaction(tx => postUsage(tx, { officeId, kind: 'purchase', amount: 1_000, reference: `test:${randomUUID()}` }));
  await assertUsage(officeId, userId);
});

test('a call that costs more than what is left takes the window past its limit and blocks the next one', async () => {
  const { officeId, userId } = await office();
  await exhaust(officeId);
  await withTransaction(tx => postUsage(tx, { officeId, kind: 'purchase', amount: 10, reference: `test:${randomUUID()}` }));
  await assertUsage(officeId, userId);
  await recordUsage(officeId, userId, luna(officeId), 'agent.chat', 'completed', { inputTokens: 100_000, outputTokens: 10_000 });
  const status = await usageStatus(officeId);
  assert.ok(status.usedMicro > status.limitMicro);
  await assert.rejects(assertUsage(officeId, userId), UsageLimitError);
  assert.ok((await usageMeter(officeId, userId)).used > 1);
});

test('a paid month is its own window: US$ 20, its own usage and extras, and the date it renews', async () => {
  const { officeId, userId } = await office();
  // Usage and extra usage from the trial stay in the trial.
  await recordUsage(officeId, userId, luna(officeId), 'agent.chat', 'completed', { inputTokens: 100_000, outputTokens: 0 });
  await withTransaction(tx => postUsage(tx, { officeId, kind: 'purchase', amount: 2_000_000, reference: `test:${randomUUID()}` }));
  await exhaust(officeId);
  await assert.rejects(assertUsage(officeId, userId), UsageLimitError);
  const checkout = await paidMonth(officeId, 'clock_timestamp()');
  const month = await usageStatus(officeId);
  assert.equal(month.window.kind, 'plan');
  assert.deepEqual([month.usedMicro, month.extraMicro, month.limitMicro], [0, 0, 20_000_000]);
  await assertUsage(officeId, userId);
  await recordUsage(officeId, userId, luna(officeId), 'agent.chat', 'completed', { inputTokens: 200_000, outputTokens: 0 });
  await withTransaction(tx => postUsage(tx, { officeId, kind: 'purchase', amount: 5_000_000, reference: `test:${randomUUID()}` }));
  const later = await usageStatus(officeId);
  assert.deepEqual([later.usedMicro, later.extraMicro, later.limitMicro], [20_000, 5_000_000, 25_000_000]);
  const meter = await usageMeter(officeId, userId);
  assert.equal(meter.kind, 'plan');
  assert.equal(meter.used, 20_000 / 25_000_000);
  const period = await testDb.prepare('SELECT period_end AS "end" FROM billing_checkout WHERE id=?').get<{ end: string }>(checkout);
  assert.equal(meter.renewsAt, new Date(period!.end).toISOString());
  assert.equal(meter.exempt, false);
  // What a person sees is a share and a date, never an amount.
  assert.deepEqual(Object.keys(meter).sort(), ['exempt', 'kind', 'renewsAt', 'used']);
});

test('a month that ended or was refunded no longer counts: the office is back in its trial window', async () => {
  const { officeId } = await office();
  await paidMonth(officeId, "CURRENT_TIMESTAMP - interval '40 days'", "CURRENT_TIMESTAMP - interval '10 days'");
  assert.equal((await usageStatus(officeId)).window.kind, 'trial');
  const refunded = await paidMonth(officeId);
  assert.equal((await usageStatus(officeId)).window.kind, 'plan');
  await testDb.prepare("UPDATE billing_checkout SET status='REFUNDED' WHERE id=?").run(refunded);
  assert.equal((await usageStatus(officeId)).window.kind, 'trial');
});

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

test('concurrent charges are applied one after the other and add up', async () => {
  const { officeId, userId } = await office();
  await Promise.all(Array.from({ length: 12 }, () =>
    recordUsage(officeId, userId, luna(officeId), 'agent.chat', 'completed', { inputTokens: 100_000, outputTokens: 10_000 })));
  const charged = await testDb.prepare(`SELECT COALESCE(sum(charged_usd_micro),0)::float8 AS total FROM ai_usage WHERE office_id=?`).get<{ total: number }>(officeId);
  assert.equal(charged!.total, 12 * 15_000);
  assert.equal((await usageStatus(officeId)).usedMicro, charged!.total);
  const last = await testDb.prepare(`SELECT balance_after::float8 AS "balanceAfter" FROM credit_entry WHERE office_id=? ORDER BY balance_after LIMIT 1`).get<{ balanceAfter: number }>(officeId);
  assert.equal(last!.balanceAfter, -charged!.total);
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

test('an administrator grants extra usage once per request, with a reason and an audit record', async () => {
  const { officeId, userId } = await office();
  const adminId = await admin();
  const requestId = randomUUID();
  await assert.rejects(grantUsageByAdmin(userId, officeId, { usd: 5, reason: 'Cortesia', requestId }), /Acesso restrito/);
  await assert.rejects(grantUsageByAdmin(adminId, officeId, { usd: 0, reason: 'Cortesia', requestId }), /US\$ 0,01 a US\$ 1.000/);
  await assert.rejects(grantUsageByAdmin(adminId, officeId, { usd: 5, reason: '  ', requestId }), /motivo/);
  await assert.rejects(grantUsageByAdmin(adminId, randomUUID(), { usd: 5, reason: 'Cortesia', requestId }), /não encontrado/);
  assert.deepEqual(await grantUsageByAdmin(adminId, officeId, { usd: 5, reason: 'Cortesia', requestId }), { applied: true });
  assert.deepEqual(await grantUsageByAdmin(adminId, officeId, { usd: 5, reason: 'Cortesia', requestId }), { applied: false });
  assert.equal((await usageStatus(officeId)).limitMicro, 10_000_000);
  const audit = await testDb.prepare(`SELECT count(*)::int AS n FROM platform_audit_log WHERE office_id=? AND action='usage.granted' AND actor_user_id=?`).get<{ n: number }>(officeId, adminId);
  assert.equal(audit!.n, 1);
  const overview = await usageAdminOverview(officeId);
  const grant = overview.entries.find(entry => entry.kind === 'admin_grant')!;
  assert.equal(grant.description, 'Cortesia');
  assert.equal(grant.amount, 5_000_000);
});

test('the administrator\'s statement names the task behind each charge', async () => {
  const { officeId, userId } = await office();
  await recordUsage(officeId, userId, luna(officeId), 'summary.email_digest', 'completed', { inputTokens: 200_000, outputTokens: 0 });
  const overview = await usageAdminOverview(officeId);
  assert.equal(overview.entries[0].description, 'Panorama de e-mails');
  assert.equal(overview.usedMicro, 20_000);
});

const conversationCharges = async (owner: { officeId: string; userId: string }, conversationId: string) => Number((await testDb.prepare(`SELECT COALESCE(-sum(amount),0)::text AS used
  FROM credit_entry WHERE office_id=? AND user_id=? AND conversation_id=? AND kind IN ('usage','ocr')`).get<{ used: string }>(owner.officeId, owner.userId, conversationId))!.used);

test('conversation charges are owned, integer, deduplicated and survive deletion', async () => {
  const owner = await office(), other = await office();
  const id = randomUUID();
  await testDb.prepare('INSERT INTO ai_conversation(id,office_id,user_id,title) VALUES(?,?,?,?)').run(id,owner.officeId,owner.userId,'Conversa de cobrança');
  await assert.rejects(captureBillingOrigin(other,id), { status: 404 });
  const billingOrigin = await captureBillingOrigin(owner,id);
  await chargeOcrPage({...owner,billingOrigin},'captured-document','1');
  await chargeOcrPage({...owner,billingOrigin},'captured-document','1');
  assert.equal(await conversationCharges(owner,id),1_100);
  await recordUsage(owner.officeId,owner.userId,luna(owner.officeId),'agent.chat','completed',{inputTokens:100000,outputTokens:10000},{billingOrigin});
  const usage = await testDb.prepare('SELECT conversation_id,billing_origin_id FROM ai_usage WHERE office_id=?').get(owner.officeId);
  assert.equal(usage!.conversation_id,id);
  assert.equal(usage!.billing_origin_id,billingOrigin.id);
  await testDb.prepare('DELETE FROM ai_conversation WHERE id=?').run(id);
  await chargeOcrPage({...owner,billingOrigin},'captured-document','2');
  const ledger = await testDb.prepare("SELECT count(*)::int AS n FROM credit_entry WHERE office_id=? AND conversation_id=? AND kind IN ('usage','ocr')").get(owner.officeId,id);
  assert.equal(ledger!.n,3);
  const original = (await usageStatus(other.officeId)).usedMicro;
  await chargeOcrPage({...other,billingOrigin},'other-document','1');
  assert.equal((await usageStatus(other.officeId)).usedMicro, original+1_100);
  const rejected = await testDb.prepare("SELECT conversation_id,billing_origin_id FROM credit_entry WHERE reference='ocr:other-document:1'").get();
  assert.equal(rejected!.conversation_id,null);
  assert.equal(rejected!.billing_origin_id,null);
});

test('conversation selection cannot transfer a captured job charge and historical debits remain unattributed', async () => {
  const owner = await office();
  const first = randomUUID(), second = randomUUID();
  for (const id of [first,second]) await testDb.prepare('INSERT INTO ai_conversation(id,office_id,user_id,title) VALUES(?,?,?,?)').run(id,owner.officeId,owner.userId,id);
  const firstOrigin = await captureBillingOrigin(owner,first);
  const secondOrigin = await captureBillingOrigin(owner,second);
  await chargeOcrPage({...owner,billingOrigin:firstOrigin},'first-captured','1');
  await chargeOcrPage({...owner,billingOrigin:secondOrigin},'second-captured','1');
  await chargeOcrPage({...owner,billingOrigin:secondOrigin},'second-captured','2');
  await chargeOcrPage(owner,'standalone-historical','1');
  assert.equal(await conversationCharges(owner,first),1_100);
  assert.equal(await conversationCharges(owner,second),2_200);
  const runId = randomUUID();
  await testDb.prepare("INSERT INTO ai_run(id,office_id,user_id,kind,input,model_provider,model_id,billing_origin_id) VALUES(?,?,?,'draft','{}','openai','gpt-6-luna',?)").run(runId,owner.officeId,owner.userId,firstOrigin.id);
  await testDb.prepare('DELETE FROM ai_conversation WHERE id=?').run(first);
  const run = await testDb.prepare('SELECT billing_origin_id FROM ai_run WHERE id=?').get<{billing_origin_id:string}>(runId);
  const restored = await restoreBillingOrigin(testDb,owner.userId,run!.billing_origin_id);
  await chargeOcrPage({...owner,billingOrigin:restored},'first-captured','2');
  assert.equal(await conversationCharges(owner,second),2_200);
  assert.equal((await usageStatus(owner.officeId)).usedMicro,5*1_100);
  const ledger = await testDb.prepare("SELECT conversation_id,billing_origin_id,amount::int AS amount FROM credit_entry WHERE reference='ocr:first-captured:2'").get();
  assert.deepEqual(ledger,{conversation_id:first,billing_origin_id:firstOrigin.id,amount:-1_100});
  const legacy = await testDb.prepare("SELECT conversation_id,billing_origin_id FROM credit_entry WHERE reference='ocr:standalone-historical:1'").get();
  assert.deepEqual(legacy,{conversation_id:null,billing_origin_id:null});
});
