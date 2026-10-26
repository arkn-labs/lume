import { fixtureSession } from './session-fixture';
import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createAiConnection } from '../src/lib/ai-connections-core';
import { loadAssignmentSnapshot, pinRunModelPlan, updateModelAssignment } from '../src/lib/ai-assignments-core';
import { processNextRun, RUN_TASKS } from '../src/lib/document-workflows';
import { artifactPolicy, observeDocument, uncertainPolicy } from '../src/lib/content-policy';
import { parseCredentialKeyring } from '../src/lib/platform-crypto';

test('a resumed real background chronology commits its immutable policy, sampled text and result together', async () => {
  const officeId = randomUUID(), userId = randomUUID(), documentId = randomUUID(), chunkId = randomUUID(), runId = randomUUID();
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, userId+'@background.test', 'Pessoa');
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Background');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  await testDb.prepare("INSERT INTO vault_document(id,office_id,scope,original_name,stored_name,mime_type,byte_size,sha256,status,created_by) VALUES(?,?,'library','fatos.txt',?,'text/plain',40,'hash','ready',?)").run(documentId, officeId, documentId, userId);
  await testDb.prepare("INSERT INTO vault_document_version(id,office_id,document_id,version,original_name,stored_name,mime_type,byte_size,sha256,created_by,is_active) VALUES(?,?,?,1,'fatos.txt',?,'text/plain',40,'hash',?,1)").run(randomUUID(), officeId, documentId, documentId, userId);
  await testDb.prepare('INSERT INTO vault_document_chunk(id,document_id,office_id,ordinal,stable_reference,content) VALUES(?,?,?,0,?,?)').run(chunkId, documentId, officeId, 'parágrafo:1', 'O contrato foi assinado em 01/03/2026.');
  const connection = await createAiConnection(testDb, parseCredentialKeyring(), userId, { name: 'Background '+runId, provider: 'cliproxyapi', apiKey: 'synthetic-background-key' });
  for (const target of RUN_TASKS.chronology) await updateModelAssignment(testDb, userId, { scope: 'task', target, model: { mode: 'explicit', connectionId: connection.id, modelId: 'gpt-6-luna' }, effort: { mode: 'inherit' } });
  const plan = pinRunModelPlan(await loadAssignmentSnapshot(testDb), RUN_TASKS.chronology);
  await testDb.prepare('UPDATE vault_document SET extracted_version=1,extracted_sha256=sha256 WHERE id=?').run(documentId);
  const source = await observeDocument(userId, documentId);
  const input = { authority: {sessionId: await fixtureSession(userId)}, kind: 'chronology', documentIds: [documentId], instructions: 'Cronologia', researchReferenceIds: [], approvedCitationIds: [], contentPolicy: uncertainPolicy(userId, [source.policy]) };
  await testDb.prepare("INSERT INTO ai_run(id,office_id,user_id,kind,input,model_provider,model_id,model_plan) VALUES(?,?,?,'chronology',?,'cliproxyapi','gpt-6-luna',?)").run(runId, officeId, userId, JSON.stringify(input), JSON.stringify(plan));
  await testDb.prepare('INSERT INTO ai_checkpoint(run_id,step_key,result) VALUES(?,?,?)').run(runId, 'extract:'+chunkId, JSON.stringify({
    events: [{ date: '2026-03-01', description: 'Contrato assinado.', quote: 'O contrato foi assinado' }], gaps: [], sourceId: chunkId, sourceLabel: 'fatos.txt — parágrafo:1',
  }));
  assert.equal(await processNextRun(), true);
  const run = await testDb.prepare('SELECT status,artifact_id,error FROM ai_run WHERE id=?').get<{ status: string; artifact_id: string; error: string | null }>(runId);
  assert.equal(run?.status, 'completed', run?.error ?? '');
  const policy = await artifactPolicy({ userId, officeId }, run!.artifact_id);
  assert.equal(policy.eligible, false); assert.deepEqual(policy.owners, [userId]);
  assert.ok(policy.observed.some(pin => pin.id === documentId && pin.version === '1'));
  assert.ok(await testDb.prepare('SELECT 1 FROM ai_artifact_version WHERE artifact_id=? AND content_policy IS NOT NULL').get(run!.artifact_id));
  assert.ok(await testDb.prepare('SELECT 1 FROM ai_artifact_policy WHERE artifact_id=? AND version=1').get(run!.artifact_id));
});
