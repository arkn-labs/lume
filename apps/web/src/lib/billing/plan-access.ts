import 'server-only';
import { database, type Transaction } from '../database';
import { ApiError } from '../api-error';
import { isPlatformAdmin } from '../platform-core';
import { PLAN_NAME, TRIAL_DAYS } from './plan-copy';

/*
 * The office works while a month of the plan is paid or during its free trial. A new office's trial
 * is its first TRIAL_DAYS days; offices that existed before the rule have `trial_ends_at` instead
 * (migration 0137). Outside both, only what is needed to pay or to take the office's data out stays
 * open. Platform administrators are exempt, as they are from the usage limit.
 */

export { TRIAL_DAYS };

export type PlanState = 'paid' | 'trial' | 'expired';
export type PlanAccess = { state: PlanState; paidUntil: string | null; trialEndsAt: string; exempt: boolean };

export async function planAccess(officeId: string, userId: string | null, db: Pick<Transaction, 'prepare'> = database): Promise<PlanAccess> {
  const [row, exempt] = await Promise.all([
    db.prepare(`SELECT b.paid_until AS "paidUntil",
        COALESCE(b.trial_ends_at, o.created_at + make_interval(days => ?)) AS "trialEndsAt",
        COALESCE(b.paid_until > CURRENT_TIMESTAMP, false) AS paid,
        COALESCE(b.trial_ends_at, o.created_at + make_interval(days => ?)) > CURRENT_TIMESTAMP AS trial
      FROM office o LEFT JOIN office_billing b ON b.office_id = o.id WHERE o.id = ?`)
      .get<{ paidUntil: string | null; trialEndsAt: string; paid: boolean; trial: boolean }>(TRIAL_DAYS, TRIAL_DAYS, officeId),
    userId ? isPlatformAdmin(db, userId) : Promise.resolve(false),
  ]);
  if (!row) throw new ApiError(404, 'Escritório não encontrado.');
  const state: PlanState = row.paid ? 'paid' : row.trial ? 'trial' : 'expired';
  return { state, exempt, paidUntil: row.paidUntil && new Date(row.paidUntil).toISOString(), trialEndsAt: new Date(row.trialEndsAt).toISOString() };
}

export const planOpen = (access: PlanAccess) => access.exempt || access.state !== 'expired';

/**
 * What stays open with the plan closed: the plan itself and its payments, the account (profile,
 * sessions, terms, onboarding) and the office's way out (export and deletion).
 */
const OPEN_WHEN_EXPIRED = ['/api/billing/', '/api/onboarding', '/api/legal/', '/api/session/', '/api/profile', '/api/office/export', '/api/office/deletion', '/api/office/audit/export'];

export function openWhenExpired(pathname: string) {
  return OPEN_WHEN_EXPIRED.some(prefix => prefix.endsWith('/') ? pathname.startsWith(prefix) : pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export class PlanRequiredError extends ApiError {
  constructor(access: PlanAccess) {
    super(402, access.paidUntil
      ? `O ${PLAN_NAME} venceu. Assine ou pague um mês em Plano para voltar a usar a Justisia.`
      : `O teste grátis terminou. Assine o ${PLAN_NAME} em Plano para continuar usando a Justisia.`);
    this.name = 'PlanRequiredError';
  }
}

/** Refuses an office request while the plan is closed, except on the paths that stay open. */
export async function assertPlanAccess(officeId: string, userId: string, pathname: string | null) {
  if (pathname && openWhenExpired(pathname)) return;
  const access = await planAccess(officeId, userId);
  if (!planOpen(access)) throw new PlanRequiredError(access);
}
