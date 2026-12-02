import './test-setup';
import { postgresFixture } from './postgres-fixture';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { modelFor, modelProviderOptions } from '../src/lib/ai-providers';
import { modelModalities, modelReadsPdf, chatHearsAudio } from '../src/lib/ai-modalities';
import { createAiConnection } from '../src/lib/ai-connections-core';
import { loadAssignmentSnapshot, planTask, updateModelAssignment } from '../src/lib/ai-assignments-core';
import { embedTexts } from '../src/lib/knowledge/embedding-provider';

const completion = {
  id: 'chatcmpl-test', object: 'chat.completion', created: 1, model: 'global.amazon.ergo-1.0',
  choices: [{ index: 0, message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 4, completion_tokens: 1, total_tokens: 5 },
};

test('Ergo calls Bedrock Chat Completions in São Paulo with the connection key and the task effort', async t => {
  const requests: Request[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(new Request(input, init));
    return Response.json(completion);
  });
  const model = modelFor({ provider: 'bedrock', modelId: 'global.amazon.ergo-1.0', apiKey: 'synthetic-bedrock' });
  const result = await model.doGenerate({
    prompt: [{ role: 'user', content: [{ type: 'text', text: 'Oi' }] }],
    providerOptions: modelProviderOptions('bedrock', 'minimal'),
  });
  assert.deepEqual(result.content, [{ type: 'text', text: 'OK' }]);
  assert.deepEqual([requests[0].url, requests[0].headers.get('authorization'), requests[0].redirect],
    ['https://bedrock-runtime.sa-east-1.amazonaws.com/openai/v1/chat/completions', 'Bearer synthetic-bedrock', 'manual']);
  const body = await requests[0].json();
  assert.equal(body.model, 'global.amazon.ergo-1.0');
  assert.equal(body.reasoning_effort, 'low');
  assert.equal(modelProviderOptions('bedrock', null), undefined);
});

test('a Bedrock redirect fails without sending the key to the destination', async t => {
  const destinations: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    destinations.push(new Request(input, init).url);
    return new Response(null, { status: 307, headers: { location: 'https://other.example/chat/completions' } });
  });
  const model = modelFor({ provider: 'bedrock', modelId: 'global.amazon.ergo-1.0', apiKey: 'synthetic-secret' });
  await assert.rejects(async () => model.doGenerate({ prompt: [{ role: 'user', content: [{ type: 'text', text: 'Oi' }] }] }), /redirect refused/);
  assert.deepEqual(destinations, ['https://bedrock-runtime.sa-east-1.amazonaws.com/openai/v1/chat/completions']);
});

test('Bedrock answers only assigned tasks and never transcription', async () => {
  const { db } = await postgresFixture();
  const actor = randomUUID();
  await db.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(actor, `${actor}@test.local`, 'Admin');
  const connection = await createAiConnection(db, randomBytes(32), actor, { name: 'Bedrock', provider: 'bedrock', apiKey: 'synthetic-bedrock' });
  assert.equal(planTask('summary.email_digest', await loadAssignmentSnapshot(db)).status, 'unconfigured');
  await updateModelAssignment(db, actor, { scope: 'group', target: 'summary', model: { mode: 'explicit', connectionId: connection.id, modelId: 'global.amazon.ergo-1.0' }, effort: { mode: 'provider_default' } });
  const plan = planTask('summary.email_digest', await loadAssignmentSnapshot(db));
  assert.ok(plan.status === 'ready');
  assert.equal(plan.provider, 'bedrock');
  assert.equal(planTask('agent.chat', await loadAssignmentSnapshot(db)).status, 'unconfigured');
  await assert.rejects(updateModelAssignment(db, actor, { scope: 'task', target: 'transcription.voice_note', model: { mode: 'explicit', connectionId: connection.id, modelId: 'global.amazon.ergo-1.0' }, effort: { mode: 'provider_default' } }), /não oferece transcrição/);
});

test('Ergo is text only and offers no embeddings', async () => {
  assert.deepEqual(modelModalities('bedrock', 'global.amazon.ergo-1.0'), { image: false, audio: false });
  assert.equal(chatHearsAudio('bedrock', 'global.amazon.ergo-1.0'), false);
  assert.equal(modelReadsPdf('bedrock', 'global.amazon.ergo-1.0'), false);
  await assert.rejects(embedTexts({ provider: 'bedrock', modelId: 'global.amazon.ergo-1.0', apiKey: 'synthetic', connectionId: 'bedrock' }, ['Texto']), /não é compatível|não oferece/);
});
