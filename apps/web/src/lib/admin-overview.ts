import 'server-only';
import type { Database } from './database';
import { assignmentOverview } from './ai-assignments-core';
import { AI_TASK_DEFINITIONS, type AiTaskKey } from './ai-tasks';
import { TRIAL_DAYS, type PlanState } from './billing/plan-access';
import { usageSettings } from './billing/usage';

/** Tasks kept only for historical usage labels, not executed at runtime. */
export const LEGACY_AI_TASKS: ReadonlySet<AiTaskKey> = new Set(['classification.injection_guard']);

export type PlatformClientRow = {
  id: string;
  name: string;
  createdAt: string;
  ownerName: string | null;
  ownerEmail: string | null;
  planState: PlanState;
  paidUntil: string | null;
  trialEndsAt: string;
  activeSubscription: boolean;
  paymentFailed: boolean;
  windowKind: 'plan' | 'trial';
  windowEnd: string | null;
  usedMicro: number;
  extraMicro: number;
  limitMicro: number;
  limitShare: number;
  cost30dUsd: number;
  calls30d: number;
  lastUsedAt: string | null;
};

type RawClientRow = {
  id: string;
  name: string;
  createdAt: string;
  ownerName: string | null;
  ownerEmail: string | null;
  paidUntil: string | null;
  trialEndsAt: string;
  paid: boolean;
  trial: boolean;
  activeSubscription: boolean;
  paymentFailed: boolean;
  windowKind: 'plan' | 'trial';
  windowEnd: string | null;
  usedMicro: number;
  extraMicro: number;
  cost30dUsd: number;
  calls30d: number;
  lastUsedAt: string | null;
};

/**
 * Every client office with its owner, plan/trial status, current usage window share, 30-day AI cost
 * and last activity. Runs in one SQL query + usageSettings(), avoiding per-office N+1 queries.
 */
export async function listPlatformClients(db: Database): Promise<{ clients: PlatformClientRow[]; usdBrl: number; planUsageMicro: number }> {
  const settings = await usageSettings(db);
  const rows = await db.prepare(`
    SELECT
      o.id,
      o.name,
      o.created_at AS "createdAt",
      u.name AS "ownerName",
      u.email AS "ownerEmail",
      b.paid_until AS "paidUntil",
      COALESCE(b.trial_ends_at, o.created_at + make_interval(days => ?)) AS "trialEndsAt",
      COALESCE(b.paid_until > CURRENT_TIMESTAMP, false) AS paid,
      COALESCE(b.trial_ends_at, o.created_at + make_interval(days => ?)) > CURRENT_TIMESTAMP AS trial,
      COALESCE(sub.active, false) AS "activeSubscription",
      COALESCE(sub.payment_failed, false) AS "paymentFailed",
      CASE WHEN win.period_start IS NOT NULL THEN 'plan' ELSE 'trial' END AS "windowKind",
      win.period_end AS "windowEnd",
      COALESCE(ce.used_micro, 0)::float8 AS "usedMicro",
      COALESCE(ce.extra_micro, 0)::float8 AS "extraMicro",
      COALESCE(au.cost_30d, 0)::float8 AS "cost30dUsd",
      COALESCE(au.calls_30d, 0)::int AS "calls30d",
      au.last_used_at AS "lastUsedAt"
    FROM office o
    LEFT JOIN office_member m ON m.office_id = o.id
    LEFT JOIN "user" u ON u.id = m.user_id
    LEFT JOIN office_billing b ON b.office_id = o.id
    LEFT JOIN LATERAL (
      SELECT
        bool_or(s.status = 'ACTIVE') AS active,
        bool_or(s.status = 'ACTIVE' AND s.payment_failed) AS payment_failed
      FROM billing_subscription s
      WHERE s.office_id = o.id AND s.dev_mode = false
    ) sub ON true
    LEFT JOIN LATERAL (
      SELECT c.period_start, c.period_end
      FROM billing_checkout c
      WHERE c.office_id = o.id AND c.status = 'PAID' AND c.period_start IS NOT NULL
        AND c.period_start <= CURRENT_TIMESTAMP AND c.period_end > CURRENT_TIMESTAMP
      ORDER BY c.period_start DESC
      LIMIT 1
    ) win ON true
    LEFT JOIN LATERAL (
      SELECT
        COALESCE(-sum(e.amount) FILTER (WHERE e.kind IN ('usage', 'ocr')), 0) AS used_micro,
        COALESCE(sum(e.amount) FILTER (WHERE e.kind IN ('purchase', 'admin_grant', 'refund')), 0) AS extra_micro
      FROM credit_entry e
      WHERE e.office_id = o.id
        AND (
          (win.period_start IS NOT NULL AND e.created_at >= win.period_start AND e.created_at < win.period_end)
          OR (win.period_start IS NULL AND NOT EXISTS (
            SELECT 1 FROM billing_checkout c
            WHERE c.office_id = e.office_id AND c.status = 'PAID' AND c.period_start IS NOT NULL
              AND e.created_at >= c.period_start AND e.created_at < c.period_end
          ))
        )
    ) ce ON true
    LEFT JOIN LATERAL (
      SELECT
        COALESCE(sum(a.cost_usd) FILTER (WHERE a.created_at >= CURRENT_TIMESTAMP - interval '30 days'), 0) AS cost_30d,
        count(*) FILTER (WHERE a.created_at >= CURRENT_TIMESTAMP - interval '30 days') AS calls_30d,
        max(a.created_at) AS last_used_at
      FROM ai_usage a
      WHERE a.office_id = o.id
    ) au ON true
    ORDER BY lower(o.name)
  `).all<RawClientRow>(TRIAL_DAYS, TRIAL_DAYS);

  const clients: PlatformClientRow[] = rows.map((row) => {
    const planState: PlanState = row.paid ? 'paid' : row.trial ? 'trial' : 'expired';
    const base = row.windowKind === 'plan' ? settings.planUsageMicro : settings.initialUsageMicro;
    const limitMicro = Math.max(0, base + row.extraMicro);
    const limitShare = limitMicro > 0 ? row.usedMicro / limitMicro : row.usedMicro > 0 ? 1 : 0;
    return {
      id: row.id,
      name: row.name,
      createdAt: new Date(row.createdAt).toISOString(),
      ownerName: row.ownerName,
      ownerEmail: row.ownerEmail,
      planState,
      paidUntil: row.paidUntil ? new Date(row.paidUntil).toISOString() : null,
      trialEndsAt: new Date(row.trialEndsAt).toISOString(),
      activeSubscription: row.activeSubscription,
      paymentFailed: row.paymentFailed,
      windowKind: row.windowKind,
      windowEnd: row.windowEnd ? new Date(row.windowEnd).toISOString() : null,
      usedMicro: row.usedMicro,
      extraMicro: row.extraMicro,
      limitMicro,
      limitShare,
      cost30dUsd: row.cost30dUsd,
      calls30d: row.calls30d,
      lastUsedAt: row.lastUsedAt ? new Date(row.lastUsedAt).toISOString() : null,
    };
  });

  return { clients, usdBrl: settings.usdBrl, planUsageMicro: settings.planUsageMicro };
}

export type AdminUrgentTicket = {
  id: string;
  number: number;
  excerpt: string;
  priority: string;
  status: string;
  securityFlag: boolean;
  officeId: string;
  officeName: string;
  createdAt: string;
};

/** Everything needed for the Administration home (/app/admin). */
export async function platformAdminOverview(db: Database) {
  const [clientData, financeNow, financePrev, recurring, ai30d, aiPrev30d, ai24h, ticketStats, urgentTickets, aiOverview] = await Promise.all([
    listPlatformClients(db),
    db.prepare(`
      SELECT
        COALESCE(sum(amount) FILTER (WHERE status IN ('PAID', 'REFUNDED')), 0)::float8 AS received,
        COALESCE(sum(amount) FILTER (WHERE status = 'REFUNDED'), 0)::float8 AS refunded,
        COALESCE(sum(amount) FILTER (WHERE status = 'PENDING'), 0)::float8 AS pending
      FROM billing_checkout
      WHERE dev_mode = false AND COALESCE(paid_at, created_at) >= CURRENT_TIMESTAMP - interval '30 days'
    `).get<{ received: number; refunded: number; pending: number }>(),
    db.prepare(`
      SELECT
        COALESCE(sum(amount) FILTER (WHERE status IN ('PAID', 'REFUNDED')), 0)::float8 AS received,
        COALESCE(sum(amount) FILTER (WHERE status = 'REFUNDED'), 0)::float8 AS refunded
      FROM billing_checkout
      WHERE dev_mode = false
        AND COALESCE(paid_at, created_at) >= CURRENT_TIMESTAMP - interval '60 days'
        AND COALESCE(paid_at, created_at) < CURRENT_TIMESTAMP - interval '30 days'
    `).get<{ received: number; refunded: number }>(),
    db.prepare(`
      SELECT
        count(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
        COALESCE(sum(amount) FILTER (WHERE status = 'ACTIVE'), 0)::float8 AS mrr,
        count(*) FILTER (WHERE status = 'ACTIVE' AND payment_failed)::int AS failing
      FROM billing_subscription
      WHERE dev_mode = false
    `).get<{ active: number; mrr: number; failing: number }>(),
    db.prepare(`
      SELECT
        count(*)::int AS calls,
        count(*) FILTER (WHERE status = 'failed')::int AS failed,
        COALESCE(sum(cost_usd), 0)::float8 AS "costUsd"
      FROM ai_usage
      WHERE created_at >= CURRENT_TIMESTAMP - interval '30 days'
    `).get<{ calls: number; failed: number; costUsd: number }>(),
    db.prepare(`
      SELECT COALESCE(sum(cost_usd), 0)::float8 AS "costUsd"
      FROM ai_usage
      WHERE created_at >= CURRENT_TIMESTAMP - interval '60 days'
        AND created_at < CURRENT_TIMESTAMP - interval '30 days'
    `).get<{ costUsd: number }>(),
    db.prepare(`
      SELECT
        count(*)::int AS calls,
        count(*) FILTER (WHERE status = 'failed')::int AS failed
      FROM ai_usage
      WHERE created_at >= CURRENT_TIMESTAMP - interval '24 hours'
    `).get<{ calls: number; failed: number }>(),
    db.prepare(`
      SELECT
        count(*) FILTER (WHERE status IN ('new', 'in_progress'))::int AS open,
        count(*) FILTER (WHERE status = 'new')::int AS fresh,
        count(*) FILTER (WHERE status IN ('new', 'in_progress') AND priority = 'p0')::int AS p0,
        count(*) FILTER (WHERE status IN ('new', 'in_progress') AND security_flag)::int AS security
      FROM feedback_ticket
    `).get<{ open: number; fresh: number; p0: number; security: number }>(),
    db.prepare(`
      SELECT t.id, t.number, left(t.message, 120) AS excerpt, t.priority, t.status, t.security_flag AS "securityFlag",
        t.office_id AS "officeId", o.name AS "officeName", t.created_at AS "createdAt"
      FROM feedback_ticket t
      JOIN office o ON o.id = t.office_id
      WHERE t.status IN ('new', 'in_progress')
      ORDER BY t.security_flag DESC, t.priority, t.created_at DESC
      LIMIT 5
    `).all<AdminUrgentTicket>(),
    assignmentOverview(db),
  ]);

  const now = Date.now();
  const in7Days = now + 7 * 24 * 60 * 60 * 1000;
  const { clients, usdBrl } = clientData;

  const counts = {
    total: clients.length,
    paid: clients.filter((c) => c.planState === 'paid').length,
    trial: clients.filter((c) => c.planState === 'trial').length,
    expired: clients.filter((c) => c.planState === 'expired').length,
    paymentFailed: clients.filter((c) => c.paymentFailed).length,
    expiringTrials: clients.filter((c) => c.planState === 'trial' && Date.parse(c.trialEndsAt) <= in7Days).length,
    nearLimit: clients.filter((c) => c.limitShare >= 0.85).length,
  };

  // Clients needing immediate follow-up: failing payment first, then ending trial, then near limit.
  const attentionClients = clients
    .filter((c) => c.paymentFailed || (c.planState === 'trial' && Date.parse(c.trialEndsAt) <= in7Days) || c.limitShare >= 0.85)
    .sort((a, b) => {
      const score = (c: PlatformClientRow) => (c.paymentFailed ? 3 : 0) + (c.limitShare >= 1 ? 2 : c.limitShare >= 0.85 ? 1 : 0) + (c.planState === 'trial' && Date.parse(c.trialEndsAt) <= in7Days ? 1 : 0);
      return score(b) - score(a) || b.limitShare - a.limitShare;
    })
    .slice(0, 6);

  const brokenTasks = aiOverview.tasks
    .filter((task) => !LEGACY_AI_TASKS.has(task.key) && (task.plan.status === 'unavailable' || task.plan.status === 'unconfigured'))
    .map((task) => AI_TASK_DEFINITIONS[task.key].label);

  const netRevenue30d = (financeNow?.received ?? 0) - (financeNow?.refunded ?? 0);
  const netRevenuePrev30d = (financePrev?.received ?? 0) - (financePrev?.refunded ?? 0);
  const aiCost30dUsd = ai30d?.costUsd ?? 0;
  const aiCost30dBrlCents = Math.round(aiCost30dUsd * usdBrl * 100);
  const aiCostPrev30dUsd = aiPrev30d?.costUsd ?? 0;

  return {
    counts,
    attentionClients,
    usdBrl,
    finance: {
      mrrCents: recurring?.mrr ?? 0,
      activeSubscriptions: recurring?.active ?? 0,
      failingSubscriptions: recurring?.failing ?? 0,
      netRevenue30dCents: netRevenue30d,
      netRevenuePrev30dCents: netRevenuePrev30d,
      pendingCents: financeNow?.pending ?? 0,
    },
    ai: {
      cost30dUsd: aiCost30dUsd,
      cost30dBrlCents: aiCost30dBrlCents,
      costPrev30dUsd: aiCostPrev30dUsd,
      calls30d: ai30d?.calls ?? 0,
      failed30d: ai30d?.failed ?? 0,
      calls24h: ai24h?.calls ?? 0,
      failed24h: ai24h?.failed ?? 0,
      brokenTasks,
    },
    tickets: {
      open: ticketStats?.open ?? 0,
      fresh: ticketStats?.fresh ?? 0,
      p0: ticketStats?.p0 ?? 0,
      security: ticketStats?.security ?? 0,
      urgent: urgentTickets,
    },
  };
}
