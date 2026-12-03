import { AsyncLocalStorage } from 'node:async_hooks';
import { getActiveSpan } from '@sentry/core';

export type RequestPerfSnapshot = {
  totalMs: number;
  dbQueries: number;
  dbMs: number;
  dbBatches: number;
  dbAclLocks: number;
  authBuilds: number;
  phases: Record<string, number>;
};

type MutablePerf = {
  startedAt: number;
  dbQueries: number;
  dbMs: number;
  dbBatches: number;
  dbAclLocks: number;
  authBuilds: number;
  phases: Record<string, number>;
};

const requestPerf = new AsyncLocalStorage<MutablePerf>();

function createPerf(): MutablePerf {
  return {
    startedAt: performance.now(),
    dbQueries: 0,
    dbMs: 0,
    dbBatches: 0,
    dbAclLocks: 0,
    authBuilds: 0,
    phases: {},
  };
}

/** Runs `action` inside a per-request performance scope for query counts and phase timings. */
export function withRequestPerf<T>(action: () => T): T {
  return requestPerf.run(createPerf(), action);
}

/** Returns the current request metrics snapshot, or null when outside a perf scope. */
export function currentRequestPerf(): RequestPerfSnapshot | null {
  const perf = requestPerf.getStore();
  if (!perf) return null;
  return {
    totalMs: roundMs(performance.now() - perf.startedAt),
    dbQueries: perf.dbQueries,
    dbMs: roundMs(perf.dbMs),
    dbBatches: perf.dbBatches,
    dbAclLocks: perf.dbAclLocks,
    authBuilds: perf.authBuilds,
    phases: Object.fromEntries(Object.entries(perf.phases).map(([key, value]) => [key, roundMs(value)])),
  };
}

export function recordDbQuery(durationMs: number, count = 1): void {
  const perf = requestPerf.getStore();
  if (!perf) return;
  perf.dbQueries += count;
  perf.dbMs += durationMs;
}

export function recordDbBatch(statements: number, durationMs: number, aclLocked: boolean): void {
  const perf = requestPerf.getStore();
  if (!perf) return;
  perf.dbBatches += 1;
  perf.dbQueries += statements;
  perf.dbMs += durationMs;
  if (aclLocked) perf.dbAclLocks += 1;
}

export function recordAuthBuild(): void {
  const perf = requestPerf.getStore();
  if (!perf) return;
  perf.authBuilds += 1;
}

export async function measurePerfPhase<T>(phase: string, action: () => Promise<T>): Promise<T> {
  const perf = requestPerf.getStore();
  if (!perf) return action();
  const started = performance.now();
  try {
    return await action();
  } finally {
    perf.phases[phase] = (perf.phases[phase] ?? 0) + (performance.now() - started);
  }
}

/**
 * Attaches only privacy-safe numeric metrics (`lume.*`) to the active Sentry span.
 * `beforeSendSpan` in `privacy.ts` preserves numeric `lume.*` attributes and drops everything else.
 */
export function publishPerfToSpan(snapshot = currentRequestPerf()): void {
  if (!snapshot) return;
  const span = getActiveSpan();
  if (!span) return;
  const attributes: Record<string, number> = {
    'lume.total.ms': snapshot.totalMs,
    'lume.db.queries': snapshot.dbQueries,
    'lume.db.ms': snapshot.dbMs,
    'lume.db.batches': snapshot.dbBatches,
    'lume.db.acl_locks': snapshot.dbAclLocks,
    'lume.auth.builds': snapshot.authBuilds,
  };
  for (const [phase, duration] of Object.entries(snapshot.phases)) {
    if (/^[a-z0-9_.-]{1,32}$/.test(phase)) attributes[`lume.phase.${phase}.ms`] = duration;
  }
  span.setAttributes(attributes);
}

/** Formats a privacy-safe RFC 6797 / W3C Server-Timing header with numeric totals only. */
export function formatServerTiming(snapshot: RequestPerfSnapshot): string {
  const parts = [
    `total;dur=${snapshot.totalMs}`,
    `db;dur=${snapshot.dbMs};desc="q=${snapshot.dbQueries},b=${snapshot.dbBatches},l=${snapshot.dbAclLocks}"`,
  ];
  if (snapshot.authBuilds > 0) parts.push(`auth_init;desc="n=${snapshot.authBuilds}"`);
  for (const [phase, duration] of Object.entries(snapshot.phases)) {
    if (/^[a-z0-9_-]{1,24}$/.test(phase)) parts.push(`${phase};dur=${duration}`);
  }
  return parts.join(', ');
}

/** Attaches `Server-Timing` when explicitly enabled (`K5_SERVER_TIMING=1`) or outside production. */
export function attachServerTiming(response: Response, enabled: boolean, snapshot = currentRequestPerf()): Response {
  publishPerfToSpan(snapshot);
  if (!enabled || !snapshot || response.status === 101) return response;
  const header = formatServerTiming(snapshot);
  try {
    response.headers.append('Server-Timing', header);
    return response;
  } catch {
    const cloned = new Response(response.body, response);
    cloned.headers.append('Server-Timing', header);
    return cloned;
  }
}

function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}
