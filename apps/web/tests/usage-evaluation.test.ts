import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { ensureOfficeForUser } from '../src/lib/offices';
import { fixtureSession } from './session-fixture';
import { createConversation, saveMessages } from '../src/lib/ai-store';
import { createPrivateDocument, updatePrivateDocument, deletePrivateDocument } from '../src/lib/documents/service';
import { clearMemory } from '../src/lib/agent-memory';
import { recordMemoryExample } from '../src/lib/usage-evaluation/record';
import { exportUsageDataset, listUsageExamples, reviewUsageExample } from '../src/lib/usage-evaluation/service';
import { chronologyChanges } from '../src/lib/usage-evaluation/chronology';
import { CapabilityError } from '../src/lib/capabilities/errors';
import type { WorkspaceContext } from '../src/lib/application/context';

async function person(): Promise<WorkspaceContext> {
  const userId = randomUUID();
  await db.prepare('INSERT INTO "user"(id,name,email) VALUES(?,?,?)').run(userId, 'Ana', `${userId}@evaluation.test`);
  const { officeId } = await ensureOfficeForUser(db, { id: userId, officeName: 'Escritório de avaliação' });
  return { userId, officeId, sessionId: await fixtureSession(userId) };
}
const chronology = (date: string) => `# Cronologia\n\n## ${date}\n\nAssinatura do contrato\n\n> O contrato foi assinado em 12/03/2022.\n\nFonte: contrato.pdf`;
async function generatedChronology(owner: WorkspaceContext, title: string) {
  const runId = randomUUID(), runLease = randomUUID();
  await db.prepare(`INSERT INTO ai_run(id,office_id,user_id,kind,input,status,lease_token,lease_until,model_id)
    VALUES(?,?,?,'chronology','{}','running',?,?,?)`).run(runId, owner.officeId, owner.userId, runLease, Date.now() + 300_000, 'fixture-model');
  const document = await createPrivateDocument(owner, { title, kind: 'chronology', content: chronology('11/03/2022'), runId, runLease });
  await db.prepare("UPDATE ai_run SET status='completed',progress=100,artifact_id=? WHERE id=?").run(document.id, runId);
  return document;
}

test('a human date correction becomes a private candidate, then a reviewed export, and disappears with its document', async () => {
  const owner = await person(), outsider = await person();
  const document = await generatedChronology(owner, 'Cronologia do contrato');
  await updatePrivateDocument(owner, { id: document.id, title: document.title, content: chronology('12/03/2022'), version: 1, snapshot: false });
  const [example] = await listUsageExamples(owner);
  assert.ok(example);
  assert.equal(example.kind, 'chronology');
  assert.equal(example.review.kind, 'pending');
  assert.deepEqual(example.observed, { before: '2022-03-11', after: '2022-03-12' });
  assert.equal((await exportUsageDataset(owner)).examples.length, 0, 'an edit is not an approved answer');
  assert.deepEqual(await listUsageExamples(outsider), []);
  await assert.rejects(reviewUsageExample(outsider, { id: example.id, kind: 'chronology', inputDigest: example.inputDigest, version: 0, label: 'confirmed' }),
    error => error instanceof CapabilityError && error.code === 'NOT_FOUND');
  await reviewUsageExample(owner, { id: example.id, kind: 'chronology', inputDigest: example.inputDigest, version: 0, label: 'confirmed' });
  const exported = await exportUsageDataset(owner);
  assert.equal(exported.examples.length, 1);
  assert.equal(exported.examples[0].expected, '2022-03-12');
  assert.equal(exported.examples[0].questionVersion, 'lume-usage-evaluation-v1');
  assert.equal(exported.examples[0].source.kind, 'chronology');
  assert.deepEqual(exported.examples[0].observed, { before: '2022-03-11', after: '2022-03-12' });
  await assert.rejects(reviewUsageExample(owner, { id: example.id, kind: 'chronology', inputDigest: example.inputDigest, version: 0, label: 'skip' }),
    error => error instanceof CapabilityError && error.code === 'CONFLICT');
  await deletePrivateDocument(owner, { artifactId: document.id, version: 2 });
  assert.deepEqual(await listUsageExamples(owner), []);
  assert.equal((await exportUsageDataset(owner)).examples.length, 0);
});

test('memory candidates retain source references, deduplicate retries, reject edited messages and obey forgetting', async () => {
  const owner = await person();
  const conversation = await createConversation(db, owner), messageId = randomUUID();
  const text = 'Prefiro minutas objetivas, sem linguagem rebuscada.';
  await saveMessages(db, owner, conversation.id, [{ id: messageId, role: 'user', parts: [{ type: 'text', text }] }]);
  const request = { conversationId: conversation.id, messageId, text, changed: true, requestedModel: 'fixture-model' };
  await recordMemoryExample(owner, request);
  await recordMemoryExample(owner, { ...request, changed: false });
  const examples = await listUsageExamples(owner);
  assert.equal(examples.length, 1);
  assert.equal(examples[0].kind, 'memory');
  const stored = await db.prepare('SELECT source_meta,input_digest FROM usage_evaluation_example WHERE id=?').get(examples[0].id);
  assert.doesNotMatch(JSON.stringify(stored), /Prefiro|minutas/, 'the collector does not duplicate message content');
  await reviewUsageExample(owner, { id: examples[0].id, kind: 'memory', inputDigest: examples[0].inputDigest, version: 0, label: 'remember' });
  assert.equal((await exportUsageDataset(owner)).examples[0].expected, 'remember');
  await saveMessages(db, owner, conversation.id, [{ id: messageId, role: 'user', parts: [{ type: 'text', text: 'Hoje responda de forma resumida.' }] }]);
  assert.deepEqual(await listUsageExamples(owner), [], 'a changed message invalidates its prior review');
  await recordMemoryExample(owner, request);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM usage_evaluation_example WHERE conversation_id=?').get<{ n: number }>(conversation.id))?.n, 1);
  await clearMemory(owner);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM usage_evaluation_example WHERE conversation_id=?').get<{ n: number }>(conversation.id))?.n, 0);
});

test('partial dates stay partial and ambiguous or impossible dates do not become labels', () => {
  const changes = chronologyChanges(chronology('03/2022 (data parcial)'), chronology('12/03/2022'));
  assert.equal(changes[0].observed.before, '2022-03');
  assert.deepEqual(chronologyChanges(chronology('11/03/2022'), chronology('31/02/2022')), []);
  const ambiguous = `${chronology('11/03/2022')}\n\n## 12/03/2022\n\nAssinatura do contrato\n\n> O contrato foi assinado em 12/03/2022.\n\nFonte: contrato.pdf`;
  assert.deepEqual(chronologyChanges(chronology('11/03/2022'), ambiguous), []);
});

test('another person cannot borrow the owner office to read or label an example, and revoked sessions cannot export it', async () => {
  const owner = await person(), colleague = await person();
  const document = await generatedChronology(owner, 'Cronologia particular');
  await updatePrivateDocument(owner, { id: document.id, title: document.title, content: chronology('12/03/2022'), version: 1 });
  const [example] = await listUsageExamples(owner);
  const sameOffice = { ...colleague, officeId: owner.officeId };
  await assert.rejects(listUsageExamples(sameOffice), { code: 'FORBIDDEN' });
  await assert.rejects(reviewUsageExample(sameOffice, { id: example.id, kind: 'chronology', inputDigest: example.inputDigest, version: 0, label: 'confirmed' }), { code: 'FORBIDDEN' });
  await db.prepare('DELETE FROM session WHERE id=?').run(owner.sessionId);
  await assert.rejects(exportUsageDataset(owner), { code: 'UNAUTHENTICATED' });
});

test('repeated inputs with conflicting human answers stay out of the exported dataset', async () => {
  const owner = await person(), text = 'Faça uma minuta curta.';
  for (const label of ['remember', 'temporary'] as const) {
    const conversation = await createConversation(db, owner), messageId = randomUUID();
    await saveMessages(db, owner, conversation.id, [{ id: messageId, role: 'user', parts: [{ type: 'text', text }] }]);
    await recordMemoryExample(owner, { conversationId: conversation.id, messageId, text, changed: false, requestedModel: 'fixture-model' });
    const example = (await listUsageExamples(owner)).find(value => value.review.kind === 'pending')!;
    await reviewUsageExample(owner, { id: example.id, kind: 'memory', inputDigest: example.inputDigest, version: 0, label });
  }
  const dataset = await exportUsageDataset(owner);
  assert.equal(dataset.examples.length, 0);
  assert.equal(dataset.conflictingInputs, 1);
});
