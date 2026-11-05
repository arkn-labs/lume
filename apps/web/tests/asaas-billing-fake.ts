import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Call } from './asaas-fake';

export type BillingCheckout = {
  id: string; link: string; status: string; externalReference: string; billingTypes: string[]; chargeTypes: string[];
  minutesToExpire: number; callback: { successUrl: string; cancelUrl: string; expiredUrl: string };
  items: { name: string; description: string; quantity: number; value: number }[]; customer?: string;
  subscription?: { cycle: string; nextDueDate: string };
};
export type BillingPayment = {
  id: string; status: string; value: number; customer: string; billingType: string; checkoutSession: string | null;
  subscription: string | null; externalReference: string | null; invoiceUrl: string; transactionReceiptUrl: string | null;
  paymentDate: string | null; confirmedDate: string | null; deleted: boolean;
};
export type BillingSubscription = {
  id: string; status: string; checkoutSession: string; customer: string; value: number; deleted: boolean; dateCreated?: string;
};
export type BillingWebhook = {
  id: string; name: string; url: string; email?: string; enabled: boolean; interrupted: boolean;
  apiVersion: number; authToken: string; sendType: string; events: string[];
};

const visible = (hook: BillingWebhook) => Object.fromEntries(Object.entries(hook).filter(([key]) => key !== 'authToken'));
const error = (status: number, description: string) => Response.json({ errors: [{ description }] }, { status });

/** The Lume Labs account: checkouts create no payment until `pay` or `renew` simulates the payer. */
export function fakeBillingAsaas(apiKey: string) {
  const host = apiKey.startsWith('$aact_prod_') ? 'api.asaas.com' : 'api-sandbox.asaas.com';
  const state = {
    checkouts: [] as BillingCheckout[], payments: [] as BillingPayment[], subscriptions: [] as BillingSubscription[],
    webhooks: [] as BillingWebhook[], customers: [] as string[], calls: [] as Call[],
    next: 'ok' as 'ok' | 'lost' | 'unanswered' | 'reject',
  };
  const payment = (checkout: BillingCheckout, options: { billingType?: 'PIX' | 'CREDIT_CARD'; value?: number; status?: 'CONFIRMED' | 'RECEIVED' }, subscription: string | null) => {
    const customer = checkout.customer ?? `cus_${randomUUID()}`;
    if (!state.customers.includes(customer)) state.customers.push(customer);
    const id = `pay_${randomUUID()}`, status = options.status ?? 'RECEIVED';
    const row: BillingPayment = {
      id, status, value: options.value ?? checkout.items[0].value, customer, billingType: options.billingType ?? 'PIX',
      checkoutSession: checkout.id, subscription, externalReference: checkout.externalReference,
      invoiceUrl: `https://www.asaas.com/i/${id}`, transactionReceiptUrl: `https://www.asaas.com/comprovantes/${id}`,
      paymentDate: status === 'RECEIVED' ? '2026-10-27' : null, confirmedDate: status === 'CONFIRMED' ? '2026-10-27' : null, deleted: false,
    };
    state.payments.push(row);
    return row;
  };
  const handler = async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input)), method = init?.method ?? 'GET';
    const key = new Headers(init?.headers).get('access_token');
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
    state.calls.push({ method, url, key, body });
    assert.equal(init?.redirect, 'manual');
    assert.match(new Headers(init?.headers).get('user-agent') ?? '', /^TensorJud\//);
    if (key !== apiKey || url.host !== host) return error(401, 'Chave inválida');
    const path = url.pathname;
    if (path === '/v3/checkouts' && method === 'POST') {
      const outcome = state.next; state.next = 'ok';
      if (outcome === 'reject') return error(400, 'O checkout foi recusado.');
      if (outcome === 'unanswered') return new Response('upstream', { status: 503 });
      const callback = body?.callback as BillingCheckout['callback'] | undefined;
      if (!callback?.successUrl || !callback.cancelUrl || !callback.expiredUrl) return error(400, 'O campo callback é obrigatório.');
      if (Object.values(callback).some(value => /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/.test(value))) return error(400, 'A URL de callback não pode ser localhost.');
      if ((body?.chargeTypes as string[] | undefined)?.includes('RECURRENT') && !body?.subscription) return error(400, 'O campo subscription é obrigatório.');
      if (typeof body?.customer === 'string' && !state.customers.includes(body.customer)) return error(400, 'O campo customer é inválido.');
      const id = `chk_${randomUUID()}`;
      const checkout = { id, link: `https://www.asaas.com/checkoutSession/show/${id}`, status: 'ACTIVE', ...body } as BillingCheckout;
      state.checkouts.push(checkout);
      return outcome === 'lost' ? new Response('upstream', { status: 502 }) : Response.json({ ...checkout, ignoredFutureField: null });
    }
    if (/^\/v3\/checkouts(?:\/|$)/.test(path) && method === 'GET') return error(404, 'Rota não encontrada.');
    const cancel = /^\/v3\/checkouts\/([^/]+)\/cancel$/.exec(path);
    if (cancel && method === 'POST') {
      const checkout = state.checkouts.find(row => row.id === cancel[1]);
      if (!checkout) return error(404, 'Checkout não encontrado.');
      checkout.status = 'CANCELED';
      return Response.json({ id: checkout.id, status: checkout.status });
    }
    if (path === '/v3/payments' && method === 'GET') {
      const checkoutSession = url.searchParams.get('checkoutSession'), subscription = url.searchParams.get('subscription');
      const offset = Number(url.searchParams.get('offset') ?? 0), limit = Number(url.searchParams.get('limit') ?? 10);
      const filtered = state.payments.filter(row => (!checkoutSession || (row.checkoutSession === checkoutSession && !row.subscription)) && (!subscription || row.subscription === subscription));
      return Response.json({ object: 'list', data: filtered.slice(offset, offset + limit), hasMore: offset + limit < filtered.length, limit, offset, totalCount: filtered.length });
    }
    if (path === '/v3/subscriptions' && method === 'GET') {
      const offset = Number(url.searchParams.get('offset') ?? 0), limit = Number(url.searchParams.get('limit') ?? 10);
      const includeDeleted = url.searchParams.get('includeDeleted') === 'true', deletedOnly = url.searchParams.get('deletedOnly') === 'true';
      const customer = url.searchParams.get('customer'), status = url.searchParams.get('status');
      let filtered = state.subscriptions.filter(row => (deletedOnly ? row.deleted : includeDeleted || !row.deleted)
        && (!customer || row.customer === customer) && (!status || row.status === status));
      if (url.searchParams.get('sort') === 'dateCreated') {
        const direction = url.searchParams.get('order') === 'asc' ? 1 : -1;
        filtered = [...filtered].sort((a, b) => direction * (a.dateCreated ?? '').localeCompare(b.dateCreated ?? ''));
      }
      const data = filtered.slice(offset, offset + limit).map(row => ({ dateCreated: '2026-10-27', ...row }));
      return Response.json({ object: 'list', data, hasMore: offset + limit < filtered.length, limit, offset, totalCount: filtered.length });
    }
    const paymentMatch = /^\/v3\/payments\/([^/]+)(\/refund)?$/.exec(path);
    if (paymentMatch) {
      const row = state.payments.find(payment => payment.id === paymentMatch[1]);
      if (!row) return error(404, 'Cobrança não encontrada.');
      if (paymentMatch[2] && method === 'POST') { row.status = 'REFUNDED'; return Response.json(row); }
      if (!paymentMatch[2] && method === 'GET') return Response.json({ ...row, futureField: null });
    }
    const subscriptionMatch = /^\/v3\/subscriptions\/([^/]+)$/.exec(path);
    if (subscriptionMatch) {
      const row = state.subscriptions.find(subscription => subscription.id === subscriptionMatch[1]);
      if (!row) return error(404, 'Assinatura não encontrada.');
      if (method === 'GET') return Response.json(row);
      if (method === 'DELETE') { row.deleted = true; row.status = 'INACTIVE'; return Response.json({ deleted: true, id: row.id }); }
    }
    if (path === '/v3/webhooks' && method === 'GET') return Response.json({ object: 'list', data: state.webhooks.map(visible), hasMore: false });
    if (path === '/v3/webhooks' && method === 'POST') {
      const hook = { id: `wh_${randomUUID()}`, ...body } as BillingWebhook;
      state.webhooks.push(hook);
      return Response.json(visible(hook));
    }
    const webhookMatch = /^\/v3\/webhooks\/([^/]+)$/.exec(path);
    if (webhookMatch && method === 'PUT') {
      const hook = state.webhooks.find(row => row.id === webhookMatch[1]);
      if (!hook) return error(404, 'Webhook não encontrado.');
      Object.assign(hook, body);
      return Response.json(visible(hook));
    }
    return error(404, 'Rota não simulada');
  };
  return {
    state, handler,
    pay(checkoutId: string, options: { billingType?: 'PIX' | 'CREDIT_CARD'; value?: number; status?: 'CONFIRMED' | 'RECEIVED' } = {}) {
      const checkout = state.checkouts.find(row => row.id === checkoutId);
      assert.ok(checkout, 'Checkout não simulado');
      let subscription: BillingSubscription | undefined;
      if (checkout.chargeTypes.includes('RECURRENT')) {
        const first = payment(checkout, options, null);
        subscription = {
          id: `sub_${randomUUID()}`, status: 'ACTIVE', checkoutSession: checkout.id,
          customer: first.customer, value: first.value, deleted: false, dateCreated: new Date().toISOString().slice(0, 10),
        };
        state.subscriptions.push(subscription); first.subscription = subscription.id;
        return first;
      }
      return payment(checkout, options, null);
    },
    renew(subscriptionId: string, options: { billingType?: 'PIX' | 'CREDIT_CARD'; value?: number; status?: 'CONFIRMED' | 'RECEIVED' } = {}) {
      const subscription = state.subscriptions.find(row => row.id === subscriptionId);
      assert.ok(subscription, 'Assinatura não simulada');
      const checkout = state.checkouts.find(row => row.id === subscription.checkoutSession);
      assert.ok(checkout, 'Checkout da assinatura não simulado');
      return payment({ ...checkout, customer: subscription.customer }, options, subscription.id);
    },
    setPaymentStatus(id: string, status: string) {
      const row = state.payments.find(payment => payment.id === id); assert.ok(row, 'Cobrança não simulada'); row.status = status; return row;
    },
    inactivate(id: string) {
      const row = state.subscriptions.find(subscription => subscription.id === id); assert.ok(row, 'Assinatura não simulada'); row.status = 'INACTIVE'; return row;
    },
  };
}
