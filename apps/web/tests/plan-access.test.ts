import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test, { after } from 'node:test';
import { withAsaasTransport } from '../src/lib/asaas/provider';
import { authStore, withPostgres } from '../src/lib/database';
import { billingOverview, handleBillingWebhook, startPlanCheckout, syncPendingCheckouts } from '../src/lib/billing/office-billing';
import { assertPlanAccess, openWhenExpired, planAccess, planOpen, TRIAL_DAYS } from '../src/lib/billing/plan-access';
import { cancelOfficeSubscription, startOfficeSubscription } from '../src/lib/billing/platform-billing';
import { subscriptionsForOffice } from '../src/lib/billing/subscriptions';
import { LEGAL_VERSION } from '../src/lib/legal-version';
import { requestHeaders } from './support/request-headers';
import { fakeBillingAsaas } from './asaas-billing-fake';

const KEY = '$aact_hmlg_plan_access_test';
process.env.BILLING_ASAAS_API_KEY = KEY;
process.env.BILLING_ASAAS_WEBHOOK_TOKEN = 'p'.repeat(40);
process.env.BILLING_ASAAS_RETURN_BASE_URL = 'https://lume.example.test';
process.env.BILLING_PLAN_PRICE_CENTS = '19900';
process.env.BETTER_AUTH_SECRET = randomBytes(48).toString('base64url');
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
delete process.env.BILLING_ALLOW_SANDBOX;
if (process.env.NODE_ENV === 'production') Reflect.set(process.env, 'NODE_ENV', 'test');

const hooks = registerHooks({ resolve(specifier, context, next) {
  return specifier === 'next/headers' ? { url: new URL('./support/request-headers.ts', import.meta.url).href, shortCircuit: true } : next(specifier, context);
} });
after(() => hooks.deregister());

const DAY = 86_400_000;
const via = <T>(transport: Parameters<typeof withAsaasTransport>[0], action: () => Promise<T>) => withAsaasTransport(transport, action);
const checkoutIdOf = (url: string) => url.split('/').pop()!;

async function office() {
  const officeId = randomUUID(), userId = randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório do plano');
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@example.test`, 'Pessoa');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId, email: `${userId}@example.test`, name: 'Pessoa' };
}
/** Moves the office's creation back, as if its trial had started `days` days ago. */
const createdDaysAgo = (officeId: string, days: number) =>
  testDb.prepare('UPDATE office SET created_at = CURRENT_TIMESTAMP - make_interval(days => ?) WHERE id = ?').run(days, officeId);
const blocked = (officeId: string, userId: string, path: string) => assert.rejects(assertPlanAccess(officeId, userId, path), (error: Error & { status?: number }) => error.status === 402);

test('a new office starts a 14-day trial with no card, once, counted from its creation', async () => {
  const payer = await office();
  const access = await planAccess(payer.officeId, payer.userId);
  assert.equal(access.state, 'trial');
  assert.equal(access.paidUntil, null);
  const created = await testDb.prepare('SELECT created_at AS "createdAt" FROM office WHERE id=?').get<{ createdAt: string }>(payer.officeId);
  assert.equal(new Date(access.trialEndsAt).getTime() - new Date(created!.createdAt).getTime(), TRIAL_DAYS * DAY);
  assert.equal(TRIAL_DAYS, 14);
  await assertPlanAccess(payer.officeId, payer.userId, '/api/cases');
  assert.equal(await testDb.prepare('SELECT 1 FROM billing_checkout WHERE office_id=?').get(payer.officeId), undefined);
});

test('the trial ends after 14 days and then only the plan, the account and the data export stay open', async () => {
  const payer = await office();
  await createdDaysAgo(payer.officeId, 13);
  assert.equal((await planAccess(payer.officeId, payer.userId)).state, 'trial');
  await createdDaysAgo(payer.officeId, 15);
  const access = await planAccess(payer.officeId, payer.userId);
  assert.equal(access.state, 'expired');
  assert.equal(planOpen(access), false);
  for (const path of ['/api/cases', '/api/chat', '/api/vault/folders', '/api/agenda/activities', '/api/office/audit'])
    await blocked(payer.officeId, payer.userId, path);
  await assert.rejects(assertPlanAccess(payer.officeId, payer.userId, '/api/cases'), /teste grátis terminou/);
  for (const path of ['/api/billing/checkout', '/api/billing/subscription', '/api/office/export', '/api/office/deletion', '/api/legal/acceptance', '/api/profile', '/api/session/devices', '/api/onboarding'])
    await assertPlanAccess(payer.officeId, payer.userId, path);
  assert.equal(openWhenExpired('/api/profilex'), false);
  assert.equal(openWhenExpired('/api/office/exports'), false);
});

test('platform administrators are exempt, as from the usage limit', async () => {
  const admin = await office();
  await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(admin.userId);
  await createdDaysAgo(admin.officeId, 30);
  const access = await planAccess(admin.officeId, admin.userId);
  assert.equal(access.state, 'expired');
  assert.equal(planOpen(access), true);
  await assertPlanAccess(admin.officeId, admin.userId, '/api/cases');
});

test('migration 0137 gives existing offices 14 days from now and keeps paid months as they are', async () => {
  const old = await office(), paid = await office(), granted = await office();
  await createdDaysAgo(old.officeId, 200);
  await createdDaysAgo(paid.officeId, 200);
  await createdDaysAgo(granted.officeId, 200);
  const paidUntil = new Date(Date.now() + 40 * DAY).toISOString();
  await testDb.prepare('INSERT INTO office_billing(office_id,paid_until) VALUES(?,?)').run(paid.officeId, paidUntil);
  const kept = new Date(Date.now() + 3 * DAY).toISOString();
  await testDb.prepare('INSERT INTO office_billing(office_id,trial_ends_at) VALUES(?,?)').run(granted.officeId, kept);
  assert.equal((await planAccess(old.officeId, old.userId)).state, 'expired');
  const sql = readFileSync(new URL('../db/postgres/0137_office_trial.sql', import.meta.url), 'utf8');
  const backfill = sql.slice(sql.indexOf('INSERT INTO office_billing'));
  await testDb.prepare(backfill.trim().replace(/;$/, '')).run();
  const moved = await planAccess(old.officeId, old.userId);
  assert.equal(moved.state, 'trial');
  assert.ok(Math.abs(new Date(moved.trialEndsAt).getTime() - (Date.now() + TRIAL_DAYS * DAY)) < 5 * 60_000);
  const stillPaid = await planAccess(paid.officeId, paid.userId);
  assert.equal(stillPaid.state, 'paid');
  assert.equal(stillPaid.paidUntil, paidUntil);
  assert.equal((await planAccess(granted.officeId, granted.userId)).trialEndsAt, kept);
});

test('the office subscribes itself, only its own lawyer can act on its plan, and a cancel keeps the paid month until it ends', async () => {
  const payer = await office(), stranger = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    await assert.rejects(startOfficeSubscription({ ...stranger, officeId: payer.officeId }), /advogado responsável/);
    await assert.rejects(cancelOfficeSubscription(payer.officeId, payer.userId), /Não há assinatura ativa/);
    const opened = await startOfficeSubscription(payer);
    const checkout = remote.state.checkouts.at(-1)!;
    assert.deepEqual(checkout.chargeTypes, ["RECURRENT"]);
    assert.equal((await startOfficeSubscription(payer)).url, opened.url);
    const paid = remote.pay(checkoutIdOf(opened.url), { billingType: 'CREDIT_CARD' });
    await syncPendingCheckouts(payer.officeId);
    const subscription = (await subscriptionsForOffice(payer.officeId))[0];
    assert.equal(subscription.status, 'ACTIVE');
    assert.equal(subscription.providerId, paid.subscription);
    const access = await planAccess(payer.officeId, payer.userId);
    assert.equal(access.state, 'paid');
    await assert.rejects(startOfficeSubscription(payer), /já tem uma assinatura ativa/);

    await assert.rejects(cancelOfficeSubscription(payer.officeId, stranger.userId), /advogado responsável/);
    assert.equal((await subscriptionsForOffice(payer.officeId))[0].status, 'ACTIVE');
    await cancelOfficeSubscription(payer.officeId, payer.userId);
    assert.equal((await subscriptionsForOffice(payer.officeId))[0].status, 'CANCELLED');
    assert.ok(remote.state.calls.some(call => call.method === 'DELETE' && call.url.pathname.endsWith(`/subscriptions/${paid.subscription}`)));
    assert.ok(await testDb.prepare("SELECT 1 FROM platform_audit_log WHERE actor_user_id=? AND office_id=? AND action='billing.cancel_requested'").get(payer.userId, payer.officeId));
    const afterCancel = await planAccess(payer.officeId, payer.userId);
    assert.equal(afterCancel.state, 'paid');
    assert.equal(afterCancel.paidUntil, access.paidUntil);
    await handleBillingWebhook({ id: randomUUID(), event: 'SUBSCRIPTION_DELETED', subscription: { id: paid.subscription } });
    assert.equal((await planAccess(payer.officeId, payer.userId)).state, 'paid');

    // The paid month and the trial both over: the office is blocked until it pays again.
    await createdDaysAgo(payer.officeId, 60);
    await testDb.prepare("UPDATE office_billing SET paid_until = CURRENT_TIMESTAMP - interval '1 minute' WHERE office_id = ?").run(payer.officeId);
    const expired = await planAccess(payer.officeId, payer.userId);
    assert.equal(expired.state, 'expired');
    await assert.rejects(assertPlanAccess(payer.officeId, payer.userId, '/api/cases'), /venceu/);
    await assertPlanAccess(payer.officeId, payer.userId, '/api/billing/checkout');
  });
});

test('a month paid during the trial makes the plan paid at once and keeps the office open after the trial', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const opened = await startPlanCheckout(payer);
    remote.pay(checkoutIdOf(opened.url));
    await syncPendingCheckouts(payer.officeId);
  });
  await createdDaysAgo(payer.officeId, 20);
  const access = await planAccess(payer.officeId, payer.userId);
  assert.equal(access.state, 'paid');
  assert.equal((await billingOverview(payer.officeId)).active, true);
  await assertPlanAccess(payer.officeId, payer.userId, '/api/cases');
});

test('office routes answer 402 once the trial ends, while the plan and onboarding routes still answer', async () => {
  const pool = await authStore();
  const backend = globalThis as typeof globalThis & { k5Postgres?: { database: typeof testDb; store: typeof pool } };
  backend.k5Postgres = { database: testDb, store: pool };
  const { auth } = await import('../src/lib/auth');
  const home = await import('../src/app/api/home/route');
  const onboarding = await import('../src/app/api/onboarding/route');
  const subscription = await import('../src/app/api/billing/subscription/route');
  const origin = 'http://localhost:3000';
  const signup = await withPostgres(pool, () => auth.handler(new Request(`${origin}/api/auth/sign-up/email`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Plano', officeName: 'Plano', email: `${randomUUID()}@test.local`, password: 'Plan-Route-2026!', acceptedLegalVersion: LEGAL_VERSION }),
  })));
  assert.equal(signup.status, 200);
  const cookie = signup.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const { user } = await signup.json();
  const member = await testDb.prepare('SELECT office_id AS "officeId" FROM office_member WHERE user_id=?').get<{ officeId: string }>(user.id);
  const call = (handler: (request: Request) => Promise<Response>, path: string, method = 'GET') => {
    const headers = new Headers({ origin, cookie });
    return withPostgres(pool, () => requestHeaders.run(headers, () => handler(new Request(`${origin}${path}`, { method, headers }))));
  };
  const today = new Date().toISOString().slice(0, 10);
  const first = await call(home.GET, `/api/home?today=${today}`);
  assert.equal(first.status, 200);
  await createdDaysAgo(member!.officeId, 15);
  const refused = await call(home.GET, `/api/home?today=${today}`);
  assert.equal(refused.status, 402);
  assert.match((await refused.json()).error, /teste grátis terminou/);
  assert.equal((await call(onboarding.GET, '/api/onboarding')).status, 200);
  const cancel = await call(subscription.DELETE, '/api/billing/subscription', 'DELETE');
  assert.equal(cancel.status, 409);
});
