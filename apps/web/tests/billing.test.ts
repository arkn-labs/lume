import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { withAsaasTransport } from '../src/lib/asaas/provider';
import { applyPayment, billingOverview, billingSettings, handleBillingWebhook, startExtraUsageCheckout, startModuleCheckout, startPlanCheckout, syncPendingCheckouts } from '../src/lib/billing/office-billing';
import { moduleAccess, setModulePrice } from '../src/lib/billing/modules';
import { POST as webhookPost } from '../src/app/api/billing/webhook/route';
import { createClientCheckout, clientBillingAction, platformClientBilling, platformFinance, refreshClientBilling } from '../src/lib/billing/platform-billing';
import { subscriptionsForOffice } from '../src/lib/billing/subscriptions';
import { withTransaction } from '../src/lib/database';
import { usageStatus } from '../src/lib/billing/usage';
import { fakeBillingAsaas } from './asaas-billing-fake';

const KEY = '$aact_hmlg_billing_test';
const TOKEN = 't'.repeat(40);
process.env.BILLING_ASAAS_API_KEY = KEY;
process.env.BILLING_ASAAS_WEBHOOK_TOKEN = TOKEN;
process.env.BILLING_ASAAS_RETURN_BASE_URL = 'https://lume.example.test';
process.env.BILLING_PLAN_PRICE_CENTS = '19900';
process.env.BETTER_AUTH_URL = 'https://lume.example.test';
delete process.env.BILLING_ALLOW_SANDBOX;
if (process.env.NODE_ENV === 'production') Reflect.set(process.env, 'NODE_ENV', 'test');

type Transport = (input: string | URL, init?: RequestInit) => Promise<Response>;
const via = <T>(transport: Transport, action: () => Promise<T>) => withAsaasTransport(transport, action);

async function office() {
  const officeId = randomUUID(), userId = randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório de teste');
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@example.test`, 'Pessoa');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId, email: `${userId}@example.test`, name: 'Pessoa' };
}
async function platformActor() {
  const actor = await office();
  await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(actor.userId);
  return actor.userId;
}
const paidUntil = async (officeId: string) => (await billingOverview(officeId)).paidUntil;
const monthFrom = (from: Date) => { const next = new Date(from); next.setUTCMonth(next.getUTCMonth() + 1); return next; };
const checkoutIdOf = (url: string) => url.split('/').pop()!;
const refundCalls = (remote: ReturnType<typeof fakeBillingAsaas>) =>
  remote.state.calls.filter(call => call.method === 'POST' && /\/refund$/.test(call.url.pathname)).length;

test('platform billing authorizes every action and verifies the target office membership', async () => {
  const actor = await platformActor(), payer = await office(), other = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    await assert.rejects(createClientCheckout(other.userId, payer.officeId, payer.userId, false), /Acesso restrito/);
    await assert.rejects(createClientCheckout(actor, payer.officeId, other.userId, false), /advogado deste cliente/);
    assert.equal(remote.state.checkouts.length, 0);
    const opened = await createClientCheckout(actor, payer.officeId, payer.userId, false);
    const id = checkoutIdOf(opened.url);
    const payment = remote.pay(id);
    await syncPendingCheckouts(payer.officeId);
    assert.ok(await paidUntil(payer.officeId));
    await assert.rejects(clientBillingAction(actor, other.officeId, id, 'refund'), /não encontrada neste cliente/);
    await testDb.prepare('DELETE FROM platform_admin WHERE user_id=?').run(actor);
    await assert.rejects(clientBillingAction(actor, payer.officeId, id, 'refund'), /Acesso restrito/);
    assert.equal(payment.status, 'RECEIVED');
  });
});

test('refund is scoped, audited, confirmed and submitted only once under concurrency', async () => {
  const actor = await platformActor(), payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const id = checkoutIdOf((await startPlanCheckout(payer)).url);
    remote.pay(id);
    await syncPendingCheckouts(payer.officeId);
    await Promise.allSettled([clientBillingAction(actor, payer.officeId, id, 'refund'), clientBillingAction(actor, payer.officeId, id, 'refund')]);
    await clientBillingAction(actor, payer.officeId, id, 'refund');
    assert.equal(refundCalls(remote), 1);
    assert.equal((await billingOverview(payer.officeId)).checkouts[0].status, 'REFUNDED');
    assert.equal((await testDb.prepare('SELECT status FROM billing_action WHERE target_id=?').get<{ status: string }>(id))?.status, 'SUCCEEDED');
    assert.ok(await testDb.prepare("SELECT 1 FROM platform_audit_log WHERE actor_user_id=? AND office_id=? AND action='billing.refund_requested'").get(actor, payer.officeId));
  });
});

test('an uncertain refund is reconciled, never resent after a network failure', async () => {
  const actor = await platformActor(), payer = await office();
  const remote = fakeBillingAsaas(KEY);
  let refunds = 0;
  const flaky: Transport = async (input, init) => {
    if (init?.method === 'POST' && /\/refund$/.test(new URL(String(input)).pathname)) { refunds++; return new Response('upstream', { status: 503 }); }
    return remote.handler(input, init);
  };
  const id = await via(remote.handler, async () => {
    const checkoutId = checkoutIdOf((await startPlanCheckout(payer)).url);
    remote.pay(checkoutId);
    await syncPendingCheckouts(payer.officeId);
    return checkoutId;
  });
  await via(flaky, async () => {
    await assert.rejects(clientBillingAction(actor, payer.officeId, id, 'refund'), /confirmação ainda não chegou/);
    await assert.rejects(clientBillingAction(actor, payer.officeId, id, 'refund'), /já foi solicitada/);
  });
  const paymentId = (await testDb.prepare('SELECT payment_id AS "paymentId" FROM billing_checkout WHERE id=?').get<{ paymentId: string }>(id))!.paymentId;
  remote.setPaymentStatus(paymentId, 'REFUNDED');
  await via(remote.handler, () => refreshClientBilling(actor, payer.officeId));
  assert.equal(refunds, 1);
  assert.equal((await testDb.prepare('SELECT status FROM billing_action WHERE target_id=?').get<{ status: string }>(id))?.status, 'SUCCEEDED');
  assert.equal((await billingOverview(payer.officeId)).checkouts[0].status, 'REFUNDED');
});

test('a provider refusal preserves paid time and a faster webhook cannot be downgraded by a stale API read', async () => {
  const actor = await platformActor(), payer = await office();
  const remote = fakeBillingAsaas(KEY);
  const refusing: Transport = async (input, init) => {
    if (init?.method === 'POST' && /\/refund$/.test(new URL(String(input)).pathname))
      return Response.json({ errors: [{ description: 'Saldo insuficiente para realizar o reembolso.' }] }, { status: 400 });
    return remote.handler(input, init);
  };
  const id = await via(remote.handler, async () => {
    const checkoutId = checkoutIdOf((await startPlanCheckout(payer)).url);
    remote.pay(checkoutId);
    await syncPendingCheckouts(payer.officeId);
    return checkoutId;
  });
  const before = await paidUntil(payer.officeId);
  await via(refusing, () => assert.rejects(clientBillingAction(actor, payer.officeId, id, 'refund'), /Saldo insuficiente/));
  assert.equal(await paidUntil(payer.officeId), before);
  assert.equal((await billingOverview(payer.officeId)).checkouts[0].status, 'PAID');
  const paymentId = (await testDb.prepare('SELECT payment_id AS "paymentId" FROM billing_checkout WHERE id=?').get<{ paymentId: string }>(id))!.paymentId;
  const webhookFirst: Transport = async (input, init) => {
    if (init?.method === 'POST' && /\/refund$/.test(new URL(String(input)).pathname)) {
      remote.setPaymentStatus(paymentId, 'REFUNDED');
      await handleBillingWebhook({ id: randomUUID(), event: 'PAYMENT_REFUNDED', payment: { id: paymentId } });
    }
    return remote.handler(input, init);
  };
  await via(webhookFirst, () => clientBillingAction(actor, payer.officeId, id, 'refund'));
  assert.equal((await testDb.prepare("SELECT status FROM billing_action WHERE target_id=? AND status<>'FAILED'").get<{ status: string }>(id))?.status, 'SUCCEEDED');
  assert.ok(new Date((await paidUntil(payer.officeId))!).getTime() < new Date(before!).getTime());
});

test('subscription lifecycle credits each payment once, preserves paid time on cancel, ignores foreign subscriptions', async () => {
  const actor = await platformActor(), payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const first = await createClientCheckout(actor, payer.officeId, payer.userId, true);
    assert.equal((await createClientCheckout(actor, payer.officeId, payer.userId, true)).url, first.url);
    const checkoutId = checkoutIdOf(first.url);
    const paid = remote.pay(checkoutId, { billingType: 'CREDIT_CARD' });
    const subscriptionId = paid.subscription!;
    await syncPendingCheckouts(payer.officeId);
    const initial = await paidUntil(payer.officeId);
    assert.ok(initial);
    assert.equal((await subscriptionsForOffice(payer.officeId))[0].status, 'ACTIVE');
    assert.equal((await subscriptionsForOffice(payer.officeId))[0].providerId, subscriptionId);
    await assert.rejects(createClientCheckout(actor, payer.officeId, payer.userId, true), /já tem uma assinatura ativa/);

    const renewal = remote.renew(subscriptionId);
    assert.equal(await handleBillingWebhook({ id: randomUUID(), event: 'PAYMENT_CONFIRMED', payment: { id: renewal.id } }), 'applied');
    assert.equal(await handleBillingWebhook({ id: randomUUID(), event: 'PAYMENT_CONFIRMED', payment: { id: renewal.id } }), 'ignored');
    const renewed = await paidUntil(payer.officeId);
    assert.ok(new Date(renewed!).getTime() > new Date(initial!).getTime());
    assert.equal((await billingOverview(payer.officeId)).checkouts.length, 2);
    assert.ok((await billingOverview(payer.officeId)).checkouts.some(row => row.id === renewal.id));

    const overdue = remote.renew(subscriptionId);
    remote.setPaymentStatus(overdue.id, 'OVERDUE');
    await handleBillingWebhook({ id: randomUUID(), event: 'PAYMENT_OVERDUE', payment: { id: overdue.id } });
    assert.equal((await subscriptionsForOffice(payer.officeId))[0].paymentFailed, true);
    remote.setPaymentStatus(overdue.id, 'CONFIRMED');
    await handleBillingWebhook({ id: randomUUID(), event: 'PAYMENT_CONFIRMED', payment: { id: overdue.id } });
    assert.equal((await subscriptionsForOffice(payer.officeId))[0].paymentFailed, false);
    const afterOverduePaid = await paidUntil(payer.officeId);
    assert.ok(new Date(afterOverduePaid!).getTime() > new Date(renewed!).getTime());

    await clientBillingAction(actor, payer.officeId, subscriptionId, 'cancel');
    assert.equal(await paidUntil(payer.officeId), afterOverduePaid);
    assert.equal((await subscriptionsForOffice(payer.officeId))[0].status, 'CANCELLED');
    await handleBillingWebhook({ id: randomUUID(), event: 'SUBSCRIPTION_UPDATED', subscription: { id: subscriptionId } });
    assert.equal((await subscriptionsForOffice(payer.officeId))[0].status, 'CANCELLED');

    remote.state.subscriptions.push({ id: 'sub_foreign', status: 'ACTIVE', checkoutSession: 'chk_foreign', customer: 'cus_foreign', value: 199, deleted: false });
    assert.equal(await handleBillingWebhook({ id: randomUUID(), event: 'SUBSCRIPTION_CREATED', subscription: { id: 'sub_foreign' } }), 'ignored');
  });
});

test('a subscription renewal arriving only via sync is credited, and refunding it removes exactly its month', async () => {
  const actor = await platformActor(), payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const checkoutId = checkoutIdOf((await startPlanCheckout(payer, { recurring: true })).url);
    const paid = remote.pay(checkoutId, { billingType: 'CREDIT_CARD' });
    await syncPendingCheckouts(payer.officeId);
    const first = await paidUntil(payer.officeId);
    const renewal = remote.renew(paid.subscription!);
    await syncPendingCheckouts(payer.officeId);
    const second = await paidUntil(payer.officeId);
    assert.ok(new Date(second!).getTime() > new Date(first!).getTime());
    assert.equal((await billingOverview(payer.officeId)).checkouts.length, 2);
    await syncPendingCheckouts(payer.officeId);
    assert.equal(await paidUntil(payer.officeId), second, 'syncing again does not credit twice');
    const subscriptionBilling = await platformClientBilling(payer.officeId);
    assert.equal(subscriptionBilling.payments.filter(row => row.kind === 'SUBSCRIPTION' && row.status === 'PAID').length, 2);
    assert.ok(subscriptionBilling.payments.filter(row => row.kind === 'SUBSCRIPTION' && row.status === 'PAID').every(row => row.refundable), 'paid Asaas subscription payments are refundable');
    const oneTime = await office();
    const oneTimeId = checkoutIdOf((await startPlanCheckout(oneTime)).url);
    remote.pay(oneTimeId);
    await syncPendingCheckouts(oneTime.officeId);
    await testDb.prepare("UPDATE billing_checkout SET created_at = created_at - interval '1 hour' WHERE id = ?").run(oneTimeId);
    checkoutIdOf((await startPlanCheckout(oneTime)).url);
    const oneTimeBilling = await platformClientBilling(oneTime.officeId);
    assert.equal(oneTimeBilling.payments.find(row => row.id === oneTimeId)?.refundable, true, 'paid Asaas one-time payment is refundable');
    assert.equal(oneTimeBilling.payments.find(row => row.status === 'PENDING')?.refundable, false, 'pending payment is not refundable');
    await clientBillingAction(actor, payer.officeId, renewal.id, 'refund');
    assert.equal(new Date((await paidUntil(payer.officeId))!).getTime(), new Date(first!).getTime());
    assert.equal((await billingOverview(payer.officeId)).checkouts.find(row => row.id === renewal.id)?.status, 'REFUNDED');
  });
});

test('a subscription checkout paid with no webhook is credited on sync and never expires', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const checkoutId = checkoutIdOf((await startPlanCheckout(payer, { recurring: true })).url);
    const paid = remote.pay(checkoutId, { billingType: 'CREDIT_CARD' });
    assert.ok(paid.subscription);
    assert.equal((await testDb.prepare('SELECT status FROM billing_checkout WHERE id=?').get<{ status: string }>(checkoutId))?.status, 'PENDING');
    await testDb.prepare("UPDATE billing_checkout SET expires_at=CURRENT_TIMESTAMP - interval '1 day' WHERE id=?").run(checkoutId);
    const before = new Date();
    await syncPendingCheckouts(payer.officeId);
    const row = await testDb.prepare('SELECT status,payment_id AS "paymentId" FROM billing_checkout WHERE id=?').get<{ status: string; paymentId: string }>(checkoutId);
    assert.deepEqual([row?.status, row?.paymentId], ['PAID', paid.id]);
    const [subscription] = await subscriptionsForOffice(payer.officeId);
    assert.deepEqual([subscription.status, subscription.providerId], ['ACTIVE', paid.subscription]);
    const untilText = await paidUntil(payer.officeId);
    const until = new Date(untilText!);
    assert.ok(Math.abs(until.getTime() - monthFrom(before).getTime()) < 60_000, 'exactly one month is credited');
    await syncPendingCheckouts(payer.officeId);
    assert.equal(await paidUntil(payer.officeId), untilText, 'syncing again does not credit twice');
    assert.equal((await billingOverview(payer.officeId)).checkouts.length, 1);
  });
});

test('financial totals separate sandbox from production and apply filters to all matching payments', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    await testDb.prepare('UPDATE office SET name=? WHERE id=?').run(`Finance ${payer.officeId}`, payer.officeId);
    const id = checkoutIdOf((await startPlanCheckout(payer)).url);
    const payment = remote.pay(id);
    await syncPendingCheckouts(payer.officeId);
    const filters = { sandbox: true, days: 30 as const, status: '', query: payer.officeId, page: 1 };
    assert.equal((await platformFinance(filters)).summary.received, 19900);
    assert.equal((await platformFinance({ ...filters, sandbox: false })).summary.received, 0);
    remote.setPaymentStatus(payment.id, 'REFUNDED');
    await handleBillingWebhook({ id: randomUUID(), event: 'PAYMENT_REFUNDED', payment: { id: payment.id } });
    const result = await platformFinance(filters);
    assert.equal(result.summary.refunded, 19900);
    assert.equal(result.summary.received - result.summary.refunded, 0);
    assert.equal((await platformFinance({ ...filters, status: 'PAID' })).payments.length, 0);
  });
});

test('opening a checkout stores the Asaas link, product key and expiry, and reuses a recent pending checkout', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const first = await startPlanCheckout(payer);
    const again = await startPlanCheckout(payer);
    assert.equal(again.url, first.url);
    assert.equal(remote.state.checkouts.length, 1);
    const sent = remote.state.checkouts[0];
    assert.deepEqual(sent.chargeTypes, ['DETACHED']);
    assert.deepEqual(sent.billingTypes, ['PIX', 'CREDIT_CARD']);
    assert.equal(sent.minutesToExpire, 60);
    assert.equal(sent.items[0].value, 199);
    assert.equal(sent.callback.successUrl, 'https://lume.example.test/app/billing?pagamento=concluido');
    assert.equal(sent.callback.cancelUrl, 'https://lume.example.test/app/billing');
    assert.equal(sent.callback.expiredUrl, 'https://lume.example.test/app/billing');
    const row = await testDb.prepare(`SELECT product_id AS "productId", provider, status,
      EXTRACT(EPOCH FROM expires_at - created_at) AS "expirySeconds" FROM billing_checkout WHERE id=?`)
      .get<{ productId: string; provider: string; status: string; expirySeconds: number }>(sent.id);
    assert.deepEqual([row?.productId, row?.provider, row?.status], ['lume-plano-mensal-19900', 'asaas', 'PENDING']);
    assert.ok(row!.expirySeconds > 59 * 60 && row!.expirySeconds <= 60 * 60);
    const reservation = await testDb.prepare('SELECT id FROM billing_checkout_reservation WHERE checkout_id=?').get<{ id: string }>(sent.id);
    assert.equal(sent.externalReference, reservation?.id);
    const overview = await billingOverview(payer.officeId);
    assert.equal(overview.active, false);
    assert.equal(overview.checkouts.length, 1);
  });
});

test('a payment credits one month once, early renewals stack and a refund removes its month', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const firstId = checkoutIdOf((await startPlanCheckout(payer)).url);
    const firstPayment = remote.pay(firstId);
    const before = new Date();
    await syncPendingCheckouts(payer.officeId);
    await syncPendingCheckouts(payer.officeId);
    const month = await usageStatus(payer.officeId);
    assert.equal(month.window.kind, 'plan');
    assert.equal(month.limitMicro, 20_000_000);
    const afterFirst = new Date((await paidUntil(payer.officeId))!);
    assert.ok(Math.abs(afterFirst.getTime() - monthFrom(before).getTime()) < 60_000);

    await testDb.prepare("UPDATE billing_checkout SET created_at = created_at - interval '1 hour' WHERE id = ?").run(firstId);
    const secondId = checkoutIdOf((await startPlanCheckout(payer)).url);
    assert.notEqual(secondId, firstId);
    const secondPayment = remote.pay(secondId);
    await syncPendingCheckouts(payer.officeId);
    const afterSecond = new Date((await paidUntil(payer.officeId))!);
    assert.ok(Math.abs(afterSecond.getTime() - monthFrom(afterFirst).getTime()) < 60_000);

    remote.setPaymentStatus(secondPayment.id, 'REFUNDED');
    assert.equal(await handleBillingWebhook({ id: randomUUID(), event: 'PAYMENT_REFUNDED', payment: { id: secondPayment.id } }), 'applied');
    assert.equal(new Date((await paidUntil(payer.officeId))!).getTime(), afterFirst.getTime());
    assert.equal((await usageStatus(payer.officeId)).window.kind, 'plan', 'the first month still holds the window');
    remote.setPaymentStatus(secondPayment.id, 'CONFIRMED');
    assert.equal(await handleBillingWebhook({ id: randomUUID(), event: 'PAYMENT_CONFIRMED', payment: { id: secondPayment.id } }), 'ignored', 'a refunded checkout is never credited again');

    const overview = await billingOverview(payer.officeId);
    assert.equal(overview.active, true);
    assert.deepEqual(overview.checkouts.map(row => row.status), ['REFUNDED', 'PAID']);
    assert.equal(overview.checkouts[1].receiptUrl, firstPayment.transactionReceiptUrl);
    assert.equal((await testDb.prepare('SELECT asaas_customer_id AS "customerId" FROM office_billing WHERE office_id=?')
      .get<{ customerId: string }>(payer.officeId))?.customerId, firstPayment.customer);
  });
});

test('refunding a month that starts on the 31st restores the exact prior expiry', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const id = checkoutIdOf((await startPlanCheckout(payer)).url);
    const payment = remote.pay(id);
    const original = '2030-01-31T12:00:00.000Z';
    await testDb.prepare('INSERT INTO office_billing(office_id, paid_until) VALUES(?, ?) ON CONFLICT (office_id) DO UPDATE SET paid_until = EXCLUDED.paid_until').run(payer.officeId, original);
    assert.equal(await applyPayment({ ...payment }), 'applied');
    assert.equal(new Date((await paidUntil(payer.officeId))!).toISOString(), '2030-02-28T12:00:00.000Z');
    remote.setPaymentStatus(payment.id, 'REFUNDED');
    assert.equal(await applyPayment({ ...payment, status: 'REFUNDED' }), 'applied');
    assert.equal(new Date((await paidUntil(payer.officeId))!).toISOString(), original);
  });
});

test('extra usage is a one-time checkout that raises the limit once, without a month, and a refund takes it back', async () => {
  const actor = await platformActor(), payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const { url } = await startExtraUsageCheckout(payer, 25);
    const id = checkoutIdOf(url);
    const row = await testDb.prepare('SELECT product_id AS "productId", amount FROM billing_checkout WHERE id=?').get<{ productId: string; amount: number }>(id);
    assert.deepEqual([row?.productId, row?.amount], ['lume-uso-extra-5000000-4509', 4509]);
    assert.equal((await startExtraUsageCheckout(payer, 25)).url, url);
    assert.notEqual((await startExtraUsageCheckout(payer, 50)).url, url);

    const payment = remote.pay(id);
    assert.equal(await handleBillingWebhook({ id: randomUUID(), event: 'PAYMENT_CONFIRMED', payment: { id: payment.id } }), 'applied');
    assert.equal(await handleBillingWebhook({ id: randomUUID(), event: 'PAYMENT_CONFIRMED', payment: { id: payment.id } }), 'ignored');
    assert.equal((await usageStatus(payer.officeId)).limitMicro, 10_000_000);
    const overview = await billingOverview(payer.officeId);
    assert.equal(overview.paidUntil, null, 'extra usage never extends the plan');
    const credited = overview.checkouts.find(checkout => checkout.id === id)!;
    assert.deepEqual([credited.kind, credited.extraUsageMicro, credited.amount, credited.status], ['CREDITS', 5_000_000, 4509, 'PAID']);

    await clientBillingAction(actor, payer.officeId, id, 'refund');
    assert.equal((await usageStatus(payer.officeId)).limitMicro, 5_000_000);
  });
});

test('a month of an extra module needs a paid plan, opens the module once, stacks early purchases and closes on refund', async () => {
  const actor = await platformActor(), payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const access = async () => (await moduleAccess(payer.officeId)).find(item => item.module === 'calc')!;
    await assert.rejects(startModuleCheckout(payer, 'calc'), /Plano Tensor Jud em dia/);
    await assert.rejects(startModuleCheckout(payer, 'research'), /Escolha um dos módulos extras/, 'an unreleased module is not sold');
    await assert.rejects(startModuleCheckout(payer, 'vault'), /Escolha um dos módulos extras/, 'a base module is not sold');
    const planId = checkoutIdOf((await startPlanCheckout(payer)).url);
    remote.pay(planId);
    await syncPendingCheckouts(payer.officeId);
    const planUntil = await paidUntil(payer.officeId);
    assert.equal((await access()).open, false);

    await setModulePrice(actor, 'calc', 3900);
    const { url } = await startModuleCheckout(payer, 'calc');
    const first = checkoutIdOf(url);
    const stored = await testDb.prepare('SELECT product_id AS "productId" FROM billing_checkout WHERE id=?').get<{ productId: string }>(first);
    assert.equal(stored?.productId, 'lume-modulo-calc-3900');
    assert.equal((await startModuleCheckout(payer, 'calc')).url, url, 'the pending month is reused');
    assert.notEqual((await startModuleCheckout(payer, 'honorarios')).url, url, 'another module is another payment, even at the same price');

    const before = new Date();
    const payment = remote.pay(first);
    assert.equal(await handleBillingWebhook({ id: randomUUID(), event: 'PAYMENT_CONFIRMED', payment: { id: payment.id } }), 'applied');
    const opened = await access();
    assert.deepEqual([opened.open, opened.source], [true, 'purchase']);
    assert.ok(Math.abs(Date.parse(opened.until!) - monthFrom(before).getTime()) < 60_000);
    assert.equal(await paidUntil(payer.officeId), planUntil, 'a module never extends the plan');
    assert.equal((await usageStatus(payer.officeId)).window.kind, 'plan', 'nor marks a usage window');
    assert.deepEqual((await billingOverview(payer.officeId)).checkouts.filter(row => row.id === first).map(row => [row.kind, row.module, row.amount, row.periodEnd]), [['MODULE', 'calc', 3900, null]]);

    await testDb.prepare("UPDATE billing_checkout SET created_at = created_at - interval '1 hour' WHERE id = ?").run(first);
    const second = checkoutIdOf((await startModuleCheckout(payer, 'calc')).url);
    remote.pay(second);
    await syncPendingCheckouts(payer.officeId);
    const stacked = Date.parse((await access()).until!);
    assert.ok(Math.abs(stacked - monthFrom(new Date(opened.until!)).getTime()) < 60_000, 'an early month starts when the bought one ends');

    await clientBillingAction(actor, payer.officeId, first, 'refund');
    const refunded = await access();
    assert.equal(refunded.open, true);
    assert.ok(Math.abs(Date.parse(refunded.until!) - Date.parse(opened.until!)) < 4 * 86_400_000);

    await testDb.prepare("UPDATE office_billing SET paid_until = CURRENT_TIMESTAMP - interval '1 day' WHERE office_id = ?").run(payer.officeId);
    const lapsed = await access();
    assert.deepEqual([lapsed.open, lapsed.waitingPlan], [false, true]);
  });
});

test('webhooks are applied once per delivery id and ignore payments this app did not open', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const id = checkoutIdOf((await startPlanCheckout(payer)).url);
    const payment = remote.pay(id);
    const delivery = { id: `evt_${randomUUID()}`, event: 'PAYMENT_CONFIRMED', payment: { id: payment.id } };
    assert.equal(await handleBillingWebhook(delivery), 'applied');
    assert.equal(await handleBillingWebhook(delivery), 'duplicate');
    assert.equal(await handleBillingWebhook({ id: randomUUID(), event: 'PAYMENT_CONFIRMED', payment: { id: 'pay_elsewhere' } }), 'ignored');
    assert.equal(await handleBillingWebhook({ id: randomUUID(), event: 'CHECKOUT_PAID', checkout: { id: 'chk_elsewhere' } }), 'ignored');
    assert.equal(await handleBillingWebhook({ id: randomUUID(), event: 'PAYMENT_CREATED', payment: { id: payment.id } }), 'ignored');
    assert.equal((await billingOverview(payer.officeId)).active, true);
  });
});

test('a forged webhook body does not credit: only the payment read back from Asaas counts', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const id = checkoutIdOf((await startPlanCheckout(payer)).url);
    const payment = remote.pay(id);
    remote.setPaymentStatus(payment.id, 'PENDING');
    const forged = { id: randomUUID(), event: 'PAYMENT_CONFIRMED', payment: { id: payment.id, status: 'CONFIRMED', value: 0.01 } };
    assert.equal(await handleBillingWebhook(forged), 'ignored');
    assert.equal(await paidUntil(payer.officeId), null);
    assert.equal((await billingOverview(payer.officeId)).checkouts[0].status, 'PENDING');
  });
});

test('a payment whose value differs from the checkout does not credit', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const id = checkoutIdOf((await startPlanCheckout(payer)).url);
    remote.pay(id, { value: 100 });
    await syncPendingCheckouts(payer.officeId);
    assert.equal(await paidUntil(payer.officeId), null);
    assert.equal((await billingOverview(payer.officeId)).checkouts[0].status, 'PENDING');
  });
});

test('returning to the page settles pending checkouts, and an old pending checkout expires with no age limit', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const paidId = checkoutIdOf((await startPlanCheckout(payer)).url);
    remote.pay(paidId);
    await syncPendingCheckouts(payer.officeId);
    assert.equal((await billingOverview(payer.officeId)).active, true);

    await testDb.prepare("UPDATE billing_checkout SET created_at = created_at - interval '1 hour' WHERE id = ?").run(paidId);
    const oldId = checkoutIdOf((await startPlanCheckout(payer)).url);
    await testDb.prepare("UPDATE billing_checkout SET created_at = CURRENT_TIMESTAMP - interval '40 days', expires_at = CURRENT_TIMESTAMP - interval '1 day' WHERE id = ?").run(oldId);
    await syncPendingCheckouts(payer.officeId);
    const overview = await billingOverview(payer.officeId);
    assert.equal(overview.checkouts.find(row => row.id === oldId)?.status, 'EXPIRED');
    assert.equal(overview.checkouts.find(row => row.id === paidId)?.status, 'PAID');
  });
});

test('concurrent checkout requests for one office open a single payment', async () => {
  for (let attempt = 0; attempt < 8; attempt++) {
    const payer = await office();
    const remote = fakeBillingAsaas(KEY);
    await via(remote.handler, async () => {
      const results = await Promise.allSettled(Array.from({ length: 4 }, () => startPlanCheckout(payer)));
      const urls = results.flatMap(result => result.status === 'fulfilled' ? [result.value.url] : []);
      assert.equal(new Set(urls).size, 1, `attempt ${attempt}`);
      for (const result of results) if (result.status === 'rejected') assert.equal((result.reason as { status: number }).status, 409);
      assert.equal(remote.state.checkouts.length, 1, `attempt ${attempt}`);
    });
  }
});

test('checkout creation releases the office transaction before provider calls and fences expired owners', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  let entered!: () => void, release!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  const paused = new Promise<void>(resolve => { release = resolve; });
  let first = true;
  const transport: Transport = async (input, init) => {
    if (first && init?.method === 'POST' && new URL(String(input)).pathname === '/v3/checkouts') { first = false; entered(); await paused; }
    return remote.handler(input, init);
  };
  const opening = via(transport, () => startPlanCheckout(payer));
  await started;
  try {
    const unlocked = await withTransaction(tx => tx.prepare('SELECT pg_try_advisory_xact_lock(hashtextextended(?,0)) AS acquired').get<{ acquired: boolean }>(`billing-checkout:${payer.officeId}`));
    assert.equal(unlocked?.acquired, true);
    await via(remote.handler, () => assert.rejects(startPlanCheckout(payer), /cobrança está sendo preparada/));
    // A dispatched reservation is fenced by its state, not by the preparation lease.
    await testDb.prepare("UPDATE billing_checkout_reservation SET lease_until=CURRENT_TIMESTAMP - interval '1 second' WHERE office_id=?").run(payer.officeId);
    await via(remote.handler, () => assert.rejects(startPlanCheckout(payer), /cobrança está sendo preparada/));
  } finally { release(); }
  assert.ok((await opening).url);
  assert.equal(remote.state.checkouts.length, 1);
  assert.equal((await billingOverview(payer.officeId)).checkouts.length, 1);
});

test('a lost or unanswered creation releases the reservation immediately, and a refusal can be retried', async () => {
  for (const outcome of ['lost', 'unanswered', 'reject'] as const) {
    const payer = await office();
    const remote = fakeBillingAsaas(KEY);
    await via(remote.handler, async () => {
      remote.state.next = outcome;
      await assert.rejects(startPlanCheckout(payer), /Não foi possível abrir o pagamento agora/);
      assert.equal((await testDb.prepare('SELECT state FROM billing_checkout_reservation WHERE office_id=?').get<{ state: string }>(payer.officeId))?.state, 'FAILED');
      const opened = await startPlanCheckout(payer);
      assert.ok(opened.url);
      assert.equal((await billingOverview(payer.officeId)).checkouts.length, 1);
    });
  }
});

test('an expired subscription link opens a new checkout instead of reusing the old one', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const original = await startPlanCheckout(payer, { recurring: true });
    const id = checkoutIdOf(original.url);
    assert.equal((await startPlanCheckout(payer, { recurring: true })).url, original.url);
    await testDb.prepare("UPDATE billing_checkout SET created_at=CURRENT_TIMESTAMP - interval '2 hours', expires_at=CURRENT_TIMESTAMP - interval '1 minute' WHERE id=?").run(id);
    const reopened = await startPlanCheckout(payer, { recurring: true });
    assert.notEqual(reopened.url, original.url);
    assert.equal((await subscriptionsForOffice(payer.officeId)).find(row => row.checkoutId === id)?.status, 'EXPIRED');
  });
});

test('refresh reconciles uncertain actions from Asaas and tolerates an unavailable provider', async () => {
  const actor = await platformActor(), payer = await office();
  const remote = fakeBillingAsaas(KEY);
  const ids = await via(remote.handler, async () => {
    const opened: string[] = [];
    for (let index = 0; index < 2; index++) {
      const id = checkoutIdOf((await startPlanCheckout(payer)).url);
      remote.pay(id);
      await syncPendingCheckouts(payer.officeId);
      await testDb.prepare("UPDATE billing_checkout SET created_at = created_at - interval '1 hour' WHERE id = ?").run(id);
      opened.push(id);
    }
    return opened;
  });
  for (const id of ids) await testDb.prepare("INSERT INTO billing_action(id,office_id,actor_user_id,target_id,action,status,dispatched_at) VALUES(?,?,?,?,'refund','UNCERTAIN',CURRENT_TIMESTAMP)").run(randomUUID(), payer.officeId, actor, id);
  const firstPayment = (await testDb.prepare('SELECT payment_id AS "paymentId" FROM billing_checkout WHERE id=?').get<{ paymentId: string }>(ids[0]))!.paymentId;
  remote.setPaymentStatus(firstPayment, 'REFUNDED');
  await via(remote.handler, () => refreshClientBilling(actor, payer.officeId));
  assert.equal((await testDb.prepare('SELECT status FROM billing_action WHERE target_id=?').get<{ status: string }>(ids[0]))?.status, 'SUCCEEDED');
  assert.equal((await testDb.prepare('SELECT status FROM billing_action WHERE target_id=?').get<{ status: string }>(ids[1]))?.status, 'UNCERTAIN');
  // An unavailable Asaas leaves uncertain actions untouched instead of failing the refresh.
  const unavailable: Transport = async () => new Response('upstream', { status: 503 });
  await via(unavailable, () => refreshClientBilling(actor, payer.officeId));
  assert.equal((await testDb.prepare('SELECT status FROM billing_action WHERE target_id=?').get<{ status: string }>(ids[1]))?.status, 'UNCERTAIN');
});

test('a request interrupted before dispatch is resumed once by refresh', async t => {
  const actor = await platformActor(), payer = await office();
  const remote = fakeBillingAsaas(KEY);
  const id = await via(remote.handler, async () => {
    const checkoutId = checkoutIdOf((await startPlanCheckout(payer)).url);
    remote.pay(checkoutId);
    await syncPendingCheckouts(payer.officeId);
    return checkoutId;
  });
  const fault = `dispatch_fault_${randomUUID().replaceAll('-', '')}`;
  await testDb.exec(`CREATE FUNCTION ${fault}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.target_id = '${id}' AND NEW.dispatched_at IS NOT NULL THEN RAISE EXCEPTION 'injected dispatch failure'; END IF;
    RETURN NEW; END $$;
    CREATE TRIGGER ${fault} BEFORE UPDATE ON billing_action FOR EACH ROW EXECUTE FUNCTION ${fault}();`);
  t.after(async () => { await testDb.exec(`DROP TRIGGER IF EXISTS ${fault} ON billing_action; DROP FUNCTION IF EXISTS ${fault}();`); });
  await via(remote.handler, () => assert.rejects(clientBillingAction(actor, payer.officeId, id, 'refund'), /injected dispatch failure/));
  assert.equal(refundCalls(remote), 0);
  assert.equal((await testDb.prepare('SELECT status FROM billing_action WHERE target_id=?').get<{ status: string }>(id))?.status, 'REQUESTED');
  await testDb.exec(`DROP TRIGGER ${fault} ON billing_action`);
  await via(remote.handler, async () => {
    await Promise.all([refreshClientBilling(actor, payer.officeId), refreshClientBilling(actor, payer.officeId)]);
  });
  assert.equal(refundCalls(remote), 1);
  assert.equal((await testDb.prepare('SELECT status FROM billing_action WHERE target_id=?').get<{ status: string }>(id))?.status, 'SUCCEEDED');
});

test('a sandbox key with NODE_ENV=production credits nothing and reports billing as not configured', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  const id = await via(remote.handler, async () => {
    const checkoutId = checkoutIdOf((await startPlanCheckout(payer)).url);
    remote.pay(checkoutId);
    return checkoutId;
  });
  const payment = remote.state.payments[0];
  const previous = process.env.NODE_ENV;
  Reflect.set(process.env, 'NODE_ENV', 'production');
  try {
    assert.equal(billingSettings().configured, false);
    assert.equal((await billingOverview(payer.officeId)).configured, false);
    assert.equal(await applyPayment({ ...payment }), 'ignored');
    await assert.rejects(startPlanCheckout(payer), /ainda não foram configurados/);
    const response = await webhookPost(new Request('https://lume.example.test/api/billing/webhook', {
      method: 'POST', headers: { 'asaas-access-token': TOKEN }, body: JSON.stringify({ id: randomUUID(), event: 'PAYMENT_CONFIRMED', payment: { id: payment.id } }),
    }));
    assert.equal(response.status, 404);
  } finally {
    if (previous === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV'); else Reflect.set(process.env, 'NODE_ENV', previous);
  }
  assert.equal(await paidUntil(payer.officeId), null);
  assert.equal(id.length > 0, true);
});

test('webhook route authenticates deliveries, caps the body while streaming and credits once, even concurrently', async () => {
  const payer = await office();
  const other = await office();
  const remote = fakeBillingAsaas(KEY);
  await via(remote.handler, async () => {
    const id = checkoutIdOf((await startPlanCheckout(payer)).url);
    const payment = remote.pay(id);
    const body = JSON.stringify({ id: `evt_${randomUUID()}`, event: 'PAYMENT_CONFIRMED', payment: { id: payment.id } });
    const request = (raw = body, token: string | null = TOKEN) => new Request('https://lume.example.test/api/billing/webhook', {
      method: 'POST', headers: token === null ? {} : { 'asaas-access-token': token }, body: raw,
    });
    assert.equal((await webhookPost(request(body, null))).status, 401);
    assert.equal((await webhookPost(request(body, 'wrong-token'))).status, 401);
    assert.equal(await paidUntil(payer.officeId), null);
    for (const raw of ['null', '[]', '123', '{']) assert.equal((await webhookPost(request(raw))).status, 400);
    assert.equal((await webhookPost(request(JSON.stringify({ pad: 'x'.repeat(70_000) })))).status, 413);
    const responses = await Promise.all(Array.from({ length: 4 }, () => webhookPost(request())));
    assert.ok(responses.every(response => response.status === 200));
    const expiry = new Date((await paidUntil(payer.officeId))!);
    assert.ok(Math.abs(expiry.getTime() - monthFrom(new Date()).getTime()) < 60_000);
    assert.equal(await paidUntil(other.officeId), null);
  });
});

test('webhook route keeps a delivery queued when Asaas rate-limits or refuses the key', async () => {
  const payer = await office();
  const remote = fakeBillingAsaas(KEY);
  let refusal = 0;
  const limited = async (input: string | URL, init?: RequestInit) => refusal && new URL(String(input)).pathname.startsWith('/v3/payments/')
    ? Response.json({ errors: [{ description: 'Recusado' }] }, { status: refusal }) : remote.handler(input, init);
  await via(limited, async () => {
    const id = checkoutIdOf((await startPlanCheckout(payer)).url);
    const payment = remote.pay(id);
    const body = JSON.stringify({ id: `evt_${randomUUID()}`, event: 'PAYMENT_CONFIRMED', payment: { id: payment.id } });
    const deliver = () => webhookPost(new Request('https://lume.example.test/api/billing/webhook', { method: 'POST', headers: { 'asaas-access-token': TOKEN }, body }));
    for (const status of [429, 403, 401]) {
      refusal = status;
      assert.equal((await deliver()).status, 500);
    }
    assert.equal(await paidUntil(payer.officeId), null);
    refusal = 0;
    assert.equal((await deliver()).status, 200);
    assert.ok(await paidUntil(payer.officeId));
  });
});

test('webhook route answers 404 when the token is not configured', async () => {
  const previous = process.env.BILLING_ASAAS_WEBHOOK_TOKEN;
  delete process.env.BILLING_ASAAS_WEBHOOK_TOKEN;
  try {
    const response = await webhookPost(new Request('https://lume.example.test/api/billing/webhook', {
      method: 'POST', headers: { 'asaas-access-token': TOKEN }, body: '{}',
    }));
    assert.equal(response.status, 404);
  } finally {
    if (previous === undefined) delete process.env.BILLING_ASAAS_WEBHOOK_TOKEN; else process.env.BILLING_ASAAS_WEBHOOK_TOKEN = previous;
  }
});

