import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { runCapability } from '../src/lib/agent-tools';
import { createConversation } from '../src/lib/ai-store';
import { artifactCaseId, caseArtifacts } from '../src/lib/case-artifacts';
import { publishedCapabilities } from '../src/lib/capabilities/contracts';
import type { WorkspaceContext } from '../src/lib/application/context';

async function fixture() {
  const officeId = randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório');
  const userId = randomUUID();
  await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@test.local`, 'Advogada');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  const lawyer: WorkspaceContext = { officeId, userId };
  const first = await createConversation(testDb, lawyer);
  const second = await createConversation(testDb, lawyer);
  const agent = (conversationId: string): WorkspaceContext => ({ ...lawyer, invocation: 'agent', conversationId });
  return { lawyer, agent, first: first.id, second: second.id };
}
type Artifact = { id: string; title: string; content: string; version: number; validationIssues: string[] };
const run = async (context: WorkspaceContext, name: 'k5_artifacts_create' | 'k5_artifacts_edit', input: unknown) =>
  (await runCapability(context, name, input) as { artifact: Artifact }).artifact;

test('artifact edits: the agent refines its own document in the same conversation without asking', async () => {
  const { agent, first } = await fixture();
  const result = await runCapability(agent(first), 'k5_artifacts_create', { title: 'Notificação', content: 'Prezado,\nO aluguel está atrasado.\nConforme art. 9 da Lei 8.245.' }) as
    { artifact: Artifact; citations: { status: string; total: number; toReview: number; noSource: number } };
  const created = result.artifact;
  assert.equal(created.version, 1);

  assert.equal(created.content, 'Prezado,\nO aluguel está atrasado.\nConforme art. 9 da Lei 8.245.');
  assert.deepEqual(created.validationIssues, []);
  assert.deepEqual({ total: result.citations.total, toReview: result.citations.toReview, noSource: result.citations.noSource }, { total: 1, toReview: 1, noSource: 1 });
  const review = await testDb.prepare('SELECT artifact_version, items FROM artifact_citation_review WHERE artifact_id=?').get(created.id) as { artifact_version: number; items: string };
  assert.equal(review.artifact_version, 1);
  assert.deepEqual((JSON.parse(review.items) as Array<{ text: string; status: string }>).map(item => [item.text, item.status]), [['art. 9 da Lei 8.245', 'no_source']]);
  const row = await testDb.prepare('SELECT kind, conversation_id, created_by_agent, run_id FROM ai_artifact WHERE id=?').get(created.id);
  assert.deepEqual(row, { kind: 'document', conversation_id: first, created_by_agent: true, run_id: null });

  const edited = await run(agent(first), 'k5_artifacts_edit', { artifactId: created.id, version: 1, edits: [{ find: 'está atrasado', replace: 'está atrasado há 40 dias' }] });
  assert.equal(edited.version, 2);
  assert.match(edited.content, /há 40 dias/);
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM ai_artifact_version WHERE artifact_id=?').get(created.id) as { n: number }).n, 2);
  await assert.rejects(runCapability(agent(first), 'k5_artifacts_edit', { artifactId: created.id, version: 1, edits: [{ find: 'Prezado', replace: 'Caro' }] }), { code: 'CONFLICT' });
  await assert.rejects(runCapability(agent(first), 'k5_artifacts_edit', { artifactId: created.id, version: 2, edits: [{ find: 'inexistente', replace: 'x' }] }), { code: 'INVALID' });
});

test('artifact edits: the agent edits its own HTML page with exact replacements', async () => {
  const { agent, first } = await fixture();
  assert.ok(publishedCapabilities('agent').includes('k5_artifacts_edit'));
  const { artifact: page } = await runCapability(agent(first), 'k5_artifacts_page', {
    title: 'Comparativo', html: '<!doctype html><html><body><strong>Antes</strong></body></html>',
  }) as { artifact: Artifact };

  const edited = await run(agent(first), 'k5_artifacts_edit', {
    artifactId: page.id, version: page.version, edits: [{ find: '<strong>Antes</strong>', replace: '<strong>Depois</strong>' }],
  });
  assert.equal(edited.version, 2);
  assert.match(edited.content, /<strong>Depois<\/strong>/);
});

test('artifact edits: the list puts this conversation first, and the tools stay off WebMCP', async () => {
  const { agent, first, second } = await fixture();
  const mine = await run(agent(first), 'k5_artifacts_create', { title: 'Desta conversa', content: 'a' });
  await run(agent(second), 'k5_artifacts_create', { title: 'De outra conversa', content: 'b' });
  const { artifacts } = await runCapability(agent(first), 'k5_artifacts_list', {}) as { artifacts: Array<{ id: string; inThisConversation: boolean }> };
  assert.equal(artifacts[0].id, mine.id);
  assert.deepEqual(artifacts.map(item => item.inThisConversation), [true, false]);
  const webmcp = publishedCapabilities('webmcp');
  for (const name of ['k5_artifacts_create', 'k5_artifacts_edit', 'k5_artifacts_list'] as const) assert.ok(!webmcp.includes(name));
});

test('artifact edits: "Novo documento" creates a blank document only on the person\'s request, in a case of their own office', async () => {
  const { lawyer, agent, first } = await fixture();
  assert.ok(!publishedCapabilities('agent').includes('k5_artifacts_create'));

  const blank = await run(lawyer, 'k5_artifacts_create', { title: 'Documento sem título', blank: true });
  assert.equal(blank.content, '');
  assert.equal(blank.version, 1);
  assert.deepEqual(await testDb.prepare('SELECT kind, conversation_id, created_by_agent, drive_folder_id FROM ai_artifact WHERE id=?').get(blank.id),
    { kind: 'document', conversation_id: null, created_by_agent: false, drive_folder_id: null });

  // Text is still required without the explicit option, a blank one takes none, and the agent never asks for one.
  await assert.rejects(runCapability(lawyer, 'k5_artifacts_create', { title: 'Vazio', content: '   ' }), { name: 'ZodError' });
  await assert.rejects(runCapability(lawyer, 'k5_artifacts_create', { title: 'Vazio' }), { name: 'ZodError' });
  await assert.rejects(runCapability(lawyer, 'k5_artifacts_create', { title: 'Misto', blank: true, content: 'texto' }), { name: 'ZodError' });
  await assert.rejects(runCapability(agent(first), 'k5_artifacts_create', { title: 'Documento sem título', blank: true }), { code: 'INVALID' });

  const caseId = randomUUID();
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, lawyer.officeId, 'Despejo', lawyer.userId);
  const inCase = await run(lawyer, 'k5_artifacts_create', { title: 'Documento sem título', blank: true, caseId });
  assert.deepEqual((await caseArtifacts(lawyer, caseId)).map(item => [item.id, item.place]), [[inCase.id, 'private']]);
  assert.deepEqual(await artifactCaseId(lawyer, inCase.id), { caseId, caseName: 'Despejo' });
  assert.equal(await artifactCaseId(lawyer, blank.id), null);

  // A client-supplied case of another office is not found, and nothing is created.
  const other = await fixture();
  const foreignCase = randomUUID();
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(foreignCase, other.lawyer.officeId, 'Alheio', other.lawyer.userId);
  const before = (await testDb.prepare('SELECT count(*) AS n FROM ai_artifact WHERE office_id=?').get(lawyer.officeId) as { n: number }).n;
  await assert.rejects(runCapability(lawyer, 'k5_artifacts_create', { title: 'Documento sem título', blank: true, caseId: foreignCase }), { code: 'NOT_FOUND' });
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM ai_artifact WHERE office_id=?').get(lawyer.officeId) as { n: number }).n, before);
});
