import './test-setup';
import { postgresFixture } from './postgres-fixture';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { AiConnectionError, createAiConnection, updateAiConnection } from '../src/lib/ai-connections-core';
import { assignmentOverview, loadAssignmentSnapshot, planGroup, resolveLegacyRunModel, resolveTaskModelFromDatabase, updateModelAssignment, type AssignmentUpdate } from '../src/lib/ai-assignments-core';
import type { Database } from '../src/lib/database';

async function fixture() {
  const { db } = await postgresFixture();
  const admin = randomUUID(), office = randomUUID();
  await db.prepare('INSERT INTO user (id,email,name) VALUES (?,?,?)').run(admin, `${admin}@example.test`, 'Admin');
  await db.prepare('INSERT INTO office (id,name) VALUES (?,?)').run(office, 'Alfa Advocacia');
  return { db, admin, office, key: randomBytes(32) };
}

const set = (db: Database, admin: string, input: AssignmentUpdate) => updateModelAssignment(db, admin, input);
const explicit = (connectionId: string, modelId: string) => ({ mode: 'explicit' as const, connectionId, modelId });

test('a chosen connection that becomes unavailable fails with its reason instead of moving to another provider', async () => {
  const { db, admin, key } = await fixture();
  const oa = await createAiConnection(db, key, admin, { name: 'OpenAI', provider: 'openai', apiKey: 'sk-oa' });
  await createAiConnection(db, key, admin, { name: 'Anthropic', provider: 'anthropic', apiKey: 'sk-an' });
  await set(db, admin, { scope: 'group', target: 'summary', model: explicit(oa.id, 'gpt-6-luna'), effort: { mode: 'explicit', value: 'medium' } });
  await updateAiConnection(db, key, admin, oa.id, { enabled: false });
  await assert.rejects(resolveTaskModelFromDatabase(db, key, 'summary.email_digest'),
    (error) => error instanceof AiConnectionError && error.code === 'unavailable' && /Resumo e texto curto está desativada/.test(error.message));
  // Unassigned tasks still resolve: absence is not breakage.
  assert.equal((await resolveTaskModelFromDatabase(db, key, 'agent.chat')).provider, 'anthropic');
  const overview = await assignmentOverview(db);
  assert.ok(!overview.tasks.some(task => task.key === 'classification.injection_guard'));
  assert.equal(overview.groups.find(group => group.key === 'summary')?.plan.status, 'unavailable');
  assert.equal(planGroup('summary', await loadAssignmentSnapshot(db)).status, 'unavailable');
});

test('runs queued before 0030 keep their provider and model, with the effort OpenAI calls carried then', async () => {
  const { db, admin, key } = await fixture();
  await createAiConnection(db, key, admin, { name: 'OpenAI', provider: 'openai', apiKey: 'sk-oa' });
  const legacyRun = await resolveLegacyRunModel(db, key, 'drafting.section', 'openai', 'gpt-6-sol');
  assert.deepEqual([legacyRun.modelId, legacyRun.apiKey, legacyRun.effort], ['gpt-6-sol', 'sk-oa', 'xhigh']);
  await assert.rejects(resolveLegacyRunModel(db, key, 'drafting.section', 'anthropic', 'claude-sonnet-5'), (error) => error instanceof AiConnectionError && error.code === 'unavailable');
});

// ---------- The administration says what a change reaches ----------

test('changing the agent warns that the voice note follows it until transcription has a model', async () => {
  const { reach } = await import('../src/components/ai-task-models');
  const agent = { scope: 'group' as const, target: 'agent' };
  const none = new Map();
  assert.equal(reach(agent, none).voiceNote, true);
  assert.ok(!reach(agent, none).items.some(item => item.task === 'transcription.voice_note'), 'transcription is not in the agent chain');
  assert.equal(reach({ scope: 'group', target: 'extraction' }, none).voiceNote, false);
  const own = new Map([['group:transcription', { model: { mode: 'explicit' as const, connectionId: 'c', modelId: 'gpt-4o-mini-transcribe' }, effort: { mode: 'inherit' as const, value: null }, updatedAt: '' }]]);
  assert.equal(reach(agent, own).voiceNote, false);
});
