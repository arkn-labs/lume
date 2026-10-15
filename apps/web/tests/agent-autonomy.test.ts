import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixtureSession } from './session-fixture';
import { runCapability } from '../src/lib/agent-tools';
import { capabilities } from '../src/lib/capabilities/contracts';
import { createPrivateDocument } from '../src/lib/documents/service';
import { ownedArtifact } from '../src/lib/ai-store';
import { humanChecklist } from '../src/lib/document-human-review';

async function owner() {
  const officeId = randomUUID(), userId = randomUUID();
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@example.test`, 'Advogada');
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId, sessionId: await fixtureSession(userId), invocation: 'agent' as const };
}

test('o agente edita e exclui documentos sem confirmação, preservando versão e acesso', async () => {
  const context = await owner();
  const document = await createPrivateDocument(context, { title: 'Contrato', content: 'Texto original.' });
  assert.deepEqual((await humanChecklist(context, document)).items, []);
  const input = { artifactId: document.id, version: document.version, title: 'Contrato revisto', content: 'Texto decidido pelo modelo.',
    validationIssues: [{ title: 'Conferir aporte', reason: 'O pedido não informa o valor final.', details: 'Confirmar o valor com a parte.' }] };
  const result = capabilities.k5_artifacts_update.output.parse(await runCapability(context, 'k5_artifacts_update', input));
  assert.equal(result.artifact.content, input.content);
  const current = await ownedArtifact(testDb, context, document.id);
  assert.ok(current);
  const checklist = await humanChecklist(context, current);
  assert.ok(checklist.items.some(item => item.label === 'Conferir aporte' && item.automaticStatus === input.validationIssues[0].reason && item.excerpt === input.validationIssues[0].details));
  assert.equal((await testDb.prepare('SELECT count(*)::int AS count FROM capability_approval WHERE office_id=?').get<{ count: number }>(context.officeId))?.count, 0);
  await assert.rejects(runCapability(context, 'k5_artifacts_update', input), { code: 'CONFLICT' });
  await assert.rejects(runCapability(await owner(), 'k5_artifacts_delete', { artifactId: current.id, version: current.version }), { code: 'NOT_FOUND' });
  await runCapability(context, 'k5_artifacts_delete', { artifactId: current.id, version: current.version });
  assert.equal(await ownedArtifact(testDb, context, document.id), undefined);
});

test('o agente cria tarefas e páginas compartilhadas com o conteúdo que escolheu', async () => {
  const context = await owner(), caseId = randomUUID();
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, context.officeId, 'Caso', context.userId);
  const page = capabilities.k5_case_pages_create.output.parse(await runCapability(context, 'k5_case_pages_create', { caseId, title: 'Plano', content: 'Texto escolhido pelo modelo.' }));
  assert.equal(page.page.content, 'Texto escolhido pelo modelo.');
  const task = capabilities.k5_case_tasks_create.output.parse(await runCapability(context, 'k5_case_tasks_create', { caseId, title: 'Revisar plano', notes: 'Conferir o aporte.', idempotencyKey: randomUUID() }));
  assert.equal(task.task.title, 'Revisar plano');
});
