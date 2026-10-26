import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { authStore } from '../src/lib/database';
import { createAiConnection } from '../src/lib/ai-connections-core';
import { updateModelAssignment } from '../src/lib/ai-assignments-core';

// The Worker's AI binding, as the Whisper fallback reads it from `cloudflare:workers`.
const calls: { model: string; input: { audio: string; language: string } }[] = [];
(globalThis as typeof globalThis & { lumeTestWorkersAi?: unknown }).lumeTestWorkersAi = {
  async run(model: string, input: { audio: string; language: string }) { calls.push({ model, input }); return { text: '  Inclua o prazo de quinze dias.  ' }; },
};
const shim = 'export const env = { LUME_HELP_AI: globalThis.lumeTestWorkersAi };';
const hooks = registerHooks({ resolve(specifier, context, next) {
  return specifier === 'cloudflare:workers' ? { url: `data:text/javascript,${encodeURIComponent(shim)}`, shortCircuit: true } : next(specifier, context);
} });
after(() => hooks.deregister());

test('with only Claude on the platform, Whisper on Workers AI transcribes the voice note; a task turned off stays off', async () => {
  const pool = await authStore();
  (globalThis as typeof globalThis & { k5Postgres?: { database: typeof db; store: typeof pool } }).k5Postgres = { database: db, store: pool };
  const { planTaskModel } = await import('../src/lib/ai-connections');
  const { transcribeVoiceNote, voiceNoteAvailable, TranscriptionError } = await import('../src/lib/audio-transcription');
  const admin = randomUUID(), officeId = randomUUID();
  await db.prepare('INSERT INTO "user" (id,email,name) VALUES (?,?,?)').run(admin, `${admin}@example.test`, 'Pessoa');
  await db.prepare('INSERT INTO office (id,name) VALUES (?,?)').run(officeId, 'Escritório Whisper');
  await createAiConnection(db, Buffer.from(process.env.K5_CREDENTIALS_KEY!, 'base64'), admin, { name: 'Anthropic', provider: 'anthropic', apiKey: 'sk-ant-test' });

  const plan = await planTaskModel('transcription.voice_note');
  assert.deepEqual(plan.status === 'disabled' && plan.reason, 'unsupported');
  assert.equal(await voiceNoteAvailable(plan), true);

  const audio = { mediaType: 'audio/webm', bytes: Buffer.from('gravação sintética') };
  assert.equal(await transcribeVoiceNote({ officeId, userId: admin }, audio), 'Inclua o prazo de quinze dias.');
  assert.deepEqual(calls.map(call => [call.model, call.input.audio, call.input.language]),
    [['@cf/openai/whisper-large-v3-turbo', audio.bytes.toString('base64'), 'pt']]);
  const usage = await db.prepare('SELECT provider, model_id, connection_id, status, cost_usd FROM ai_usage WHERE office_id=?').all(officeId);
  assert.deepEqual(usage, [{ provider: 'cloudflare', model_id: '@cf/openai/whisper-large-v3-turbo', connection_id: 'workers-ai', status: 'completed', cost_usd: null }]);

  await updateModelAssignment(db, admin, { scope: 'task', target: 'transcription.voice_note', model: { mode: 'disabled' }, effort: { mode: 'inherit' } });
  assert.equal(await voiceNoteAvailable(await planTaskModel('transcription.voice_note')), false);
  await assert.rejects(transcribeVoiceNote({ officeId, userId: admin }, audio), (error) => error instanceof TranscriptionError && error.reason === 'unsupported');
  assert.equal(calls.length, 1);
});
