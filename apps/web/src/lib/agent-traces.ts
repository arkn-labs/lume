import 'server-only';
import type { Database } from './database';
import { SENTRY_ORG } from './observability/settings';

/** Read side of the agent traces written by observability/agent-trace.ts, for platform administrators only. */
export type AgentTraceRow = {
  id: string; officeId: string; officeName: string; userEmail: string; conversationId: string; task: string; provider: string; modelId: string;
  sentryTraceId: string | null; status: string; steps: number; toolCalls: number; inputTokens: number | null; outputTokens: number | null;
  error: string | null; startedAt: string; finishedAt: string | null;
};
export type AgentTraceEventRow = { seq: number; kind: string; name: string | null; atMs: number; durationMs: number | null; data: string };
export type AgentTraceEventSummaryRow = {
  seq: number; kind: string; name: string | null; atMs: number; durationMs: number | null; dataBytes: number; data: string | null;
};

export const TRACE_EVENT_INLINE_BYTES = 1200;

const columns = `t.id, t.office_id AS "officeId", o.name AS "officeName", u.email AS "userEmail", t.conversation_id AS "conversationId", t.task, t.provider, t.model_id AS "modelId",
  t.sentry_trace_id AS "sentryTraceId", t.status, t.steps, t.tool_calls AS "toolCalls", t.input_tokens AS "inputTokens", t.output_tokens AS "outputTokens",
  t.error, t.started_at AS "startedAt", t.finished_at AS "finishedAt"
  FROM agent_trace t JOIN office o ON o.id=t.office_id JOIN "user" u ON u.id=t.user_id`;

/** The latest turns, optionally of one status, one office and the last `days` days. */
export async function listAgentTraces(db: Database, filter: { status?: string; officeId?: string | null; days?: number; limit?: number } = {}) {
  const status = filter.status && ['running', 'completed', 'halted', 'failed', 'cancelled', 'timeout'].includes(filter.status) ? filter.status : null;
  const officeId = filter.officeId || null, days = filter.days ?? null;
  return db.prepare(`SELECT ${columns} WHERE (CAST(? AS TEXT) IS NULL OR t.status=?) AND (CAST(? AS TEXT) IS NULL OR t.office_id=?)
      AND (CAST(? AS INTEGER) IS NULL OR t.started_at >= CURRENT_TIMESTAMP - make_interval(days => CAST(? AS INTEGER)))
    ORDER BY t.started_at DESC LIMIT ?`)
    .all<AgentTraceRow>(status, status, officeId, officeId, days, days, Math.min(filter.limit ?? 50, 200));
}

export async function agentTraceDetail(db: Database, id: string) {
  const trace = await db.prepare(`SELECT ${columns} WHERE t.id=?`).get<AgentTraceRow>(id);
  if (!trace) return null;
  const events = await db.prepare('SELECT seq, kind, name, at_ms AS "atMs", duration_ms AS "durationMs", data FROM agent_trace_event WHERE trace_id=? ORDER BY seq')
    .all<AgentTraceEventRow>(id);
  return { trace, events };
}

/** Trace header plus lightweight timeline rows; payloads above TRACE_EVENT_INLINE_BYTES are fetched on demand. */
export async function agentTraceDetailSummary(db: Database, id: string) {
  const trace = await db.prepare(`SELECT ${columns} WHERE t.id=?`).get<AgentTraceRow>(id);
  if (!trace) return null;
  const events = await db.prepare(
    `SELECT seq, kind, name, at_ms AS "atMs", duration_ms AS "durationMs",
      OCTET_LENGTH(data)::int AS "dataBytes",
      CASE WHEN OCTET_LENGTH(data) <= ? THEN data ELSE NULL END AS data
    FROM agent_trace_event WHERE trace_id=? ORDER BY seq`,
  ).all<AgentTraceEventSummaryRow>(TRACE_EVENT_INLINE_BYTES, id);
  return { trace, events };
}

export async function agentTraceEventData(db: Database, traceId: string, seq: number) {
  const row = await db.prepare('SELECT data FROM agent_trace_event WHERE trace_id=? AND seq=?')
    .get<{ data: string }>(traceId, seq);
  return row?.data ?? null;
}

export const sentryTraceUrl = (traceId: string) => `https://${SENTRY_ORG}.sentry.io/explore/traces/trace/${encodeURIComponent(traceId)}/`;
