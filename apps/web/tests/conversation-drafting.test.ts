import { testDb as db } from './test-setup';
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { googleFixture } from './google-fixture';
import { recordingWriter } from './shared-writing-fixture';
import { createConversation, ownedArtifact } from '../src/lib/ai-store';
import { decideHumanReview, humanChecklist } from '../src/lib/document-human-review';
import { runCapability } from '../src/lib/agent-tools';
import { createAiConnection } from '../src/lib/ai-connections-core';
import { updateModelAssignment } from '../src/lib/ai-assignments-core';
import { parseCredentialKeyring } from '../src/lib/platform-crypto';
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

test('the comments whose replies were sent are resolved once the Lume revises the document', async t => {
  const { agent } = await fixture(t, [
    { content: 'Pede a gratuidade da justiça.', issues: [{ title: 'Gratuidade', reason: 'Falta a declaração de hipossuficiência.', quote: 'gratuidade' }, { title: 'Valor da causa', reason: 'O material não traz o valor.', quote: null }] },
    { title: null, edits: [{ find: 'da justiça.', replace: 'da justiça, conforme a declaração anexa (doc. 3).' }], issues: [] },
  ]);
  const created = (await runCapability(agent, 'k5_artifacts_draft', { title: 'Petição', instructions: 'Redija.' }) as { artifact: Artifact }).artifact;
  const row = await ownedArtifact(db, agent, created.id);
  assert.ok(row);
  const [gratuidade, valor] = (await humanChecklist(agent, row)).items;
  await decideHumanReview(agent, row, { version: row.version, itemKey: gratuidade.key, decision: 'needs_adjustment', note: 'A declaração é o doc. 3.', revision: 0 });
  const { artifact } = await runCapability(agent, 'k5_artifacts_revise', { artifactId: created.id, version: created.version, instructions: 'Cite a declaração.' }) as { artifact: Artifact };
  const revised = await ownedArtifact(db, agent, artifact.id);
  assert.ok(revised);
  const items = (await humanChecklist(agent, revised)).items;
  assert.deepEqual(items.map(item => [item.label, item.decision, item.note]), [['Gratuidade', 'confirmed', 'A declaração é o doc. 3.'], ['Valor da causa', 'pending', '']]);
  assert.equal(valor.quote, null);
});
