import { testDb as db } from './test-setup';
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { googleFixture } from './google-fixture';
import { recordingWriter } from './shared-writing-fixture';
import { createConversation } from '../src/lib/ai-store';
import { runCapability } from '../src/lib/agent-tools';
import { createAiConnection } from '../src/lib/ai-connections-core';
import { updateModelAssignment } from '../src/lib/ai-assignments-core';
import { parseCredentialKeyring } from '../src/lib/platform-crypto';
import { publishedCapabilities } from '../src/lib/capabilities/contracts';
import type { WorkspaceContext } from '../src/lib/application/context';

type Artifact = { id: string; title: string; content: string; version: number; validationIssues: unknown[] };

/** The conversation runs on one model and drafting on another; only the drafting one answers. */
async function fixture(t: TestContext, outputs: object[]) {
  const f = await googleFixture({ connect: false });
  const requests = await recordingWriter(t, f.userId, outputs);
  const writer = await db.prepare('SELECT id FROM ai_connection WHERE name=?').get<{ id: string }>(`Writer fixture ${f.userId}`);
  await updateModelAssignment(db, f.userId, { scope: 'group', target: 'drafting', model: { mode: 'explicit', connectionId: writer!.id, modelId: 'gpt-6-redator' }, effort: { mode: 'provider_default' } });
  const chat = await createAiConnection(db, parseCredentialKeyring(), f.userId, { name: `Chat ${randomUUID()}`, provider: 'openai', apiKey: 'sk-chat' });
  await updateModelAssignment(db, f.userId, { scope: 'group', target: 'agent', model: { mode: 'explicit', connectionId: chat.id, modelId: 'gpt-6-sol' }, effort: { mode: 'provider_default' } });
  const conversation = await createConversation(db, f.context);
  const agent: WorkspaceContext = { ...f.context, invocation: 'agent', conversationId: conversation.id, contentSources: [] };
  return { f, requests, agent };
}

test('the agent cannot write a document text of its own: its document tools go through the drafting model', () => {
  const agent = publishedCapabilities('agent');
  for (const name of ['k5_artifacts_create', 'k5_artifacts_edit', 'k5_artifacts_update'] as const) assert.ok(!agent.includes(name), name);
  for (const name of ['k5_artifacts_draft', 'k5_artifacts_revise', 'k5_gmail_summarize'] as const) assert.ok(agent.includes(name), name);
});

test('a petition asked in the chat is written by the drafting model, not the conversation\'s', async t => {
  const { requests, agent } = await fixture(t, [
    { content: '# Petição inicial\n\nA requerente pede a curatela de [NOME].', issues: [{ title: 'Nome da curatelada', reason: 'O material não traz o nome completo.' }] },
  ]);
  const { artifact } = await runCapability(agent, 'k5_artifacts_draft', {
    title: 'Petição inicial de curatela', instructions: 'Redija a petição inicial de curatela.', material: 'Laudo médico de 2026: incapacidade permanente.',
  }) as { artifact: Artifact };

  assert.equal(requests.length, 1);
  assert.equal(requests[0].body.model, 'gpt-6-redator');
  assert.match(JSON.stringify(requests[0].body), /Laudo médico de 2026/);
  assert.equal(artifact.content, '# Petição inicial\n\nA requerente pede a curatela de [NOME].');
  assert.deepEqual(artifact.validationIssues, [{ title: 'Nome da curatelada', reason: 'O material não traz o nome completo.' }]);
  const usage = await db.prepare("SELECT model_id, model_source FROM ai_usage WHERE user_id=? AND task='drafting.document'").get<{ model_id: string; model_source: string }>(agent.userId);
  assert.deepEqual(usage, { model_id: 'gpt-6-redator', model_source: 'group:drafting' });
});

test('a change asked in the chat is turned into edits by the drafting model', async t => {
  const { requests, agent } = await fixture(t, [
    { content: 'Dos fatos.\nO aluguel está atrasado.', issues: [] },
    { title: null, edits: [{ find: 'está atrasado', replace: 'está atrasado há 40 dias' }], issues: [] },
  ]);
  const created = (await runCapability(agent, 'k5_artifacts_draft', { title: 'Notificação', instructions: 'Notifique o atraso.' }) as { artifact: Artifact }).artifact;
  const { artifact } = await runCapability(agent, 'k5_artifacts_revise', { artifactId: created.id, version: created.version, instructions: 'Diga há quantos dias.', material: 'Vencido há 40 dias.' }) as { artifact: Artifact };

  assert.equal(requests.length, 2);
  assert.equal(requests[1].body.model, 'gpt-6-redator');
  assert.match(JSON.stringify(requests[1].body), /O aluguel está atrasado/);
  assert.equal(artifact.content, 'Dos fatos.\nO aluguel está atrasado há 40 dias.');
  assert.equal(artifact.version, 2);
});

test('a document the person wrote is changed through the drafting model too', async t => {
  const { f, requests, agent } = await fixture(t, [
    { title: null, edits: [{ find: 'Cláusula única.', replace: 'Cláusula primeira.' }], issues: [] },
  ]);
  const mine = (await runCapability(f.context, 'k5_artifacts_create', { title: 'Contrato', content: 'Cláusula única.' }) as { artifact: Artifact }).artifact;
  const { artifact } = await runCapability(agent, 'k5_artifacts_revise', { artifactId: mine.id, version: 1, instructions: 'Numere a cláusula.' }) as { artifact: Artifact };
  assert.equal(requests.length, 1);
  assert.equal(requests[0].body.model, 'gpt-6-redator');
  assert.equal(artifact.content, 'Cláusula primeira.');
  await assert.rejects(runCapability(agent, 'k5_artifacts_revise', { artifactId: mine.id, version: 1, instructions: 'De novo.' }), { code: 'CONFLICT' });
  assert.equal(requests.length, 1, 'a stale version is refused before the drafting model is called');
});
