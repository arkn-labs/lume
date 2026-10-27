import 'server-only';
import { randomUUID } from 'node:crypto';
import { database, withTransaction } from '../database';
import { billingAsaasSettings, type BillingAsaasSubscription } from './asaas-billing';

export type SubscriptionView = {
  id: string; checkoutId: string; officeId: string; providerId: string | null;
  status: string; amount: number; devMode: boolean; paymentFailed: boolean;
};
const selection = `id,checkout_id AS "checkoutId",office_id AS "officeId",provider_id AS "providerId",status,amount,dev_mode AS "devMode",payment_failed AS "paymentFailed"`;

export async function subscriptionsForOffice(officeId: string) {
  return database.prepare(`SELECT ${selection} FROM billing_subscription WHERE office_id=? ORDER BY created_at DESC`).all<SubscriptionView>(officeId);
}

const cancelled = (provider: BillingAsaasSubscription) => Boolean(provider.deleted) || ['INACTIVE','EXPIRED'].includes(provider.status);

/** Binds only through the checkout Lume created, and never reactivates a cancelled local row. */
export async function bindAsaasSubscription(provider: BillingAsaasSubscription) {
  const settings = billingAsaasSettings();
  return withTransaction(async tx => {
    await tx.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?,0))').get(`subscription:${provider.id}`);
    const original = await tx.prepare(`SELECT office_id AS "officeId",amount,dev_mode AS "devMode" FROM billing_checkout
      WHERE id=? AND provider='asaas' AND kind='SUBSCRIPTION'`).get<{ officeId: string; amount: number; devMode: boolean }>(provider.checkoutSession);
    if (!settings.configured || !original || original.devMode !== settings.devMode) return null;
    let row = await tx.prepare(`SELECT ${selection} FROM billing_subscription WHERE provider='asaas' AND provider_id=? FOR UPDATE`).get<SubscriptionView>(provider.id);
    if (row && row.checkoutId !== provider.checkoutSession) throw new Error('Subscription checkout mismatch');
    if (!row) {
      const pending = await tx.prepare("SELECT id FROM billing_subscription WHERE provider='asaas' AND checkout_id=? AND provider_id IS NULL FOR UPDATE").get<{ id: string }>(provider.checkoutSession);
      if (pending) await tx.prepare('UPDATE billing_subscription SET provider_id=? WHERE id=?').run(provider.id,pending.id);
      else await tx.prepare(`INSERT INTO billing_subscription(id,checkout_id,office_id,provider_id,amount,dev_mode,provider)
        VALUES(?,?,?,?,?,?, 'asaas')`).run(randomUUID(),provider.checkoutSession,original.officeId,provider.id,original.amount,original.devMode);
      row = await tx.prepare(`SELECT ${selection} FROM billing_subscription WHERE provider='asaas' AND provider_id=?`).get<SubscriptionView>(provider.id);
    }
    const status = cancelled(provider) ? 'CANCELLED' : provider.status === 'ACTIVE' ? 'ACTIVE' : row!.status;
    await tx.prepare(`UPDATE billing_subscription SET status=CASE WHEN status='CANCELLED' THEN 'CANCELLED' ELSE ? END WHERE id=?`).run(status,row!.id);
    await tx.prepare('UPDATE billing_checkout SET subscription_id=COALESCE(subscription_id,?) WHERE id=?').run(provider.id,provider.checkoutSession);
    if (status === 'CANCELLED') await tx.prepare("UPDATE billing_action SET status='SUCCEEDED' WHERE target_id=? AND action='cancel' AND status IN ('REQUESTED','UNCERTAIN')").run(provider.id);
    return row!;
  });
}

export async function markSubscriptionCancelled(providerId: string, officeId?: string) {
  return withTransaction(async tx => {
    const changed = await tx.prepare(`UPDATE billing_subscription SET status='CANCELLED'
      WHERE provider='asaas' AND provider_id=? AND (?::text IS NULL OR office_id=?::text) AND status<>'CANCELLED'`).run(providerId,officeId??null,officeId??null);
    await tx.prepare("UPDATE billing_action SET status='SUCCEEDED' WHERE target_id=? AND action='cancel' AND status IN ('REQUESTED','UNCERTAIN')").run(providerId);
    return changed.changes > 0;
  });
}

