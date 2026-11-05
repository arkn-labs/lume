import 'server-only';
import { randomUUID } from 'node:crypto';
import { PLAN_NAME } from './plan-copy';
import { database as defaultDatabase, withTransaction, type Database, type Transaction } from '../database';
import { AsaasProviderError } from '../asaas/provider';
import {
  BillingAsaasError, billingAsaasSettings, createCheckout, findSubscriptionByCheckout, getPayment, getSubscription, listPayments, toCents,
  type BillingAsaasPayment,
} from './asaas-billing';
import { bindAsaasSubscription, markSubscriptionCancelled } from './subscriptions';
import { postUsage, usageSettings } from './usage';
import { extraUsageMicro, extraUsagePriceCents, type ExtraUsagePercent } from './usage-pricing';
import { moduleLabel, modulePrices } from './modules';
import { appNavigation, isExtraModule, navIsReleased, type ExtraModule } from '../navigation';

/*
 * The office's monthly plan and one-off purchases use Asaas Checkout. A webhook only points to a
 * payment: its value and status are always read back before credit or reversal. Returning to the
 * billing page performs the same reconciliation, including renewals that had no webhook delivery.
 */

export { PLAN_NAME };
const DEFAULT_PRICE = 19_900;
const REUSE_MINUTES = 30;
const CHECKOUT_MINUTES = 60;
const paidStatuses = new Set(['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH']);
const refundedStatuses = new Set(['REFUNDED', 'CHARGEBACK_REQUESTED', 'CHARGEBACK_DISPUTE', 'AWAITING_CHARGEBACK_REVERSAL']);

export type CheckoutStatus = 'PENDING' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'REFUNDED';
export class BillingError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = 'BillingError'; }
}

export function billingSettings() {
  const asaas = billingAsaasSettings();
  const parsed = Number(process.env.BILLING_PLAN_PRICE_CENTS);
  const price = Number.isInteger(parsed) && parsed >= 100 ? parsed : DEFAULT_PRICE;
  return {
    configured: asaas.configured, devMode: asaas.devMode, price,
    appUrl: (process.env.BETTER_AUTH_URL || 'http://localhost:3000').replace(/\/+$/, ''),
    returnBaseUrl: asaas.returnBaseUrl, returnUrlUsable: asaas.returnUrlUsable, webhookToken: asaas.webhookToken,
  };
}

function providerError(error: unknown): never {
  if (error instanceof BillingError) throw error;
  if (error instanceof BillingAsaasError) throw new BillingError(error.status, error.message);
  if (error instanceof AsaasProviderError) throw new BillingError(502, 'Não foi possível abrir o pagamento agora. Tente novamente em instantes.');
  throw error;
}

type Payer = { officeId: string; userId: string; email: string; name: string };
type CheckoutKind = 'ONE_TIME' | 'SUBSCRIPTION' | 'CREDITS' | 'MODULE';
type ProductSpec = { externalId: string; name: string; price: number; description: string };
function productFor(price: number, kind: CheckoutKind, extra: { micro: number; percent: ExtraUsagePercent } | null, module: ExtraModule | null): ProductSpec {
  if (kind === 'MODULE') return { externalId: `lume-modulo-${module}-${price}`, name: `Módulo ${moduleLabel(module!)} do Tensor Jud`, price, description: `Um mês do módulo extra ${moduleLabel(module!)} para o escritório.` };
  if (kind === 'CREDITS') return { externalId: `lume-uso-extra-${extra!.micro}-${price}`, name: 'Uso extra do Tensor Jud', price, description: `Mais ${extra!.percent}% do limite de uso do mês.` };
  const recurring = kind === 'SUBSCRIPTION';
  return { externalId: `lume-${recurring ? 'assinatura' : 'plano'}-mensal-${price}`, name: PLAN_NAME, price,
    description: recurring ? 'Assinatura mensal do Tensor Jud.' : 'Um mês do Tensor Jud para o escritório.' };
}

type CheckoutReservation = { id: string; officeId: string; userId: string | null; actorUserId: string | null; kind: CheckoutKind; amount: number; productId: string | null; state: string; extraUsageMicro: number | null; module: ExtraModule | null };
const creationPending = () => new BillingError(409, 'Uma cobrança está sendo preparada ou aguardando confirmação. Atualize os pagamentos antes de tentar novamente.');
const checkoutFence = (officeId: string) => `billing-checkout:${officeId}`;

async function attachReservedCheckout(reservation: CheckoutReservation, checkout: { id: string; link: string }) {
  if (!reservation.productId) throw new Error('Checkout reservation mismatch');
  await withTransaction(async tx => {
    await tx.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))').get(checkoutFence(reservation.officeId));
    const current = await tx.prepare('SELECT state FROM billing_checkout_reservation WHERE id=? FOR UPDATE').get<{ state: string }>(reservation.id);
    if (current?.state === 'COMPLETED') return;
    if (current?.state !== 'CREATING') throw new Error('Checkout reservation is not dispatched');
    await tx.prepare(`INSERT INTO billing_checkout(id,office_id,user_id,product_id,amount,status,url,dev_mode,kind,extra_usage_micro,module,provider,expires_at)
      VALUES(?,?,?,?,?,'PENDING',?,?,?,?,?, 'asaas',CURRENT_TIMESTAMP + make_interval(mins => ?))`)
      .run(checkout.id,reservation.officeId,reservation.userId,reservation.productId,reservation.amount,checkout.link,billingSettings().devMode,reservation.kind,reservation.extraUsageMicro,reservation.module,CHECKOUT_MINUTES);
    if (reservation.kind === 'SUBSCRIPTION') await tx.prepare(`INSERT INTO billing_subscription(id,checkout_id,office_id,amount,dev_mode,provider) VALUES(?,?,?,?,?,'asaas')`)
      .run(randomUUID(),checkout.id,reservation.officeId,reservation.amount,billingSettings().devMode);
    if (reservation.actorUserId) await tx.prepare(`INSERT INTO platform_audit_log(id,actor_user_id,office_id,action,details_json) VALUES(?,?,?,?,?)`)
      .run(randomUUID(),reservation.actorUserId,reservation.officeId,'billing.checkout_created',JSON.stringify({ checkoutId: checkout.id, kind: reservation.kind, amount: reservation.amount, devMode: billingSettings().devMode }));
    await tx.prepare("UPDATE billing_checkout_reservation SET state='COMPLETED',checkout_id=? WHERE id=?").run(checkout.id,reservation.id);
  });
}

export async function startExtraUsageCheckout(payer: Payer, percent: ExtraUsagePercent) {
  return startPlanCheckout(payer, { extraUsage: percent });
}

export async function startModuleCheckout(payer: Payer, module: string) {
  const item = appNavigation.find(entry => entry.slug === module);
  if (!item || !isExtraModule(module) || !navIsReleased(item)) throw new BillingError(400, 'Escolha um dos módulos extras.');
  const plan = await defaultDatabase.prepare('SELECT paid_until > CURRENT_TIMESTAMP AS active FROM office_billing WHERE office_id = ?').get<{ active: boolean | null }>(payer.officeId);
  if (!plan?.active) throw new BillingError(409, 'Os módulos extras funcionam com o Plano Tensor Jud em dia. Pague um mês do plano antes de contratar um módulo.');
  return startPlanCheckout(payer, { module });
}

export async function startPlanCheckout(payer: Payer, options: { recurring?: boolean; actorUserId?: string; extraUsage?: ExtraUsagePercent; module?: ExtraModule } = {}) {
  const settings = billingSettings();
  if (!settings.configured) throw new BillingError(503, 'Os pagamentos ainda não foram configurados neste ambiente.');
  if (!settings.returnUrlUsable) throw new BillingError(503, 'Configure BILLING_ASAAS_RETURN_BASE_URL com uma URL HTTPS pública para abrir pagamentos neste ambiente.');
  if (options.recurring) await syncPendingCheckouts(payer.officeId);
  const usage = options.extraUsage ? await usageSettings() : null;
  const extra = options.extraUsage && usage ? { percent: options.extraUsage, micro: extraUsageMicro(options.extraUsage, usage) } : null;
  const extraModule = options.module ?? null;
  const modulePrice = extraModule ? (await modulePrices()).find(item => item.module === extraModule)?.priceCents : undefined;
  if (extraModule && !modulePrice) throw new BillingError(400, 'Escolha um dos módulos extras.');
  const price = extra ? extraUsagePriceCents(extra.micro, usage!) : modulePrice ?? settings.price;
  const kind: CheckoutKind = extra ? 'CREDITS' : extraModule ? 'MODULE' : options.recurring ? 'SUBSCRIPTION' : 'ONE_TIME';
  const ownerToken = randomUUID();
  const selected = await withTransaction(async db => {
    await db.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))').get(checkoutFence(payer.officeId));
    if (options.recurring) {
      const existing = await db.prepare(`SELECT s.status, c.url FROM billing_subscription s JOIN billing_checkout c ON c.id=s.checkout_id
        WHERE s.office_id=? AND s.provider='asaas' AND c.provider='asaas' AND s.status IN ('PENDING','ACTIVE')
          AND (s.status='ACTIVE' OR (c.status='PENDING' AND c.expires_at>CURRENT_TIMESTAMP))
        ORDER BY (s.status='ACTIVE') DESC,s.created_at DESC LIMIT 1`).get<{ status: string; url: string }>(payer.officeId);
      if (existing?.status === 'ACTIVE') throw new BillingError(409, 'Este cliente já tem uma assinatura ativa.');
      if (existing) return { url: existing.url };
    }
    await db.prepare("UPDATE billing_checkout_reservation SET state='FAILED' WHERE office_id=? AND state='PREPARING' AND lease_until<CURRENT_TIMESTAMP").run(payer.officeId);
    const gate = await db.prepare(`
      SELECT
        (SELECT url FROM billing_checkout
          WHERE office_id=? AND provider='asaas' AND kind=? AND status='PENDING' AND amount=? AND module IS NOT DISTINCT FROM ?
            AND created_at>CURRENT_TIMESTAMP-make_interval(mins => ?) AND expires_at>CURRENT_TIMESTAMP
          ORDER BY created_at DESC LIMIT 1) AS url,
        EXISTS (SELECT 1 FROM billing_checkout_reservation WHERE office_id=? AND state IN ('PREPARING','CREATING')) AS inflight
    `).get<{ url: string | null; inflight: boolean }>(payer.officeId,kind,price,extraModule,REUSE_MINUTES,payer.officeId);
    if (gate?.url) return { url: gate.url };
    if (gate?.inflight) throw creationPending();
    const id = randomUUID();
    await db.prepare(`INSERT INTO billing_checkout_reservation(id,office_id,user_id,actor_user_id,kind,amount,state,owner_token,lease_until,extra_usage_micro,module)
      VALUES(?,?,?,?,?,?,'PREPARING',?,CURRENT_TIMESTAMP+interval '5 minutes',?,?)`).run(id,payer.officeId,payer.userId,options.actorUserId??null,kind,price,ownerToken,extra?.micro??null,extraModule);
    return { reservation: { id, officeId:payer.officeId, userId:payer.userId, actorUserId:options.actorUserId??null, kind, amount:price, productId:null, state:'PREPARING', extraUsageMicro:extra?.micro??null, module:extraModule } as CheckoutReservation };
  });
  if ('url' in selected) return { url: selected.url! };
  const reservation = selected.reservation;
  let dispatched = false;
  try {
    const product = productFor(price,kind,extra,extraModule);
    reservation.productId = product.externalId;
    const billing = await defaultDatabase.prepare('SELECT asaas_customer_id AS "customerId" FROM office_billing WHERE office_id=?').get<{ customerId: string | null }>(payer.officeId);
    const claimed = await defaultDatabase.prepare(`UPDATE billing_checkout_reservation SET state='CREATING',product_id=?
      WHERE id=? AND owner_token=? AND state='PREPARING' AND lease_until>CURRENT_TIMESTAMP`).run(product.externalId,reservation.id,ownerToken);
    if (!claimed.changes) throw creationPending();
    dispatched = true;
    const checkout = await createCheckout({
      kind: options.recurring ? 'RECURRENT' : 'DETACHED', externalReference: reservation.id,
      item: { name: product.name, description: product.description, valueCents: price }, customer: billing?.customerId ?? undefined,
      minutesToExpire: CHECKOUT_MINUTES,
      callback: { successUrl: `${settings.returnBaseUrl}/app/billing?pagamento=concluido`, cancelUrl: `${settings.returnBaseUrl}/app/billing`, expiredUrl: `${settings.returnBaseUrl}/app/billing` },
    });
    await attachReservedCheckout(reservation,checkout);
    return { url: checkout.link };
  } catch (error) {
    await defaultDatabase.prepare("UPDATE billing_checkout_reservation SET state='FAILED' WHERE id=? AND owner_token=? AND state IN ('PREPARING','CREATING')").run(reservation.id,ownerToken);
    if (dispatched) throw new BillingError(502, 'Não foi possível abrir o pagamento agora. Tente novamente em instantes.');
    providerError(error);
  }
}

export async function credit(tx: Transaction, id: string, receiptUrl: string | null) {
  const row = await tx.prepare('SELECT office_id AS "officeId", status, kind, extra_usage_micro::float8 AS "extraUsageMicro", user_id AS "userId", module FROM billing_checkout WHERE id=? FOR UPDATE')
    .get<{ officeId: string; status: CheckoutStatus; kind: CheckoutKind; extraUsageMicro: number | null; userId: string | null; module: string | null }>(id);
  if (!row || row.status === 'PAID' || row.status === 'REFUNDED') return false;
  if (row.kind === 'MODULE') {
    await tx.prepare(`UPDATE billing_checkout SET status='PAID', paid_at=CURRENT_TIMESTAMP, receipt_url=COALESCE(?,receipt_url) WHERE id=?`).run(receiptUrl,id);
    await tx.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?,0))').get(`module-access:${row.officeId}:${row.module}`);
    await tx.prepare(`
      INSERT INTO office_module_access (id,office_id,module,source,checkout_id,starts_at,ends_at)
      SELECT ?,?,?,'purchase',?,s.start,s.start+interval '1 month'
      FROM (SELECT GREATEST(CURRENT_TIMESTAMP,COALESCE(max(ends_at),CURRENT_TIMESTAMP)) AS start FROM office_module_access
        WHERE office_id=? AND module=? AND source='purchase' AND revoked_at IS NULL) s
      ON CONFLICT (checkout_id) DO NOTHING
    `).run(randomUUID(),row.officeId,row.module,id,row.officeId,row.module);
    return true;
  }
  if (row.kind === 'CREDITS') {
    await tx.prepare(`UPDATE billing_checkout SET status='PAID', paid_at=CURRENT_TIMESTAMP, receipt_url=COALESCE(?,receipt_url) WHERE id=?`).run(receiptUrl,id);
    await postUsage(tx, { officeId:row.officeId, userId:row.userId, kind:'purchase', amount:row.extraUsageMicro!, reference:`purchase:${id}`, description:'Uso extra' });
    return true;
  }
  await tx.prepare('INSERT INTO office_billing (office_id) VALUES (?) ON CONFLICT (office_id) DO NOTHING').run(row.officeId);
  const period = await tx.prepare(`SELECT GREATEST(COALESCE(paid_until,CURRENT_TIMESTAMP),CURRENT_TIMESTAMP) AS start
    FROM office_billing WHERE office_id=? FOR UPDATE`).get<{ start: string }>(row.officeId);
  const billing = await tx.prepare(`UPDATE office_billing SET paid_until=?::timestamptz+interval '1 month',updated_at=CURRENT_TIMESTAMP
    WHERE office_id=? RETURNING paid_until AS "paidUntil"`).get<{ paidUntil: string }>(period!.start,row.officeId);
  await tx.prepare(`UPDATE billing_checkout SET status='PAID',paid_at=CURRENT_TIMESTAMP,receipt_url=COALESCE(?,receipt_url),
    period_end=?::timestamptz,period_start=?::timestamptz WHERE id=?`).run(receiptUrl,billing!.paidUntil,period!.start,id);
  return true;
}

async function refund(tx: Transaction, id: string) {
  const row = await tx.prepare('SELECT office_id AS "officeId",status FROM billing_checkout WHERE id=? FOR UPDATE').get<{ officeId: string; status: CheckoutStatus }>(id);
  if (!row || row.status !== 'PAID') return false;
  const granted = await tx.prepare('SELECT amount::float8 AS amount FROM credit_entry WHERE reference=?').get<{ amount: number }>(`purchase:${id}`);
  if (granted) await postUsage(tx, { officeId:row.officeId, kind:'refund', amount:-granted.amount, reference:`refund:${id}`, description:'Uso extra reembolsado' });
  const month = await tx.prepare(`UPDATE office_module_access SET revoked_at=CURRENT_TIMESTAMP WHERE checkout_id=? AND revoked_at IS NULL
    RETURNING module,starts_at AS "startsAt",ends_at AS "endsAt"`).get<{ module: string; startsAt: string; endsAt: string }>(id);
  if (month) await tx.prepare(`UPDATE office_module_access SET starts_at=starts_at-(?::timestamptz-?::timestamptz),ends_at=ends_at-(?::timestamptz-?::timestamptz)
    WHERE office_id=? AND module=? AND source='purchase' AND revoked_at IS NULL AND starts_at>=?::timestamptz`)
    .run(month.endsAt,month.startsAt,month.endsAt,month.startsAt,row.officeId,month.module,month.endsAt);
  await tx.prepare(`UPDATE office_billing SET paid_until=paid_until-(c.period_end-c.period_start),updated_at=CURRENT_TIMESTAMP
    FROM billing_checkout c WHERE c.id=? AND office_billing.office_id=c.office_id AND c.period_end IS NOT NULL`).run(id);
  await tx.prepare("UPDATE billing_checkout SET status='REFUNDED' WHERE id=?").run(id);
  await tx.prepare("UPDATE billing_action SET status='SUCCEEDED' WHERE target_id=? AND action='refund' AND status IN ('REQUESTED','UNCERTAIN')").run(id);
  return true;
}

type PaymentTarget = { id: string; officeId: string; amount: number; devMode: boolean; status: CheckoutStatus; kind: CheckoutKind; subscriptionId: string | null };
const targetFields = 'id,office_id AS "officeId",amount,dev_mode AS "devMode",status,kind,subscription_id AS "subscriptionId"';

async function renewalTarget(payment: BillingAsaasPayment) {
  if (!payment.subscription) return null;
  return withTransaction(async tx => {
    await tx.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?,0))').get(`subscription:${payment.subscription}`);
    const origin = await tx.prepare(`SELECT c.id,c.office_id AS "officeId",c.product_id AS "productId",c.url,c.dev_mode AS "devMode"
      FROM billing_subscription s JOIN billing_checkout c ON c.id=s.checkout_id
      WHERE s.provider_id=? AND s.provider='asaas' AND c.provider='asaas'`).get<{ id: string; officeId: string; productId: string; url: string; devMode: boolean }>(payment.subscription);
    if (!origin) return null;
    await tx.prepare(`INSERT INTO billing_checkout(id,office_id,product_id,amount,status,url,dev_mode,kind,provider,subscription_checkout_id,subscription_id,payment_id)
      VALUES(?,?,?,?,'PENDING',?,?,'SUBSCRIPTION','asaas',?,?,?) ON CONFLICT DO NOTHING`)
      .run(payment.id,origin.officeId,origin.productId,toCents(payment.value),payment.invoiceUrl??origin.url,origin.devMode,origin.id,payment.subscription,payment.id);
    return tx.prepare(`SELECT ${targetFields} FROM billing_checkout WHERE provider='asaas' AND payment_id=?`).get<PaymentTarget>(payment.id);
  });
}

/** Applies only a payment read from Asaas, never a webhook's financial fields. */
export async function applyPayment(payment: BillingAsaasPayment, db: Database = defaultDatabase): Promise<'applied' | 'ignored'> {
  let target = await db.prepare(`SELECT ${targetFields} FROM billing_checkout
    WHERE provider='asaas' AND (payment_id=? OR (payment_id IS NULL AND id=?)) ORDER BY (payment_id=?) DESC LIMIT 1`)
    .get<PaymentTarget>(payment.id,payment.checkoutSession??'',payment.id);
  target ??= await renewalTarget(payment) ?? undefined;
  if (!target) return 'ignored';
  const settings = billingSettings();
  if (!settings.configured || target.devMode !== settings.devMode || toCents(payment.value) !== target.amount) {
    if (settings.configured) console.error('[billing] cobrança divergente', target.id, payment.id, target.devMode, settings.devMode, toCents(payment.value), target.amount);
    return 'ignored';
  }
  if (paidStatuses.has(payment.status) && payment.subscription && target.kind === 'SUBSCRIPTION' && !target.subscriptionId) {
    // Binding is reconciliation, not credit: a refused read must not block a confirmed payment.
    try {
      await bindAsaasSubscription(await getSubscription(payment.subscription));
      target = await db.prepare(`SELECT ${targetFields} FROM billing_checkout WHERE id=?`).get<PaymentTarget>(target.id) ?? target;
    } catch (error) { if (!(error instanceof AsaasProviderError) || error.kind !== 'rejected') throw error; }
  }
  if (target.subscriptionId && payment.subscription && target.subscriptionId !== payment.subscription) {
    console.error('[billing] assinatura divergente', target.id, payment.id);
    return 'ignored';
  }
  if (paidStatuses.has(payment.status)) {
    const credited = await withTransaction(async tx => {
      await tx.prepare('UPDATE billing_checkout SET payment_id=?,customer_id=?,receipt_url=COALESCE(?,receipt_url) WHERE id=?')
        .run(payment.id,payment.customer,payment.transactionReceiptUrl??payment.invoiceUrl??null,target!.id);
      await tx.prepare(`INSERT INTO office_billing(office_id,asaas_customer_id) VALUES(?,?)
        ON CONFLICT(office_id) DO UPDATE SET asaas_customer_id=COALESCE(office_billing.asaas_customer_id,EXCLUDED.asaas_customer_id),updated_at=CURRENT_TIMESTAMP`)
        .run(target!.officeId,payment.customer);
      const applied = await credit(tx,target!.id,payment.transactionReceiptUrl??payment.invoiceUrl??null);
      if (payment.subscription) await tx.prepare('UPDATE billing_subscription SET payment_failed=false WHERE provider_id=? AND office_id=?').run(payment.subscription,target!.officeId);
      return applied;
    });
    return credited ? 'applied' : 'ignored';
  }
  if (refundedStatuses.has(payment.status) || ((payment.status === 'PENDING' || payment.status === 'OVERDUE') && target.status === 'PAID')) {
    return await withTransaction(tx => refund(tx,target!.id)) ? 'applied' : 'ignored';
  }
  if (payment.status === 'OVERDUE' && payment.subscription) {
    const changed = await db.prepare('UPDATE billing_subscription SET payment_failed=true WHERE provider_id=? AND office_id=?').run(payment.subscription,target.officeId);
    return changed.changes ? 'applied' : 'ignored';
  }
  return 'ignored';
}

async function settleCheckoutPayments(checkoutId: string, kind: CheckoutKind, createdAt: Date | string, db: Database = defaultDatabase): Promise<'applied' | 'ignored'> {
  let outcome: 'applied' | 'ignored' = 'ignored';
  const payments = await listPayments({ checkoutSession: checkoutId });
  for (const payment of payments) if (await applyPayment(payment, db) === 'applied') outcome = 'applied';
  if (kind !== 'SUBSCRIPTION' || payments.some(payment => paidStatuses.has(payment.status))) return outcome;
  const subscription = await findSubscriptionByCheckout(checkoutId, new Date(createdAt));
  if (!subscription) return outcome;
  await bindAsaasSubscription(subscription);
  for (const payment of await listPayments({ subscription: subscription.id })) if (await applyPayment(payment, db) === 'applied') outcome = 'applied';
  return outcome;
}

export async function syncPendingCheckouts(officeId: string, db: Database = defaultDatabase) {
  const pending = await db.prepare(`SELECT id,kind,created_at AS "createdAt" FROM billing_checkout WHERE office_id=? AND provider='asaas' AND status='PENDING' AND payment_id IS NULL ORDER BY created_at`).all<{ id: string; kind: CheckoutKind; createdAt: string }>(officeId);
  for (const row of pending) {
    const id = row.id;
    try {
      await settleCheckoutPayments(id, row.kind, row.createdAt, db);
      await withTransaction(async tx => {
        const expired = await tx.prepare(`UPDATE billing_checkout SET status='EXPIRED' WHERE id=? AND office_id=? AND provider='asaas' AND status='PENDING' AND expires_at<CURRENT_TIMESTAMP RETURNING id`).get(id,officeId);
        if (expired) await tx.prepare("UPDATE billing_subscription SET status='EXPIRED' WHERE checkout_id=? AND office_id=? AND status='PENDING'").run(id,officeId);
      });
    } catch (error) {
      if (!(error instanceof AsaasProviderError) && !(error instanceof BillingAsaasError)) throw error;
    }
  }
  const subscriptions = await db.prepare(`SELECT provider_id AS "providerId" FROM billing_subscription WHERE office_id=? AND provider='asaas' AND provider_id IS NOT NULL`).all<{ providerId: string }>(officeId);
  for (const { providerId } of subscriptions) {
    try {
      for (const payment of await listPayments({ subscription: providerId })) await applyPayment(payment,db);
      const subscription = await getSubscription(providerId);
      await bindAsaasSubscription(subscription);
    } catch (error) {
      if (error instanceof AsaasProviderError && error.kind === 'rejected' && error.upstream === 404) await markSubscriptionCancelled(providerId,officeId);
      else if (!(error instanceof AsaasProviderError) && !(error instanceof BillingAsaasError)) throw error;
    }
  }
}

export type WebhookPayload = { id?: unknown; event?: unknown; payment?: { id?: unknown }; checkout?: { id?: unknown }; subscription?: { id?: unknown } };
const providerMissing = (error: unknown) => error instanceof AsaasProviderError && error.kind === 'rejected' && error.upstream === 404;

export async function handleBillingWebhook(payload: WebhookPayload, db: Database = defaultDatabase): Promise<'applied' | 'ignored' | 'duplicate'> {
  const eventId = typeof payload.id === 'string' ? payload.id : null;
  const event = typeof payload.event === 'string' ? payload.event : '';
  if (eventId && await db.prepare('SELECT 1 FROM billing_event WHERE id=?').get(eventId)) return 'duplicate';
  let outcome: 'applied' | 'ignored' = 'ignored';
  if (event.startsWith('PAYMENT_') && typeof payload.payment?.id === 'string') {
    try {
      const payment = await getPayment(payload.payment.id);
      outcome = await applyPayment(payment,db);
    } catch (error) { if (!providerMissing(error)) throw error; }
  } else if (event === 'CHECKOUT_PAID' && typeof payload.checkout?.id === 'string') {
    const checkoutId = payload.checkout.id;
    const checkout = await db.prepare('SELECT kind,created_at AS "createdAt" FROM billing_checkout WHERE id=? AND provider=\'asaas\'').get<{ kind: CheckoutKind; createdAt: string }>(checkoutId);
    if (checkout) outcome = await settleCheckoutPayments(checkoutId, checkout.kind, checkout.createdAt, db);
  } else if ((event === 'CHECKOUT_EXPIRED' || event === 'CHECKOUT_CANCELED') && typeof payload.checkout?.id === 'string') {
    const checkoutId = payload.checkout.id;
    const checkout = await db.prepare('SELECT kind,created_at AS "createdAt" FROM billing_checkout WHERE id=? AND provider=\'asaas\' AND status=\'PENDING\'').get<{ kind: CheckoutKind; createdAt: string }>(checkoutId);
    if (checkout) {
      await settleCheckoutPayments(checkoutId, checkout.kind, checkout.createdAt, db);
      const status = event === 'CHECKOUT_EXPIRED' ? 'EXPIRED' : 'CANCELLED';
      outcome = await withTransaction(async tx => {
        const changed = await tx.prepare("UPDATE billing_checkout SET status=? WHERE id=? AND provider='asaas' AND status='PENDING'").run(status,checkoutId);
        if (changed.changes) await tx.prepare('UPDATE billing_subscription SET status=? WHERE checkout_id=? AND status=\'PENDING\'').run(status,checkoutId);
        return changed.changes ? 'applied' as const : 'ignored' as const;
      });
    }
  } else if (event.startsWith('SUBSCRIPTION_') && typeof payload.subscription?.id === 'string') {
    const providerId = payload.subscription.id;
    try {
      const subscription = await getSubscription(providerId);
      outcome = await bindAsaasSubscription(subscription) ? 'applied' : 'ignored';
    } catch (error) {
      if (!providerMissing(error)) throw error;
      if (event === 'SUBSCRIPTION_DELETED') outcome = await markSubscriptionCancelled(providerId) ? 'applied' : 'ignored';
    }
  }
  if (eventId) await db.prepare('INSERT INTO billing_event(id,event) VALUES(?,?) ON CONFLICT(id) DO NOTHING').run(eventId,event||'unknown');
  return outcome;
}

export type BillingCheckoutRow = {
  id: string; amount: number; status: CheckoutStatus; createdAt: string; paidAt: string | null;
  receiptUrl: string | null; url: string; periodEnd: string | null; kind: CheckoutKind; devMode: boolean; extraUsageMicro: number | null; module: ExtraModule | null;
};

export async function billingOverview(officeId: string, db: Database = defaultDatabase) {
  const { configured, price } = billingSettings();
  const [billing, checkouts] = await Promise.all([
    db.prepare('SELECT paid_until AS "paidUntil" FROM office_billing WHERE office_id=?').get<{ paidUntil: string | null }>(officeId),
    db.prepare(`SELECT id,amount,status,created_at AS "createdAt",paid_at AS "paidAt",receipt_url AS "receiptUrl",url,period_end AS "periodEnd",kind,dev_mode AS "devMode",extra_usage_micro::float8 AS "extraUsageMicro",module
      FROM billing_checkout WHERE office_id=? ORDER BY created_at DESC LIMIT 12`).all<BillingCheckoutRow>(officeId),
  ]);
  const paidUntil = billing?.paidUntil ?? null;
  return { configured, price, paidUntil, active:Boolean(paidUntil && new Date(paidUntil)>new Date()), checkouts };
}
