import './test-setup';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AsaasProviderError, withAsaasTransport } from '../src/lib/asaas/provider';
import * as billing from '../src/lib/billing/asaas-billing';
import { syncBillingWebhook } from '../scripts/billing-webhook';
import { fakeBillingAsaas } from './asaas-billing-fake';

const key = '$aact_hmlg_platform_test';
const token = 't'.repeat(40);
const names = ['BILLING_ASAAS_API_KEY', 'BILLING_ASAAS_WEBHOOK_TOKEN', 'BILLING_ASAAS_RETURN_BASE_URL', 'BILLING_ALLOW_SANDBOX', 'BILLING_ASAAS_WEBHOOK_EMAIL', 'BETTER_AUTH_URL', 'NODE_ENV'] as const;

async function withEnv<T>(values: Partial<Record<typeof names[number], string | undefined>>, action: () => Promise<T> | T) {
  const previous = names.map(name => [name, process.env[name]] as const);
  for (const name of names) {
    if (!(name in values)) continue;
    const value = values[name]; if (value === undefined) delete process.env[name]; else Reflect.set(process.env, name, value);
  }
  try { return await action(); } finally {
    for (const [name, value] of previous) { if (value === undefined) delete process.env[name]; else Reflect.set(process.env, name, value); }
  }
}

const checkoutInput = {
  kind: 'DETACHED' as const, externalReference: 'reservation-1',
  item: { name: 'Plano Lume', description: 'Um mês do plano', valueCents: 19_900 }, minutesToExpire: 60,
  callback: { successUrl: 'https://lume.test/app/plan?ok=1', cancelUrl: 'https://lume.test/app/plan', expiredUrl: 'https://lume.test/app/plan?expired=1' },
};

test('platform Asaas settings detect the key environment, gate sandbox and validate public callbacks', async () => {
  await withEnv({
    BILLING_ASAAS_API_KEY: `  ${key}  `, BILLING_ASAAS_WEBHOOK_TOKEN: 'x'.repeat(31),
    BILLING_ASAAS_RETURN_BASE_URL: 'https://lume.test///', BETTER_AUTH_URL: 'http://localhost:3000', NODE_ENV: 'production',
  }, () => {
    let settings = billing.billingAsaasSettings();
    assert.equal(settings.environment, 'sandbox'); assert.equal(settings.devMode, true); assert.equal(settings.configured, false);
    assert.equal(settings.apiKey, key); assert.equal(settings.webhookToken, null);
    assert.equal(settings.returnBaseUrl, 'https://lume.test'); assert.equal(settings.returnUrlUsable, true);
    process.env.BILLING_ALLOW_SANDBOX = 'true'; process.env.BILLING_ASAAS_WEBHOOK_TOKEN = token;
    settings = billing.billingAsaasSettings(); assert.equal(settings.configured, true); assert.equal(settings.webhookToken, token);
    process.env.BILLING_ASAAS_API_KEY = '$aact_prod_platform'; settings = billing.billingAsaasSettings();
    assert.equal(settings.environment, 'production'); assert.equal(settings.devMode, false); assert.equal(settings.configured, true);
    process.env.BILLING_ASAAS_API_KEY = 'legacy-key'; assert.equal(billing.billingAsaasSettings().configured, false);
    process.env.BILLING_ASAAS_RETURN_BASE_URL = ''; assert.equal(billing.billingAsaasSettings().returnUrlUsable, false);
    process.env.BETTER_AUTH_URL = 'https://127.0.0.1'; assert.equal(billing.billingAsaasSettings().returnUrlUsable, false);
  });
  await withEnv({ BILLING_ASAAS_API_KEY: key, NODE_ENV: 'development', BILLING_ASAAS_WEBHOOK_TOKEN: 'x'.repeat(256) }, () => {
    assert.equal(billing.billingAsaasSettings().configured, true); assert.equal(billing.billingAsaasSettings().webhookToken, null);
  });
  await withEnv({ BILLING_ASAAS_API_KEY: 'legacy-key', NODE_ENV: 'development' }, async () => {
    await assert.rejects(() => billing.getPayment('pay_missing'), { status: 503 });
  });
});

test('platform checkouts send reais, callbacks and monthly recurrence and cannot be queried', async () => {
  const remote = fakeBillingAsaas(key);
  await withEnv({ BILLING_ASAAS_API_KEY: key, NODE_ENV: 'development' }, () => withAsaasTransport(remote.handler, async () => {
    const detached = await billing.createCheckout(checkoutInput);
    assert.equal(detached.status, 'ACTIVE');
    const first = remote.state.calls[0];
    assert.equal(first.method, 'POST'); assert.equal(first.url.pathname, '/v3/checkouts');
    assert.deepEqual(first.body, {
      externalReference: 'reservation-1', billingTypes: ['PIX', 'CREDIT_CARD'], chargeTypes: ['DETACHED'], minutesToExpire: 60,
      callback: checkoutInput.callback, items: [{ name: 'Plano Lume', description: 'Um mês do plano', quantity: 1, value: 199 }],
    });
    assert.equal((await billing.cancelCheckout(detached.id)).status, 'CANCELED');

    await billing.createCheckout({ ...checkoutInput, kind: 'RECURRENT', externalReference: 'reservation-2' });
    const request = remote.state.calls[2].body as { billingTypes: string[]; chargeTypes: string[]; subscription: { cycle: string; nextDueDate: string } };
    assert.deepEqual(request.billingTypes, ['CREDIT_CARD']); assert.deepEqual(request.chargeTypes, ['RECURRENT']);
    assert.equal(request.subscription.cycle, 'MONTHLY'); assert.match(request.subscription.nextDueDate, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    assert.equal(remote.state.checkouts[1].subscription?.cycle, 'MONTHLY');
    const missing = await remote.handler(`https://api-sandbox.asaas.com/v3/checkouts/${remote.state.checkouts[1].id}`, {
      method: 'GET', redirect: 'manual', headers: { access_token: key, 'User-Agent': 'TensorJud/test' },
    });
    assert.equal(missing.status, 404);
    assert.equal(billing.toCents(10.555), 1056);
  }));
});

test('platform checkouts preserve provider rejections and distinguish lost and unanswered creations', async () => {
  const remote = fakeBillingAsaas(key);
  await withEnv({ BILLING_ASAAS_API_KEY: key, NODE_ENV: 'development' }, () => withAsaasTransport(remote.handler, async () => {
    remote.state.next = 'reject';
    await assert.rejects(() => billing.createCheckout(checkoutInput), (error: unknown) => {
      assert.ok(error instanceof AsaasProviderError); assert.equal(error.kind, 'rejected'); assert.equal(error.status, 422); assert.equal(error.upstream, 400);
      assert.match(error.message, /checkout foi recusado/); return true;
    });
    remote.state.next = 'unanswered'; await assert.rejects(() => billing.createCheckout(checkoutInput), { kind: 'unavailable' });
    assert.equal(remote.state.checkouts.length, 0);
    remote.state.next = 'lost'; await assert.rejects(() => billing.createCheckout(checkoutInput), { kind: 'unavailable' });
    assert.equal(remote.state.checkouts.length, 1);
  }));
});

test('platform payments paginate, read, refund and subscriptions delete', async () => {
  const remote = fakeBillingAsaas(key);
  await withEnv({ BILLING_ASAAS_API_KEY: key, NODE_ENV: 'development' }, () => withAsaasTransport(remote.handler, async () => {
    const detached = await billing.createCheckout(checkoutInput);
    for (let index = 0; index < 101; index++) remote.pay(detached.id);
    const payments = await billing.listPayments({ checkoutSession: detached.id });
    assert.equal(payments.length, 101);
    assert.deepEqual(remote.state.calls.filter(call => call.url.pathname === '/v3/payments').map(call => call.url.searchParams.get('offset')), ['0', '100']);
    assert.equal((await billing.getPayment(payments[0].id)).id, payments[0].id);
    assert.equal((await billing.refundPayment(payments[0].id)).status, 'REFUNDED');
    assert.equal(remote.state.calls.at(-1)?.url.pathname, `/v3/payments/${payments[0].id}/refund`);

    const recurrent = await billing.createCheckout({ ...checkoutInput, kind: 'RECURRENT' });
    const paid = remote.pay(recurrent.id, { billingType: 'CREDIT_CARD', status: 'CONFIRMED' });
    assert.ok(paid.subscription); assert.equal(remote.state.subscriptions[0].checkoutSession, recurrent.id);
    const renewed = remote.renew(paid.subscription, { value: 209.9 });
    assert.equal(renewed.subscription, paid.subscription); assert.equal(renewed.value, 209.9);
    assert.equal((await billing.listPayments({ subscription: paid.subscription })).length, 2);
    assert.equal((await billing.getSubscription(paid.subscription)).status, 'ACTIVE');
    remote.inactivate(paid.subscription); assert.equal((await billing.getSubscription(paid.subscription)).status, 'INACTIVE');
    assert.deepEqual(await billing.deleteSubscription(paid.subscription), { deleted: true, id: paid.subscription });
  }));
});

test('findSubscriptionByCheckout pages client-side and stops on an old page', async () => {
  const remote = fakeBillingAsaas(key);
  await withEnv({ BILLING_ASAAS_API_KEY: key, NODE_ENV: 'development' }, () => withAsaasTransport(remote.handler, async () => {
    const sub = (index: number, checkoutSession: string, dateCreated: string) => ({
      id: `sub_${index}`, status: 'ACTIVE', checkoutSession, customer: 'cus_test', value: 199, deleted: false, dateCreated,
    });
    for (let index = 0; index < 101; index++) remote.state.subscriptions.push(sub(index, 'chk_other', '2026-10-27'));
    remote.state.subscriptions.push(sub(101, 'chk_target', '2026-10-27'));
    const found = await billing.findSubscriptionByCheckout('chk_target', new Date('2026-10-27T12:00:00Z'));
    assert.equal(found?.id, 'sub_101');
    const listCalls = () => remote.state.calls.filter(call => call.url.pathname === '/v3/subscriptions');
    assert.deepEqual(listCalls().map(call => call.url.searchParams.get('offset')), ['0', '100']);
    assert.equal(listCalls()[0].url.searchParams.get('includeDeleted'), 'true');
    assert.equal(listCalls()[0].url.searchParams.get('sort'), 'dateCreated');
    // A list filtered by checkoutSession on the server would have hidden this; the fake ignores it.
    assert.equal(await billing.findSubscriptionByCheckout('chk_missing', new Date('2026-10-27T12:00:00Z')), null);
  }));
  const stale = fakeBillingAsaas(key);
  await withEnv({ BILLING_ASAAS_API_KEY: key, NODE_ENV: 'development' }, () => withAsaasTransport(stale.handler, async () => {
    for (let index = 0; index < 150; index++) stale.state.subscriptions.push({
      id: `sub_old_${index}`, status: 'ACTIVE', checkoutSession: 'chk_other', customer: 'cus_test', value: 199, deleted: false, dateCreated: '2026-10-20',
    });
    assert.equal(await billing.findSubscriptionByCheckout('chk_target', new Date('2026-10-27T12:00:00Z')), null);
    assert.equal(stale.state.calls.filter(call => call.url.pathname === '/v3/subscriptions').length, 1, 'an all-old page stops paging despite hasMore');
  }));
});

test('billing webhook registration creates once then updates without exposing its token', async () => {
  const remote = fakeBillingAsaas(key);
  await withEnv({
    BILLING_ASAAS_API_KEY: key, BILLING_ASAAS_WEBHOOK_TOKEN: token, BILLING_ASAAS_WEBHOOK_EMAIL: 'financeiro@lume.test',
    BETTER_AUTH_URL: 'https://lume.test/', NODE_ENV: 'development',
  }, () => withAsaasTransport(remote.handler, async () => {
    const created = await syncBillingWebhook();
    assert.equal(created.action, 'created'); assert.equal(remote.state.webhooks.length, 1);
    const hook = remote.state.webhooks[0];
    assert.equal(hook.name, 'Tensor Jud — Plano'); assert.equal(hook.url, 'https://lume.test/api/billing/webhook');
    assert.equal(hook.authToken, token); assert.equal(hook.apiVersion, 3); assert.equal(hook.sendType, 'SEQUENTIALLY');
    assert.ok(hook.events.includes('CHECKOUT_PAID')); assert.ok(hook.events.includes('SUBSCRIPTION_DELETED'));
    assert.equal(JSON.stringify(created).includes(token), false);
    remote.state.webhooks[0].interrupted = true;
    const updated = await syncBillingWebhook();
    assert.equal(updated.action, 'updated'); assert.equal(updated.webhook.id, hook.id); assert.equal(remote.state.webhooks.length, 1);
    assert.equal(hook.interrupted, false); assert.equal(JSON.stringify(updated).includes(token), false);
  }));
  await withEnv({ BILLING_ASAAS_API_KEY: key, BILLING_ASAAS_WEBHOOK_TOKEN: token, BETTER_AUTH_URL: 'http://localhost:3000', NODE_ENV: 'development' }, async () => {
    await assert.rejects(() => syncBillingWebhook(), /URL HTTPS pública/);
  });
});
