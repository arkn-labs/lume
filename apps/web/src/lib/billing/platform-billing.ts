import 'server-only';
import { randomUUID } from 'node:crypto';
import { database, withTransaction } from '../database';
import { assertPlatformAdmin } from '../platform-core';
import { AsaasProviderError } from '../asaas/provider';
import { BillingAsaasError } from './asaas-billing';
import { BillingError, applyPayment, billingOverview, billingSettings, startPlanCheckout, syncPendingCheckouts, type BillingCheckoutRow } from './office-billing';
import { planAccess } from './plan-access';
import { bindAsaasSubscription, markSubscriptionCancelled, subscriptionsForOffice } from './subscriptions';
import { deleteSubscription, getPayment, getSubscription, refundPayment } from './asaas-billing';

export type FinancePayment = BillingCheckoutRow & { officeId: string; officeName: string; actionStatus: string | null; refundable: boolean };
export type FinanceFilters = { sandbox: boolean; days: 30 | 90 | 0; status: string; query: string; officeId?: string; page: number };
const paymentFields = `c.id,c.amount,c.status,c.kind,c.url,c.receipt_url AS "receiptUrl",c.dev_mode AS "devMode",c.created_at AS "createdAt",c.paid_at AS "paidAt",c.period_end AS "periodEnd",c.extra_usage_micro::float8 AS "extraUsageMicro",c.module,c.office_id AS "officeId",o.name AS "officeName",
  (SELECT a.status FROM billing_action a WHERE a.target_id=c.id AND a.action='refund' AND a.status<>'FAILED' LIMIT 1) AS "actionStatus",(c.provider='asaas' AND c.payment_id IS NOT NULL) AS "refundable"`;

export async function platformFinance(filters: FinanceFilters) {
  const { sandbox, days, status, query, officeId = '', page } = filters;
  const period = `(?=0 OR COALESCE(c.paid_at,c.created_at)>=CURRENT_TIMESTAMP-make_interval(days => ?))`;
  const officeFilter = `(?='' OR c.office_id=?) AND (?='' OR o.name ILIKE ?)`;
  const params = [sandbox, days, days, officeId, officeId, query, `%${query}%`];
  const where = `c.dev_mode=? AND ${period} AND ${officeFilter}`;
  const prevSummaryQuery = days > 0
    ? database.prepare(`SELECT COALESCE(sum(c.amount) FILTER(WHERE c.status IN ('PAID','REFUNDED')),0)::float8 AS received,
        COALESCE(sum(c.amount) FILTER(WHERE c.status='REFUNDED'),0)::float8 AS refunded
        FROM billing_checkout c JOIN office o ON o.id=c.office_id
        WHERE c.dev_mode=? AND COALESCE(c.paid_at,c.created_at)>=CURRENT_TIMESTAMP-make_interval(days => ?)
          AND COALESCE(c.paid_at,c.created_at)<CURRENT_TIMESTAMP-make_interval(days => ?) AND ${officeFilter}`)
        .get<{ received: number; refunded: number }>(sandbox, days * 2, days, officeId, officeId, query, `%${query}%`)
    : Promise.resolve(null);
  const [summary, previousSummary, payments, count, recurring] = await Promise.all([
    database.prepare(`SELECT COALESCE(sum(c.amount) FILTER(WHERE c.status IN ('PAID','REFUNDED')),0)::float8 AS received,
      COALESCE(sum(c.amount) FILTER(WHERE c.status='REFUNDED'),0)::float8 AS refunded,
      COALESCE(sum(c.amount) FILTER(WHERE c.status='PENDING'),0)::float8 AS pending
      FROM billing_checkout c JOIN office o ON o.id=c.office_id WHERE ${where}`).get<{ received: number; refunded: number; pending: number }>(...params),
    prevSummaryQuery,
    database.prepare(`SELECT ${paymentFields} FROM billing_checkout c JOIN office o ON o.id=c.office_id WHERE ${where} AND (?='' OR c.status=?)
      ORDER BY c.created_at DESC,c.id LIMIT 25 OFFSET ?`).all<FinancePayment>(...params, status, status, (page - 1) * 25),
    database.prepare(`SELECT count(*)::int AS total FROM billing_checkout c JOIN office o ON o.id=c.office_id WHERE ${where} AND (?='' OR c.status=?)`)
      .get<{ total: number }>(...params, status, status),
    database.prepare(`SELECT count(*)::int AS count,COALESCE(sum(s.amount),0)::float8 AS amount,
      count(*) FILTER(WHERE s.payment_failed)::int AS failing
      FROM billing_subscription s JOIN office o ON o.id=s.office_id
      WHERE s.dev_mode=? AND s.status='ACTIVE' AND (?='' OR s.office_id=?) AND (?='' OR o.name ILIKE ?)`)
      .get<{ count: number; amount: number; failing: number }>(sandbox, officeId, officeId, query, `%${query}%`),
  ]);
  return { summary: summary!, previousSummary, payments, total: count!.total, recurring: recurring!, filters };
}

export async function platformClientBilling(officeId: string, page = 1) {
  const office = await database.prepare('SELECT id,name,created_at AS "createdAt" FROM office WHERE id=?').get<{ id: string; name: string; createdAt: string }>(officeId);
  if (!office) throw new BillingError(404, 'Cliente não encontrado.');
  const [members, overview, access, subscriptions, payments, count, actions] = await Promise.all([
    database.prepare(`SELECT u.id,u.name,u.email FROM office_member m JOIN "user" u ON u.id=m.user_id WHERE m.office_id=? ORDER BY u.name`)
      .all<{ id: string; name: string; email: string }>(officeId),
    billingOverview(officeId), planAccess(officeId, null), subscriptionsForOffice(officeId),
    database.prepare(`SELECT ${paymentFields} FROM billing_checkout c JOIN office o ON o.id=c.office_id WHERE c.office_id=? ORDER BY c.created_at DESC,c.id LIMIT 25 OFFSET ?`).all<FinancePayment>(officeId, (page - 1) * 25),
    database.prepare('SELECT count(*)::int AS total FROM billing_checkout WHERE office_id=?').get<{ total: number }>(officeId),
    database.prepare(`SELECT a.id,a.target_id AS "targetId",a.action,a.status,a.created_at AS "createdAt",u.name AS "actorName" FROM billing_action a LEFT JOIN "user" u ON u.id=a.actor_user_id
      WHERE a.office_id=? ORDER BY a.created_at DESC LIMIT 10`).all<{ id: string; targetId: string; action: string; status: string; createdAt: string; actorName: string | null }>(officeId),
  ]);
  return { office, members, overview, access, subscriptions, payments, total: count!.total, page, actions };
}
export type ClientBilling = Awaited<ReturnType<typeof platformClientBilling>>;

export async function createClientCheckout(actorId: string, officeId: string, memberId: string, recurring: boolean) {
  await assertPlatformAdmin(database,actorId);
  const member = await database.prepare(`SELECT u.id AS "userId",u.name,u.email FROM office_member m JOIN "user" u ON u.id=m.user_id WHERE m.office_id=? AND m.user_id=?`)
    .get<{ userId: string; name: string; email: string }>(officeId,memberId);
  if (!member) throw new BillingError(400, 'Selecione o advogado deste cliente como responsável pela cobrança.');
  if (recurring && !billingSettings().webhookToken) throw new BillingError(503, 'Configure o webhook de assinaturas antes de criar uma assinatura.');
  return startPlanCheckout({ ...member, officeId },{ recurring, actorUserId:actorId });
}

export async function clientBillingAction(actorId: string, officeId: string, targetId: string, action: 'refund' | 'cancel') {
  await assertPlatformAdmin(database,actorId);
  await requestBillingAction(actorId,officeId,targetId,action);
}

type OfficePayer = { officeId: string; userId: string; email: string; name: string };

/** The office's own lawyer, checked again here: the session picked the office, the membership authorizes acting on its plan. */
async function assertOfficeMember(officeId: string, userId: string) {
  if (!await database.prepare('SELECT 1 FROM office_member WHERE office_id=? AND user_id=?').get(officeId,userId))
    throw new BillingError(403, 'Só o advogado responsável pelo escritório pode alterar o plano.');
}

/** The office subscribes itself: a monthly card subscription opened on the Asaas Checkout, as the platform would open it. */
export async function startOfficeSubscription(payer: OfficePayer) {
  await assertOfficeMember(payer.officeId,payer.userId);
  if (!billingSettings().webhookToken) throw new BillingError(503, 'As assinaturas ainda não foram configuradas neste ambiente.');
  return startPlanCheckout(payer,{ recurring:true, actorUserId:payer.userId });
}

/** The office cancels its own active subscription. Months already paid stay until they end. */
export async function cancelOfficeSubscription(officeId: string, userId: string) {
  await assertOfficeMember(officeId,userId);
  const subscription = await database.prepare(`SELECT provider_id AS "providerId" FROM billing_subscription
    WHERE office_id=? AND provider='asaas' AND status='ACTIVE' AND provider_id IS NOT NULL ORDER BY created_at DESC LIMIT 1`).get<{ providerId: string }>(officeId);
  if (!subscription) throw new BillingError(409, 'Não há assinatura ativa para cancelar.');
  await requestBillingAction(userId,officeId,subscription.providerId,'cancel');
}

async function requestBillingAction(actorId: string, officeId: string, targetId: string, action: 'refund' | 'cancel') {
  const operation = await withTransaction(async tx => {
    await tx.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?,0))').get(`billing-action:${action}:${targetId}`);
    const previous = await tx.prepare(`SELECT id,status,dispatched_at AS "dispatchedAt" FROM billing_action WHERE target_id=? AND action=? AND status<>'FAILED'`)
      .get<{ id: string; status: string; dispatchedAt: string | null }>(targetId,action);
    const target = action === 'refund'
      ? await tx.prepare("SELECT id,status,kind,payment_id AS \"paymentId\" FROM billing_checkout WHERE office_id=? AND id=? AND provider='asaas'")
        .get<{ id: string; status: string; kind: string; paymentId: string | null }>(officeId,targetId)
      : await tx.prepare("SELECT provider_id AS id,status,'SUBSCRIPTION' AS kind FROM billing_subscription WHERE office_id=? AND provider_id=? AND provider='asaas'")
        .get<{ id: string; status: string; kind: string }>(officeId,targetId);
    if (!target) throw new BillingError(404, 'Cobrança ou assinatura não encontrada neste cliente.');
    if (previous?.status === 'SUCCEEDED') return null;
    if (previous?.status === 'REQUESTED' && !previous.dispatchedAt) return previous.id;
    if (previous) throw new BillingError(409, 'A operação já foi solicitada. Atualize os pagamentos para conferir a confirmação antes de tentar novamente.');
    if (action === 'refund' && (target.status !== 'PAID' || !('paymentId' in target) || !target.paymentId)) throw new BillingError(409, 'Somente pagamentos confirmados podem ser reembolsados pela API.');
    if (action === 'cancel' && target.status !== 'ACTIVE') throw new BillingError(409, 'Esta assinatura não está ativa.');
    const id = randomUUID();
    await tx.prepare('INSERT INTO billing_action(id,office_id,actor_user_id,target_id,action,status) VALUES(?,?,?,?,?,?)').run(id,officeId,actorId,targetId,action,'REQUESTED');
    await tx.prepare(`INSERT INTO platform_audit_log(id,actor_user_id,office_id,action,details_json) VALUES(?,?,?,?,?)`)
      .run(randomUUID(),actorId,officeId,`billing.${action}_requested`,JSON.stringify({ targetId, operationId:id }));
    return id;
  });
  if (!operation) return;
  await dispatchBillingAction(operation,officeId,targetId,action);
}

function refusedMessage(error: AsaasProviderError, action: 'refund' | 'cancel') {
  if (error.upstream === 403) return new BillingError(503, `O Asaas não permitiu ${action === 'cancel' ? 'cancelar a assinatura' : 'reembolsar o pagamento'} com esta chave. Confira as permissões da chave e os IPs autorizados na conta.`);
  return new BillingError(409, error.message.replace(/^O Asaas recusou a solicitação/, 'O Asaas recusou a operação'));
}

async function dispatchBillingAction(operation: string, officeId: string, targetId: string, action: 'refund' | 'cancel') {
  const claimed = await database.prepare(`UPDATE billing_action SET dispatched_at=CURRENT_TIMESTAMP,status='UNCERTAIN'
    WHERE id=? AND office_id=? AND status='REQUESTED' AND dispatched_at IS NULL`).run(operation,officeId);
  if (!claimed.changes) return;
  let accepted = false;
  try {
    if (action === 'refund') {
      const target = await database.prepare("SELECT payment_id AS \"paymentId\" FROM billing_checkout WHERE id=? AND office_id=? AND provider='asaas'").get<{ paymentId: string | null }>(targetId,officeId);
      if (!target?.paymentId) throw new BillingError(409, 'Este pagamento não tem uma cobrança do Asaas para reembolsar.');
      await refundPayment(target.paymentId);
      accepted = true;
      await applyPayment(await getPayment(target.paymentId));
      const row = await database.prepare('SELECT status FROM billing_checkout WHERE id=? AND office_id=?').get<{ status: string }>(targetId,officeId);
      await database.prepare("UPDATE billing_action SET status=CASE WHEN status='SUCCEEDED' THEN status ELSE ? END WHERE id=?").run(row?.status === 'REFUNDED' ? 'SUCCEEDED' : 'UNCERTAIN',operation);
    } else {
      const result = await deleteSubscription(targetId);
      accepted = true;
      if (result.deleted) await markSubscriptionCancelled(targetId,officeId);
      await database.prepare("UPDATE billing_action SET status=CASE WHEN status='SUCCEEDED' THEN status ELSE ? END WHERE id=?").run(result.deleted ? 'SUCCEEDED' : 'UNCERTAIN',operation);
    }
  } catch (error) {
    const refused = !accepted && error instanceof AsaasProviderError && error.kind === 'rejected';
    await database.prepare("UPDATE billing_action SET status=CASE WHEN status='SUCCEEDED' THEN status ELSE ? END WHERE id=?").run(refused ? 'FAILED' : 'UNCERTAIN',operation);
    if (refused) throw refusedMessage(error,action);
    if (error instanceof BillingError) throw error;
    if (error instanceof BillingAsaasError) throw new BillingError(error.status,error.message);
    if (error instanceof AsaasProviderError && error.kind === 'unauthorized') throw new BillingError(503, error.message);
    throw new BillingError(502, 'A confirmação ainda não chegou. Atualize os pagamentos para consultar o resultado.');
  }
}

export async function refreshClientBilling(actorId: string, officeId: string) {
  await assertPlatformAdmin(database,actorId);
  if (!await database.prepare('SELECT id FROM office WHERE id=?').get(officeId)) throw new BillingError(404,'Cliente não encontrado.');
  await syncPendingCheckouts(officeId);
  const operations = await database.prepare(`SELECT id,target_id AS "targetId",action,dispatched_at AS "dispatchedAt",status FROM billing_action
    WHERE office_id=? AND status IN ('REQUESTED','UNCERTAIN')`).all<{ id: string; targetId: string; action: 'refund' | 'cancel'; dispatchedAt: string | null; status: string }>(officeId);
  for (const operation of operations) {
    try {
      if (operation.status === 'REQUESTED' && !operation.dispatchedAt) {
        await dispatchBillingAction(operation.id,officeId,operation.targetId,operation.action);
        continue;
      }
      if (operation.action === 'refund') {
        const target = await database.prepare("SELECT payment_id AS \"paymentId\" FROM billing_checkout WHERE id=? AND office_id=? AND provider='asaas'").get<{ paymentId: string | null }>(operation.targetId,officeId);
        if (!target?.paymentId) continue;
        await applyPayment(await getPayment(target.paymentId));
        const row = await database.prepare('SELECT status FROM billing_checkout WHERE id=? AND office_id=?').get<{ status: string }>(operation.targetId,officeId);
        if (row?.status === 'REFUNDED') await database.prepare("UPDATE billing_action SET status='SUCCEEDED' WHERE id=?").run(operation.id);
      } else {
        try {
          const subscription = await getSubscription(operation.targetId);
          await bindAsaasSubscription(subscription);
        } catch (error) {
          if (!(error instanceof AsaasProviderError) || error.kind !== 'rejected' || error.upstream !== 404) throw error;
          await markSubscriptionCancelled(operation.targetId,officeId);
        }
        const row = await database.prepare('SELECT status FROM billing_subscription WHERE provider_id=? AND office_id=?').get<{ status: string }>(operation.targetId,officeId);
        if (row?.status === 'CANCELLED') await database.prepare("UPDATE billing_action SET status='SUCCEEDED' WHERE id=?").run(operation.id);
      }
    } catch (error) {
      if (!(error instanceof AsaasProviderError) && !(error instanceof BillingAsaasError) && !(error instanceof BillingError)) throw error;
    }
  }
}
