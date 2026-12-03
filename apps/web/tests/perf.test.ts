import './server-only-fixture';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  attachServerTiming,
  currentRequestPerf,
  formatServerTiming,
  measurePerfPhase,
  recordAuthBuild,
  recordDbBatch,
  recordDbQuery,
  withRequestPerf,
} from '../src/lib/observability/perf';
import { beforeSendSpan } from '../src/lib/observability/privacy';
import { batchRequiresAclLock, postgresSql } from '../src/lib/db/postgres';
import { clearAssignmentSnapshotCache, loadAssignmentSnapshot } from '../src/lib/ai-assignments-core';
import { localModuleResource } from '../src/lib/lume-workspace';
import { isOfficeApiRequest, recordSessionVerified, resetSessionVerification, shouldVerifySession } from '../src/lib/query/session-activity';
import { prefetchWorkspaceDestination, resetPrefetchCooldown } from '../src/lib/query/prefetch';
import { QueryClient } from '@tanstack/react-query';
import type { Database } from '../src/lib/database';

test('withRequestPerf tracks query counts, batches, ACL locks, auth builds, and phases per request', async () => {
  assert.equal(currentRequestPerf(), null);

  const snapshot = await withRequestPerf(async () => {
    recordDbQuery(3.4);
    recordDbQuery(2.1);
    recordDbBatch(4, 7.5, false);
    recordDbBatch(2, 5.0, true);
    recordAuthBuild();
    await measurePerfPhase('guard', async () => {
      await new Promise(resolve => setTimeout(resolve, 1));
    });
    return currentRequestPerf();
  });

  assert.ok(snapshot);
  assert.equal(snapshot.dbQueries, 8);
  assert.equal(snapshot.dbBatches, 2);
  assert.equal(snapshot.dbAclLocks, 1);
  assert.equal(snapshot.authBuilds, 1);
  assert.ok(snapshot.dbMs >= 18);
  assert.ok(snapshot.phases.guard >= 0);
  assert.equal(currentRequestPerf(), null);
});

test('attachServerTiming emits privacy-safe numeric Server-Timing only when enabled', () => {
  const snapshot = {
    totalMs: 24.5,
    dbQueries: 3,
    dbMs: 9.2,
    dbBatches: 1,
    dbAclLocks: 0,
    authBuilds: 0,
    phases: { guard: 4.1 },
  };
  const header = formatServerTiming(snapshot);
  assert.equal(header, 'total;dur=24.5, db;dur=9.2;desc="q=3,b=1,l=0", guard;dur=4.1');

  const disabled = attachServerTiming(new Response('ok'), false, snapshot);
  assert.equal(disabled.headers.get('Server-Timing'), null);

  const enabled = attachServerTiming(new Response('ok'), true, snapshot);
  assert.equal(enabled.headers.get('Server-Timing'), header);
});

test('lume.* numeric perf attributes survive Sentry privacy scrubbing', () => {
  const scrubbed = beforeSendSpan({
    trace_id: 'trace',
    span_id: 'span',
    start_timestamp: 1,
    timestamp: 2,
    op: 'http.server',
    description: 'GET /api/drive',
    data: {
      'lume.db.queries': 2,
      'lume.db.ms': 8.4,
      'lume.db.acl_locks': 0,
      'lume.auth.builds': 0,
      'lume.phase.guard.ms': 3.1,
      'db.statement': 'SELECT secret FROM table',
    },
  });
  assert.deepEqual(scrubbed.data, {
    'lume.db.queries': 2,
    'lume.db.ms': 8.4,
    'lume.db.acl_locks': 0,
    'lume.auth.builds': 0,
    'lume.phase.guard.ms': 3.1,
  });
});

test('batchRequiresAclLock only locks writes targeting content-ACL tables', () => {
  assert.equal(batchRequiresAclLock([
    { sql: 'INSERT INTO agent_trace_event(trace_id,seq,kind) VALUES(?,?,?)' },
    { sql: 'INSERT INTO notification_event(id,office_id) SELECT ?,? WHERE EXISTS(SELECT 1 FROM vault_document WHERE id=?)' },
    { sql: 'UPDATE ai_model_assignment SET model_id=? WHERE target=?' },
  ]), false);

  for (const sql of [
    'UPDATE vault_document SET status=? WHERE id=?',
    'INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)',
    'DELETE FROM case_participant WHERE case_id=?',
    'UPDATE vault_folder SET visibility=? WHERE id=?',
    'INSERT INTO research_material_version(id,material_id) VALUES(?,?)',
  ]) {
    assert.equal(batchRequiresAclLock([{ sql }]), true, `Expected ACL lock for: ${sql}`);
  }
});

test('postgresSql memoizes identical SQL translations cleanly', () => {
  const sql = 'SELECT o.id AS officeId FROM office o JOIN user u ON u.id = ? WHERE o.id = ?';
  const first = postgresSql(sql);
  const second = postgresSql(sql);
  assert.equal(first, 'SELECT o.id AS "officeId" FROM office o JOIN "user" u ON u.id = $1 WHERE o.id = $2');
  assert.equal(second, first);
});

test('loadAssignmentSnapshot caches platform-global config in Cloudflare isolates and invalidates on bump', async () => {
  const previousRuntime = process.env.K5_RUNTIME;
  let calls = 0;
  const fakeDb = {
    prepare: () => ({
      all: async () => {
        calls += 1;
        return [];
      },
    }),
  } as unknown as Database;

  try {
    clearAssignmentSnapshotCache();
    process.env.K5_RUNTIME = 'cloudflare';
    await loadAssignmentSnapshot(fakeDb, { allowIsolateCache: true });
    assert.equal(calls, 2);
    await loadAssignmentSnapshot(fakeDb, { allowIsolateCache: true });
    assert.equal(calls, 2, 'second read inside TTL should hit isolate cache');
    clearAssignmentSnapshotCache();
    await loadAssignmentSnapshot(fakeDb, { allowIsolateCache: true });
    assert.equal(calls, 4, 'invalidation should force reload');
  } finally {
    clearAssignmentSnapshotCache();
    if (previousRuntime === undefined) delete process.env.K5_RUNTIME;
    else process.env.K5_RUNTIME = previousRuntime;
  }
});

test('localModuleResource resolves standard modules locally and keeps dynamic or gated routes server-checked', () => {
  for (const href of ['/app/command-center', '/app/vault', '/app/calendar', '/app/office', '/app/finance', '/app/playbooks', '/app/messages', '/app/profile']) {
    const resource = localModuleResource(href);
    assert.ok(resource && resource.kind === 'module', `Expected local resolution for ${href}`);
  }
  for (const href of [
    '/app/admin',
    '/app/admin/settings',
    '/app/whatsapp',
    '/app/ads',
    '/app/vault/cases/case-1',
    '/app/vault/files/file-1',
    '/app/documents/doc-1',
    '/app/vault/cases/case-1/pages/page-1',
  ]) {
    assert.equal(localModuleResource(href), null, `Expected server verification for ${href}`);
  }
});

test('session activity tracker throttles redundant getSession checks and identifies office API URLs', () => {
  resetSessionVerification();
  assert.equal(shouldVerifySession(100_000), true);
  recordSessionVerified(100_000);
  assert.equal(shouldVerifySession(110_000), false);
  assert.equal(shouldVerifySession(130_000), true);
  resetSessionVerification();
  assert.equal(shouldVerifySession(110_000), true);

  assert.equal(isOfficeApiRequest('/api/drive?tab=meu-drive', 'https://justisia.com.br'), true);
  assert.equal(isOfficeApiRequest('/api/capabilities/k5_vault_list_cases', 'https://justisia.com.br'), true);
  assert.equal(isOfficeApiRequest('/api/auth/get-session', 'https://justisia.com.br'), false);
  assert.equal(isOfficeApiRequest('/api/portal-auth/get-session', 'https://justisia.com.br'), false);
  assert.equal(isOfficeApiRequest('https://evil.example/api/drive', 'https://justisia.com.br'), false);
});

test('prefetchWorkspaceDestination warms router and deduplicates rapid hover sweeps', () => {
  resetPrefetchCooldown();
  const prefetched: string[] = [];
  const client = new QueryClient();
  const router = { prefetch(href: string) { prefetched.push(href); } };

  try {
    assert.equal(prefetchWorkspaceDestination(client, router, '/app/calendar', 100_000), true);
    assert.equal(prefetchWorkspaceDestination(client, router, '/app/calendar', 105_000), false);
    assert.equal(prefetchWorkspaceDestination(client, router, '/app/calendar', 120_000), true);
    assert.equal(prefetchWorkspaceDestination(client, router, 'https://evil.example/app/calendar', 120_000), false);
    assert.deepEqual(prefetched, ['/app/calendar', '/app/calendar']);
  } finally {
    resetPrefetchCooldown();
    client.clear();
  }
});
