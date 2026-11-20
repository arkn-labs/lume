import { testDb } from './test-setup';
import { fixtureSession } from './session-fixture';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { runCapability } from '../src/lib/agent-tools';
import { CapabilityError } from '../src/lib/capabilities/errors';
import { approvalIdFromMessage } from '../src/lib/application/approvals-service';
import { decideAgentApproval } from '../src/lib/application/agent-approvals';
import type { WorkspaceContext } from '../src/lib/application/context';

async function office() {
  const officeId = randomUUID(), userId = randomUUID(), caseId = randomUUID();
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@example.test`, 'Advogada');
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, officeId, 'Inventário', userId);
  const person: WorkspaceContext = { officeId, userId, sessionId: await fixtureSession(userId) };
  return { person, caseId, manual: { ...person, invocation: 'agent' as const, permissionMode: 'manual' as const }, complete: { ...person, invocation: 'agent' as const, permissionMode: 'complete' as const } };
}

async function proposal(promise: Promise<unknown>) {
  try { await promise; } catch (error) {
    assert.ok(error instanceof CapabilityError); assert.equal(error.code, 'APPROVAL_REQUIRED');
    const id = approvalIdFromMessage(error.message); assert.ok(id, 'the refusal names the proposal'); return id;
  }
  assert.fail('expected the action to wait for Confirmar');
}

const caseNamed = (officeId: string, name: string) =>
  testDb.prepare('SELECT id FROM vault_case WHERE office_id=? AND name=? AND deleted_at IS NULL').get<{ id: string }>(officeId, name);

test('modo Manual: a write waits for Confirmar, runs once when confirmed and cannot be replayed', async () => {
  const { person, manual } = await office();
  const name = `Despejo ${randomUUID().slice(0, 8)}`;
  const id = await proposal(runCapability(manual, 'k5_vault_create_case', { name }));
  assert.equal(await caseNamed(person.officeId, name), undefined, 'nothing ran before Confirmar');
  const decided = await decideAgentApproval(person, id, 'confirm');
  assert.equal(decided.state, 'confirmed', decided.result);
  assert.ok(await caseNamed(person.officeId, name));
  await assert.rejects(runCapability({ ...manual, manualApprovalId: id }, 'k5_vault_create_case', { name }), { code: 'CONFLICT' });
});

test('modo Manual: an action with its own confirmation is asked once and runs on Confirmar', async () => {
  const { person, manual, caseId } = await office();
  const id = await proposal(runCapability(manual, 'k5_vault_delete_case', { caseId }));
  const decided = await decideAgentApproval(person, id, 'confirm');
  assert.equal(decided.state, 'confirmed', decided.result);
  assert.equal((await testDb.prepare('SELECT deleted_at FROM vault_case WHERE id=?').get<{ deleted_at: string | null }>(caseId))?.deleted_at !== null, true);
});

test('modo Manual: a case task waits for Confirmar and is created when confirmed', async () => {
  const { person, manual, caseId } = await office();
  const title = `Ligar para o cliente ${randomUUID().slice(0, 8)}`;
  const id = await proposal(runCapability(manual, 'k5_case_tasks_create', { caseId, title, idempotencyKey: randomUUID() }));
  const task = () => testDb.prepare("SELECT id FROM agenda_activity WHERE case_id=? AND title=? AND visibility='case'").get<{ id: string }>(caseId, title);
  assert.equal(await task(), undefined, 'nothing ran before Confirmar');
  const decided = await decideAgentApproval(person, id, 'confirm');
  assert.equal(decided.state, 'confirmed', decided.result);
  assert.ok(await task());
});

test('modo Manual: reads run directly, and Cancelar leaves everything as it was', async () => {
  const { person, manual } = await office();
  const listed = await runCapability(manual, 'k5_vault_list_cases', {}) as { cases: unknown[] };
  assert.equal(listed.cases.length, 1);
  const name = `Cobrança ${randomUUID().slice(0, 8)}`;
  const id = await proposal(runCapability(manual, 'k5_vault_create_case', { name }));
  assert.equal((await decideAgentApproval(person, id, 'cancel')).state, 'cancelled');
  assert.equal(await caseNamed(person.officeId, name), undefined);
});

test('Por alçada: a routine write runs without a proposal, even when the mode is omitted', async () => {
  const { person } = await office();
  const name = `Alimentos ${randomUUID().slice(0, 8)}`;
  await runCapability({ ...person, invocation: 'agent' }, 'k5_vault_create_case', { name });
  assert.ok(await caseNamed(person.officeId, name));
  assert.equal((await testDb.prepare('SELECT count(*)::int AS count FROM capability_approval WHERE office_id=?').get<{ count: number }>(person.officeId))?.count, 0);
});

test('Por alçada: a private folder is routine, but opening access requires confirmation', async () => {
  const { person, complete, caseId } = await office();
  const { folder } = await runCapability(complete, 'k5_vault_create_folder', {
    caseId, name: 'Minutas', visibility: 'private',
  }) as { folder: { id: string } };
  const visibility = async () => {
    const result = await runCapability(person, 'k5_vault_list_folders', { caseId }) as { folders: { id: string; visibility: string }[] };
    return result.folders.find(item => item.id === folder.id)?.visibility;
  };
  const id = await proposal(runCapability(complete, 'k5_vault_update_folder_access', { folderId: folder.id, visibility: 'public' }));
  assert.equal(await visibility(), 'private');
  const confirmed = await decideAgentApproval(person, id, 'confirm');
  assert.equal(confirmed.state, 'confirmed', confirmed.result);
  assert.equal(await visibility(), 'public');
});

test('Por alçada: permanent deletion has no effect before confirmation', async () => {
  const { person, complete, caseId } = await office();
  const id = await proposal(runCapability(complete, 'k5_vault_delete_case', { caseId }));
  assert.equal((await runCapability(person, 'k5_vault_list_cases', {}) as { cases: unknown[] }).cases.length, 1);
  const confirmed = await decideAgentApproval(person, id, 'confirm');
  assert.equal(confirmed.state, 'confirmed', confirmed.result);
  assert.equal((await runCapability(person, 'k5_vault_list_cases', {}) as { cases: unknown[] }).cases.length, 0);
});
