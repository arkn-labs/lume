import 'server-only';
import type { Database } from './database';

/*
 * How clients use the platform, for platform administrators only (the admin layout checks it).
 * Everything is read from records the modules already keep: AI usage receipts, the Lume's traces
 * and the rows each feature creates. Nothing here copies content; error details are the stable
 * classes and messages the application itself wrote.
 */

export const USAGE_PERIODS = [7, 30, 90] as const;
export type UsagePeriod = (typeof USAGE_PERIODS)[number];
export type UsageFilters = { days: UsagePeriod; officeId: string | null };

type Scope = { where: (alias: string, at?: string) => string; params: () => unknown[] };

/** The period and optional office as a WHERE fragment, with the parameters it needs in order. */
function scope({ days, officeId }: UsageFilters): Scope {
  return {
    where: (alias, at = 'created_at') =>
      `${alias}.${at} >= CURRENT_TIMESTAMP - make_interval(days => ?) AND (CAST(? AS TEXT) IS NULL OR ${alias}.office_id = ?)`,
    params: () => [days, officeId, officeId],
  };
}

export type UsageSummary = {
  calls: number; failed: number; people: number; offices: number;
  inputTokens: number; outputTokens: number; cachedTokens: number; costUsd: number; chargedMicro: number;
};

export type PersonUsage = {
  userId: string | null; name: string | null; email: string | null; officeId: string; officeName: string | null;
  calls: number; failed: number; inputTokens: number; outputTokens: number; costUsd: number; chargedMicro: number; lastUsedAt: string;
};

export type TaskUsage = { task: string; calls: number; failed: number; people: number; inputTokens: number; outputTokens: number; costUsd: number };
export type ToolUsage = { tool: string; calls: number; people: number };
export type FeatureUsage = { feature: UsageFeature; uses: number; people: number };

export type UsageErrorSource = 'ai' | 'lume' | 'vault' | 'research' | 'run';
export type UsageErrorGroup = { source: UsageErrorSource; subject: string | null; detail: string | null; count: number; people: number; lastAt: string };
export type UsageError = {
  source: UsageErrorSource; id: string; officeId: string; officeName: string | null; userId: string | null;
  userName: string | null; userEmail: string | null; subject: string | null; detail: string | null; at: string; traceId: string | null;
};

const totals = `COALESCE(sum(u.input_tokens),0)::float8 AS "inputTokens", COALESCE(sum(u.output_tokens),0)::float8 AS "outputTokens",
  COALESCE(sum(u.cost_usd),0)::float8 AS "costUsd"`;

/** AI calls, tokens, cost and usage charged to the offices in the period. */
export async function usageSummary(db: Database, filters: UsageFilters): Promise<UsageSummary> {
  const s = scope(filters);
  const row = await db.prepare(`SELECT count(*)::int AS calls, count(*) FILTER (WHERE u.status='failed')::int AS failed,
      count(DISTINCT u.user_id)::int AS people, count(DISTINCT u.office_id)::int AS offices, ${totals},
      COALESCE(sum(u.cached_input_tokens),0)::float8 AS "cachedTokens", COALESCE(sum(u.charged_usd_micro),0)::float8 AS "chargedMicro"
    FROM ai_usage u WHERE ${s.where('u')}`).get<UsageSummary>(...s.params());
  return row!;
}

/** Previous period of the same length (e.g. days 30..60 ago), for period-over-period comparisons. */
export async function usageSummaryPrevious(db: Database, { days, officeId }: UsageFilters): Promise<UsageSummary> {
  const row = await db.prepare(`SELECT count(*)::int AS calls, count(*) FILTER (WHERE u.status='failed')::int AS failed,
      count(DISTINCT u.user_id)::int AS people, count(DISTINCT u.office_id)::int AS offices, ${totals},
      COALESCE(sum(u.cached_input_tokens),0)::float8 AS "cachedTokens", COALESCE(sum(u.charged_usd_micro),0)::float8 AS "chargedMicro"
    FROM ai_usage u
    WHERE u.created_at >= CURRENT_TIMESTAMP - make_interval(days => ?)
      AND u.created_at < CURRENT_TIMESTAMP - make_interval(days => ?)
      AND (CAST(? AS TEXT) IS NULL OR u.office_id = ?)`)
    .get<UsageSummary>(days * 2, days, officeId, officeId);
  return row!;
}

/** Who used the most tokens, one row per person and office. Work no person started has no user. */
export async function usageByPerson(db: Database, filters: UsageFilters, limit = 50): Promise<PersonUsage[]> {
  const s = scope(filters);
  return db.prepare(`SELECT u.user_id AS "userId", p.name, p.email, u.office_id AS "officeId", o.name AS "officeName",
      count(*)::int AS calls, count(*) FILTER (WHERE u.status='failed')::int AS failed, ${totals},
      COALESCE(sum(u.charged_usd_micro),0)::float8 AS "chargedMicro", max(u.created_at) AS "lastUsedAt"
    FROM ai_usage u LEFT JOIN "user" p ON p.id=u.user_id LEFT JOIN office o ON o.id=u.office_id
    WHERE ${s.where('u')}
    GROUP BY u.user_id, p.name, p.email, u.office_id, o.name
    ORDER BY COALESCE(sum(u.input_tokens),0)+COALESCE(sum(u.output_tokens),0) DESC, count(*) DESC LIMIT ?`)
    .all<PersonUsage>(...s.params(), limit);
}

/** AI calls per task key (agent.chat, drafting.section…), most used first. */
export async function usageByTask(db: Database, filters: UsageFilters): Promise<TaskUsage[]> {
  const s = scope(filters);
  return db.prepare(`SELECT u.task, count(*)::int AS calls, count(*) FILTER (WHERE u.status='failed')::int AS failed,
      count(DISTINCT u.user_id)::int AS people, ${totals}
    FROM ai_usage u WHERE ${s.where('u')} GROUP BY u.task ORDER BY count(*) DESC, u.task`).all<TaskUsage>(...s.params());
}

/** The Lume's tools by how often its turns called them. Traces are swept after 30 days. */
export async function usageByTool(db: Database, filters: UsageFilters, limit = 20): Promise<ToolUsage[]> {
  const s = scope(filters);
  return db.prepare(`SELECT e.name AS tool, count(*)::int AS calls, count(DISTINCT t.user_id)::int AS people
    FROM agent_trace t JOIN agent_trace_event e ON e.trace_id=t.id
    WHERE e.kind='tool-call' AND e.name IS NOT NULL AND ${s.where('t', 'started_at')}
    GROUP BY e.name ORDER BY count(*) DESC, e.name LIMIT ?`).all<ToolUsage>(...s.params(), limit);
}

/** Each feature counted by the rows it creates: what was used, and by how many people. */
const featureSources = {
  lume: { table: 'agent_trace', person: 'user_id', at: 'started_at' },
  vault: { table: 'vault_document', person: 'created_by', at: 'created_at' },
  research: { table: 'research_search', person: 'user_id', at: 'created_at' },
  agenda: { table: 'agenda_activity', person: 'created_by', at: 'created_at' },
  artifacts: { table: 'ai_artifact', person: 'user_id', at: 'created_at' },
  runs: { table: 'ai_run', person: 'user_id', at: 'created_at' },
  casePages: { table: 'case_page', person: 'created_by', at: 'created_at' },
  calc: { table: 'legal_calculation', person: 'created_by', at: 'updated_at' },
  feeQuotes: { table: 'fee_quote', person: 'created_by', at: 'created_at' },
  signatures: { table: `(SELECT office_id, requested_by, requested_at FROM portal_signature_request
    UNION ALL SELECT office_id, created_by, sent_at FROM sign_envelope WHERE sent_at IS NOT NULL)`,
    person: 'requested_by', at: 'requested_at' },
} as const;
export type UsageFeature = keyof typeof featureSources | 'portal';

export async function usageByFeature(db: Database, filters: UsageFilters): Promise<FeatureUsage[]> {
  const s = scope(filters);
  const entries = Object.entries(featureSources) as [keyof typeof featureSources, (typeof featureSources)[keyof typeof featureSources]][];
  const portalSources = [
    `SELECT COALESCE(a.user_id, a.invited_by) AS person FROM client_portal_access a WHERE a.revoked_at IS NULL
      AND COALESCE(a.last_access_at, a.accepted_at, a.created_at) >= CURRENT_TIMESTAMP - make_interval(days => ?)
      AND (CAST(? AS TEXT) IS NULL OR a.office_id = ?)`,
    `SELECT f.created_by AS person FROM client_portal_file f WHERE f.revoked_at IS NULL AND ${s.where('f', 'created_at')}`,
    `SELECT sr.requested_by AS person FROM portal_signature_request sr WHERE ${s.where('sr', 'requested_at')}`,
    `SELECT e.created_by AS person FROM sign_envelope e WHERE e.portal_access_id IS NOT NULL AND ${s.where('e', 'sent_at')}`,
    `SELECT m.sender_user_id AS person FROM portal_message m WHERE ${s.where('m', 'created_at')}`,
    `SELECT t.created_by AS person FROM portal_task t WHERE ${s.where('t', 'created_at')}`,
  ];
  const queries = [
    ...entries.map(([feature, source]) => `SELECT '${feature}' AS feature, count(*)::int AS uses,
      count(DISTINCT f.${source.person})::int AS people FROM ${source.table} f WHERE ${s.where('f', source.at)}`),
    `SELECT 'portal' AS feature, count(*)::int AS uses, count(DISTINCT p.person)::int AS people FROM (${portalSources.join(' UNION ALL ')}) p`,
  ];
  const rows = await db.prepare(queries.join(' UNION ALL '))
    .all<FeatureUsage>(...Array.from({ length: entries.length + portalSources.length }, () => s.params()).flat());
  return rows.sort((a, b) => b.uses - a.uses);
}

/** Failures of every module that records them, each one a SELECT of the same shape. */
function errorSources(s: Scope) {
  return [
    `SELECT 'ai' AS source, u.id, u.office_id, u.user_id, u.task AS subject, COALESCE(u.error_class,'error') AS detail,
      u.created_at AS at, NULL::text AS trace_id FROM ai_usage u WHERE u.status='failed' AND ${s.where('u')}`,
    `SELECT 'lume', t.id, t.office_id, t.user_id, t.status, t.error, t.started_at, t.id
      FROM agent_trace t WHERE t.status IN ('failed','halted','timeout') AND ${s.where('t', 'started_at')}`,
    `SELECT 'vault', d.id, d.office_id, d.created_by, NULL, d.error_message, d.updated_at, NULL
      FROM vault_document d WHERE d.status='failed' AND ${s.where('d', 'updated_at')}`,
    `SELECT 'research', r.id, r.office_id, r.user_id, r.kind, NULL, r.created_at, NULL
      FROM research_search r WHERE r.status='failed' AND ${s.where('r')}`,
    `SELECT 'run', r.id, r.office_id, r.user_id, r.kind, r.error, r.updated_at, NULL
      FROM ai_run r WHERE r.status='failed' AND ${s.where('r', 'updated_at')}`,
  ];
}

/** Failures grouped by where they happened and their class, most frequent first. */
export async function usageErrorGroups(db: Database, filters: UsageFilters): Promise<UsageErrorGroup[]> {
  const s = scope(filters);
  const sources = errorSources(s);
  // Free-text messages (traces, Cofre, runs) would make one group per row; group those by source alone.
  return db.prepare(`SELECT e.source, e.subject, CASE WHEN e.source='ai' THEN e.detail END AS detail,
      count(*)::int AS count, count(DISTINCT e.user_id)::int AS people, max(e.at) AS "lastAt"
    FROM (${sources.join(' UNION ALL ')}) e
    GROUP BY e.source, e.subject, CASE WHEN e.source='ai' THEN e.detail END
    ORDER BY count(*) DESC, max(e.at) DESC LIMIT 30`).all<UsageErrorGroup>(...sources.flatMap(() => s.params()));
}

/** The latest failures with who hit them, newest first. */
export async function recentUsageErrors(db: Database, filters: UsageFilters, limit = 50): Promise<UsageError[]> {
  const s = scope(filters);
  const sources = errorSources(s).map(sql => `(${sql} ORDER BY 7 DESC LIMIT ?)`);
  return db.prepare(`SELECT e.source, e.id, e.office_id AS "officeId", o.name AS "officeName", e.user_id AS "userId",
      p.name AS "userName", p.email AS "userEmail", e.subject, e.detail, e.at, e.trace_id AS "traceId"
    FROM (${sources.join(' UNION ALL ')}) e
    LEFT JOIN "user" p ON p.id=e.user_id LEFT JOIN office o ON o.id=e.office_id
    ORDER BY e.at DESC, e.id LIMIT ?`).all<UsageError>(...sources.flatMap(() => [...s.params(), limit]), limit);
}

export type DailyUsage = { day: string; calls: number; failed: number; costUsd: number };

/**
 * Cost, calls and failures per day in São Paulo, oldest first, one row for every day of the period
 * (today included), so a quiet day shows as a zero instead of a gap.
 */
export async function usageByDay(db: Database, { days, officeId }: UsageFilters): Promise<DailyUsage[]> {
  return db.prepare(`WITH today AS (SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date AS d)
    SELECT to_char(g.day, 'YYYY-MM-DD') AS day, count(u.id)::int AS calls, count(u.id) FILTER (WHERE u.status='failed')::int AS failed,
      COALESCE(sum(u.cost_usd),0)::float8 AS "costUsd"
    FROM today CROSS JOIN generate_series(today.d - (CAST(? AS INTEGER) - 1), today.d, interval '1 day') AS g(day)
    LEFT JOIN ai_usage u ON (u.created_at AT TIME ZONE 'America/Sao_Paulo')::date = g.day::date
      AND u.created_at >= (today.d - (CAST(? AS INTEGER) - 1))::timestamp AT TIME ZONE 'America/Sao_Paulo'
      AND (CAST(? AS TEXT) IS NULL OR u.office_id = ?)
    GROUP BY g.day ORDER BY g.day`).all<DailyUsage>(days, days, officeId, officeId);
}

export type OfficeUsage = { officeId: string; officeName: string | null; calls: number; failed: number; people: number; costUsd: number; chargedMicro: number };

/** The offices that cost the most in the period. */
export async function usageByOffice(db: Database, filters: UsageFilters, limit = 12): Promise<OfficeUsage[]> {
  const s = scope(filters);
  return db.prepare(`SELECT u.office_id AS "officeId", o.name AS "officeName", count(*)::int AS calls,
      count(*) FILTER (WHERE u.status='failed')::int AS failed, count(DISTINCT u.user_id)::int AS people,
      COALESCE(sum(u.cost_usd),0)::float8 AS "costUsd", COALESCE(sum(u.charged_usd_micro),0)::float8 AS "chargedMicro"
    FROM ai_usage u LEFT JOIN office o ON o.id=u.office_id WHERE ${s.where('u')}
    GROUP BY u.office_id, o.name ORDER BY COALESCE(sum(u.cost_usd),0) DESC, count(*) DESC LIMIT ?`).all<OfficeUsage>(...s.params(), limit);
}

export async function platformUsage(db: Database, filters: UsageFilters) {
  const [summary, people, tasks, tools, features, errorGroups, errors, daily, offices] = await Promise.all([
    usageSummary(db, filters), usageByPerson(db, filters), usageByTask(db, filters), usageByTool(db, filters),
    usageByFeature(db, filters), usageErrorGroups(db, filters), recentUsageErrors(db, filters), usageByDay(db, filters), usageByOffice(db, filters),
  ]);
  return { summary, people, tasks, tools, features, errorGroups, errors, daily, offices };
}
export type PlatformUsage = Awaited<ReturnType<typeof platformUsage>>;
