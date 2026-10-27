import 'server-only';
import { z } from 'zod';
import { asaasRequest } from '../asaas/provider';
import type { AsaasEnvironment } from '../asaas/contracts';

const id = z.string().min(1).max(100);
const checkoutSchema = z.object({ id, link: z.string().min(1).max(1_000), status: z.string().min(1).max(60) });
const paymentSchema = z.object({
  id, status: z.string().min(1).max(60), value: z.number().nonnegative(), customer: id, billingType: z.string().min(1).max(40),
  checkoutSession: id.nullish(), subscription: id.nullish(), externalReference: z.string().max(200).nullish(),
  invoiceUrl: z.string().max(1_000).nullish(), transactionReceiptUrl: z.string().max(1_000).nullish(),
  paymentDate: z.string().max(40).nullish(), confirmedDate: z.string().max(40).nullish(), deleted: z.boolean().nullish(),
});
const subscriptionSchema = z.object({
  id, status: z.string().min(1).max(60), checkoutSession: id.nullish(), customer: id,
  value: z.number().nonnegative(), deleted: z.boolean().nullish(),
});
const subscriptionListSchema = z.object({
  data: z.array(subscriptionSchema.extend({ dateCreated: z.string().max(40).nullish() })), hasMore: z.boolean(),
});
const webhookSchema = z.object({
  id, name: z.string().min(1).max(200), url: z.string().min(1).max(1_000), email: z.string().max(320).nullish(),
  enabled: z.boolean(), interrupted: z.boolean(), sendType: z.string().min(1).max(40), events: z.array(z.string().max(80)),
});
const deletedSchema = z.object({ deleted: z.boolean(), id });
const paymentListSchema = z.object({ data: z.array(paymentSchema), hasMore: z.boolean() });

export type BillingAsaasPayment = z.infer<typeof paymentSchema>;
export type BillingAsaasSubscription = z.infer<typeof subscriptionSchema>;
export type BillingAsaasWebhook = z.infer<typeof webhookSchema>;
export type BillingAsaasWebhookInput = {
  name: string; url: string; email?: string; enabled: boolean; interrupted: boolean; apiVersion: 3;
  authToken: string; sendType: 'SEQUENTIALLY'; events: string[];
};

export class BillingAsaasError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = 'BillingAsaasError'; }
}

function usableReturnUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname);
  } catch { return false; }
}

export function billingAsaasSettings() {
  const apiKey = (process.env.BILLING_ASAAS_API_KEY ?? '').trim();
  const environment: AsaasEnvironment | null = apiKey.startsWith('$aact_prod_') ? 'production' : apiKey.startsWith('$aact_hmlg_') ? 'sandbox' : null;
  const token = process.env.BILLING_ASAAS_WEBHOOK_TOKEN ?? '';
  const returnBaseUrl = ((process.env.BILLING_ASAAS_RETURN_BASE_URL ?? '').trim() || (process.env.BETTER_AUTH_URL ?? '').trim()).replace(/\/+$/, '');
  return {
    configured: environment !== null && !(process.env.NODE_ENV === 'production' && environment === 'sandbox' && process.env.BILLING_ALLOW_SANDBOX !== 'true'),
    environment, devMode: environment === 'sandbox', apiKey, webhookToken: token.length >= 32 && token.length <= 255 ? token : null,
    returnBaseUrl, returnUrlUsable: usableReturnUrl(returnBaseUrl),
  };
}

async function request<T extends z.ZodType>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, schema: T, body?: unknown): Promise<z.output<T>> {
  const settings = billingAsaasSettings();
  if (!settings.configured || !settings.environment) throw new BillingAsaasError(503, 'Os pagamentos ainda não foram configurados neste ambiente.');
  return asaasRequest(settings.environment, settings.apiKey, method, path, schema, body);
}

function nowInSaoPaulo() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(row => row.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')} ${part('hour')}:${part('minute')}:${part('second')}`;
}

export const toCents = (value: number) => Math.round(value * 100);

export async function createCheckout(input: {
  kind: 'DETACHED' | 'RECURRENT'; externalReference: string;
  item: { name: string; description: string; valueCents: number }; customer?: string; minutesToExpire: number;
  callback: { successUrl: string; cancelUrl: string; expiredUrl: string }; nextDueDate?: string;
}) {
  return request('POST', '/checkouts', checkoutSchema, {
    externalReference: input.externalReference,
    billingTypes: input.kind === 'DETACHED' ? ['PIX', 'CREDIT_CARD'] : ['CREDIT_CARD'],
    chargeTypes: [input.kind], minutesToExpire: input.minutesToExpire, callback: input.callback,
    items: [{ name: input.item.name, description: input.item.description, quantity: 1, value: input.item.valueCents / 100 }],
    ...(input.customer ? { customer: input.customer } : {}),
    ...(input.kind === 'RECURRENT' ? { subscription: { cycle: 'MONTHLY', nextDueDate: input.nextDueDate ?? nowInSaoPaulo() } } : {}),
  });
}

export const cancelCheckout = (id: string) => request('POST', `/checkouts/${encodeURIComponent(id)}/cancel`, checkoutSchema.pick({ id: true, status: true }));

export async function listPayments(filter: { checkoutSession: string } | { subscription: string }) {
  const payments: BillingAsaasPayment[] = [];
  let offset = 0;
  while (true) {
    const query = new URLSearchParams({ ...filter, limit: '100', offset: String(offset) });
    const page = await request('GET', `/payments?${query}`, paymentListSchema);
    payments.push(...page.data);
    if (!page.hasMore || page.data.length === 0) return payments;
    offset += page.data.length;
  }
}

export async function findSubscriptionByCheckout(checkoutId: string, createdSince: Date) {
  const day = createdSince.toISOString().slice(0, 10);
  const cutoff = new Date(`${day}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - 1);
  const cutoffDay = cutoff.toISOString().slice(0, 10);
  let offset = 0;
  for (let page = 0; page < 10; page++) {
    const query = new URLSearchParams({ includeDeleted: 'true', limit: '100', offset: String(offset), order: 'desc', sort: 'dateCreated' });
    const result = await request('GET', `/subscriptions?${query}`, subscriptionListSchema);
    const found = result.data.find(row => row.checkoutSession === checkoutId);
    if (found) return found;
    if (!result.hasMore || result.data.length === 0) return null;
    if (result.data.every(row => row.dateCreated && row.dateCreated.slice(0, 10) < cutoffDay)) return null;
    offset += result.data.length;
  }
  return null;
}

export const getPayment = (id: string) => request('GET', `/payments/${encodeURIComponent(id)}`, paymentSchema);
export const refundPayment = (id: string) => request('POST', `/payments/${encodeURIComponent(id)}/refund`, paymentSchema, {});
export const getSubscription = (id: string) => request('GET', `/subscriptions/${encodeURIComponent(id)}`, subscriptionSchema);
export const deleteSubscription = (id: string) => request('DELETE', `/subscriptions/${encodeURIComponent(id)}`, deletedSchema);
export const listWebhooks = () => request('GET', '/webhooks?limit=100', z.object({ data: z.array(webhookSchema) }));
export const createWebhook = (input: BillingAsaasWebhookInput) => request('POST', '/webhooks', webhookSchema, input);
export const updateWebhook = (id: string, input: BillingAsaasWebhookInput) => request('PUT', `/webhooks/${encodeURIComponent(id)}`, webhookSchema, input);

export const BILLING_ASAAS_WEBHOOK_EVENTS = [
  'CHECKOUT_PAID', 'CHECKOUT_EXPIRED', 'CHECKOUT_CANCELED',
  'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_OVERDUE', 'PAYMENT_REFUNDED', 'PAYMENT_PARTIALLY_REFUNDED',
  'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE', 'PAYMENT_RECEIVED_IN_CASH_UNDONE', 'PAYMENT_DELETED', 'PAYMENT_RESTORED',
  'SUBSCRIPTION_CREATED', 'SUBSCRIPTION_UPDATED', 'SUBSCRIPTION_INACTIVATED', 'SUBSCRIPTION_DELETED',
] as const;
