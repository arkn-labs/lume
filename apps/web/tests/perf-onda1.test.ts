import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { database } from '../src/lib/database';
import { currentRequestPerf, withRequestPerf } from '../src/lib/observability/perf';
import { AgentTrace } from '../src/lib/observability/agent-trace';
import { claimChatAttachments, resolveChatAttachments } from '../src/lib/chat-attachments';
import { loadOfficeLayoutBootstrap, loadWorkspaceGuard } from '../src/lib/workspace-guard';
import { recordAcceptance } from '../src/lib/legal-acceptance';
import { lockedModules } from '../src/lib/billing/modules';
import { planAccess } from '../src/lib/billing/plan-access';
import { needsOnboardingWizard, shouldShowOnboardingPrompt } from '../src/lib/onboarding-state';

async function seedOfficeUser(options: { acceptedTerms?: boolean; platformAdmin?: boolean; extraModule?: string } = {}) {
  const officeId = randomUUID();
  const userId = randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório Onda 1');
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@onda1.test`, 'Dra. Ana');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  if (options.acceptedTerms !== false) {
    await recordAcceptance(testDb, userId, 'terms');
  }
  if (options.platformAdmin) {
    await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(userId);
  }
  if (options.extraModule) {
    const until = new Date(Date.now() + 7 * 86_400_000).toISOString();
    await testDb.prepare(`
      INSERT INTO office_module_access(id,office_id,module,source,starts_at,ends_at)
      VALUES(?,?,?,'grant',CURRENT_TIMESTAMP,?)
    `).run(randomUUID(), officeId, options.extraModule, until);
  }
  return { officeId, userId };
}

test('loadWorkspaceGuard resolves office, terms, plan, and module access in a single PostgreSQL query', async () => {
  const { officeId, userId } = await seedOfficeUser({ acceptedTerms: true, extraModule: 'calc' });

  const { guard, perf } = await withRequestPerf(async () => {
    const guard = await loadWorkspaceGuard(database, userId, 'calc');
    return { guard, perf: currentRequestPerf() };
  });

  assert.ok(guard);
  assert.equal(guard.office.officeId, officeId);
  assert.equal(guard.termsAccepted, true);
  assert.equal(guard.moduleOpen, true);
  assert.equal(perf?.dbQueries, 1, `Expected 1 SQL query for workspace guard, got ${perf?.dbQueries}`);

  const expectedPlan = await planAccess(officeId, userId, database);
  assert.equal(guard.plan.state, expectedPlan.state);
  assert.equal(guard.plan.exempt, expectedPlan.exempt);

  const locked = await loadWorkspaceGuard(database, userId, 'publications');
  assert.equal(locked?.moduleOpen, false);
});

test('loadOfficeLayoutBootstrap matches separate queries in one PostgreSQL roundtrip', async () => {
  const { officeId, userId } = await seedOfficeUser({ acceptedTerms: true, extraModule: 'publications' });
  await recordAcceptance(testDb, userId, 'ai_notice');
  await testDb.prepare(`
    INSERT INTO onboarding_state(user_id, office_id, wizard_skipped_at, checklist_skipped, checklist_version)
    VALUES(?, ?, CURRENT_TIMESTAMP, '[]', 2)
  `).run(userId, officeId);

  const { bootstrap, perf } = await withRequestPerf(async () => {
    const bootstrap = await loadOfficeLayoutBootstrap(database, userId);
    return { bootstrap, perf: currentRequestPerf() };
  });

  assert.ok(bootstrap);
  assert.equal(perf?.dbQueries, 1, `Expected 1 SQL query for layout bootstrap, got ${perf?.dbQueries}`);
  assert.equal(bootstrap.office.officeId, officeId);
  assert.equal(bootstrap.termsAccepted, true);
  assert.equal(bootstrap.anyTermsAccepted, true);
  assert.equal(bootstrap.aiNoticeAccepted, true);
  assert.equal(bootstrap.needsOnboardingWizard, await needsOnboardingWizard({ userId, officeId }));
  assert.equal(bootstrap.shouldShowOnboardingPrompt, await shouldShowOnboardingPrompt({ userId, officeId }));
  assert.deepEqual(bootstrap.lockedModules, await lockedModules(officeId, database));
});

test('non-ACL database.batch writes skip the global lume:content-acl lock while ACL writes keep it', async () => {
  const { officeId, userId } = await seedOfficeUser();

  const nonAclPerf = await withRequestPerf(async () => {
    await database.batch([
      database.prepare(`
        INSERT INTO notification_event(
          id,office_id,event_type,payload_version,source_kind,source_id,source_version,actor_user_id,
          intended_recipients_json,data_json,dedupe_key,historical,push_eligible,created_at,expires_at
        ) VALUES(?,?, 'perf.test', 1, 'document', ?, NULL, ?, '[]', '{}', ?, 0, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '1 day')
      `).bind(randomUUID(), officeId, randomUUID(), userId, `perf:${randomUUID()}`),
    ]);
    return currentRequestPerf();
  });

  assert.equal(nonAclPerf?.dbBatches, 1);
  assert.equal(nonAclPerf?.dbAclLocks, 0);

  const caseId = randomUUID();
  const aclPerf = await withRequestPerf(async () => {
    await database.batch([
      database.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)')
        .bind(caseId, officeId, 'Caso ACL', userId),
    ]);
    return currentRequestPerf();
  });

  assert.equal(aclPerf?.dbBatches, 1);
  assert.equal(aclPerf?.dbAclLocks, 1);
});

test('AgentTrace.flush persists multiple events in a single bulk SQL statement without ACL lock', async () => {
  const { officeId, userId } = await seedOfficeUser();
  const conversationId = randomUUID();
  await testDb.prepare('INSERT INTO ai_conversation(id,office_id,user_id,title) VALUES(?,?,?,?)')
    .run(conversationId, officeId, userId, 'Conversa trace');

  const trace = new AgentTrace({ officeId, userId }, {
    conversationId,
    task: 'agent.chat',
    provider: 'openai',
    modelId: 'gpt-test',
  });
  await trace.open();
  trace.event('step', 'first', { step: 1 }, 12);
  trace.event('tool-call', 'k5_drive_list', { tab: 'cases' }, null);
  trace.event('tool-result', 'k5_drive_list', { ok: true }, 45);

  const perf = await withRequestPerf(async () => {
    await trace.flush();
    return currentRequestPerf();
  });

  assert.equal(perf?.dbQueries, 1, `Expected 1 bulk SQL statement for 3 trace events, got ${perf?.dbQueries}`);
  assert.equal(perf?.dbAclLocks, 0);

  const stored = await testDb.prepare('SELECT seq, kind, name, duration_ms FROM agent_trace_event WHERE trace_id = ? ORDER BY seq')
    .all<{ seq: number; kind: string; name: string | null; duration_ms: number | null }>(trace.id);
  assert.equal(stored.length, 3);
  assert.deepEqual(stored.map(row => [row.seq, row.kind, row.name, row.duration_ms]), [
    [0, 'step', 'first', 12],
    [1, 'tool-call', 'k5_drive_list', null],
    [2, 'tool-result', 'k5_drive_list', 45],
  ]);
});

test('resolveChatAttachments and claimChatAttachments batch multiple attachments in one SQL query each', async () => {
  const { officeId, userId } = await seedOfficeUser();
  const conversationId = randomUUID();
  await testDb.prepare('INSERT INTO ai_conversation(id,office_id,user_id,title) VALUES(?,?,?,?)')
    .run(conversationId, officeId, userId, 'Conversa anexos');

  const ids = [randomUUID(), randomUUID(), randomUUID()];
  for (const [index, id] of ids.entries()) {
    await testDb.prepare(`
      INSERT INTO ai_chat_attachment(id,conversation_id,office_id,user_id,storage_key,name,media_type,byte_size,extracted_text)
      VALUES(?,?,?,?,?,?,?,?,?)
    `).run(id, conversationId, officeId, userId, `key-${index}`, `doc-${index}.txt`, 'text/plain', 10, `texto ${index}`);
  }

  const messageId = randomUUID();
  const { rows, resolvePerf, claimPerf } = await withRequestPerf(async () => {
    const resolved = await resolveChatAttachments({ officeId, userId }, conversationId, messageId, ids);
    const resolvePerf = currentRequestPerf();
    await claimChatAttachments({ officeId, userId }, conversationId, messageId, resolved);
    const claimPerf = currentRequestPerf();
    return { rows: resolved, resolvePerf, claimPerf };
  });

  assert.deepEqual(rows.map(row => row.id), ids);
  assert.equal(resolvePerf?.dbQueries, 1, `Expected 1 SQL query to resolve 3 attachments, got ${resolvePerf?.dbQueries}`);
  assert.equal((claimPerf?.dbQueries ?? 0) - (resolvePerf?.dbQueries ?? 0), 1, 'Expected 1 SQL query to claim 3 attachments');
});

test('migration 0147 creates all composite performance indexes in the active schema', async () => {
  const expected = [
    'ai_conversation_owner_recent',
    'office_module_access_office_ends',
    'office_audit_event_office_action',
    'vault_document_case_status',
    'ai_artifact_owner_kind_recent',
    'artifact_verification_owner_status',
    'artifact_comment_owner_idx',
  ];
  const rows = await testDb.prepare(`
    SELECT indexname FROM pg_indexes
    WHERE schemaname = current_schema() AND indexname = ANY(?::text[])
  `).all<{ indexname: string }>(expected);
  assert.deepEqual(rows.map(row => row.indexname).sort(), [...expected].sort());
});
