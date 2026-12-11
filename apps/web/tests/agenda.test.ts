import { testDb } from './test-setup';
import { delegateTask } from '../src/lib/application/task-delegation';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { z } from 'zod';
import { runCapability } from '../src/lib/agent-tools';
import { capabilities, type CapabilityName } from '../src/lib/capabilities/contracts';
import { agendaCapabilities, legalAreas } from '../src/lib/capabilities/agenda';
import type { WorkspaceContext } from '../src/lib/application/context';
import { createVaultCase, updateVaultCase } from '../src/lib/vault';
import type { CaseTask } from '../src/lib/case-tasks/contracts';
import { listCaseTasks } from '../src/lib/case-tasks/service';

async function fixture() {
  const officeId = randomUUID(); const userId = randomUUID(); const caseId = randomUUID();
  (await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@test.local`, 'Advogado'));
  (await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório'));
  (await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId));
  (await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, officeId, 'Caso de teste', userId));
  return { context: { officeId, userId } as WorkspaceContext, caseId };
}
async function call<N extends CapabilityName>(context: WorkspaceContext, name: N, input: unknown) {
  return capabilities[name].output.parse(await runCapability(context, name, input));
}

test('agenda: completion preserves scheduling and links; retries and concurrent edits', async () => {
  const { context, caseId } = (await fixture());
  const input = { kind: 'task', title: 'Revisar contrato', caseId, assigneeId: context.userId, dueOn: '2026-09-21', notes: 'Contato por telefone', idempotencyKey: randomUUID() };
  const { activity } = await call(context, 'k5_agenda_create_activity', input) as z.output<typeof agendaCapabilities.k5_agenda_create_activity.output>;
  const retry = await call(context, 'k5_agenda_create_activity', input) as { activity: typeof activity };
  assert.equal(retry.activity.id, activity.id);
  const { activity: completed } = await call(context, 'k5_agenda_update_activity', { activityId: activity.id, version: 1, status: 'completed' }) as { activity: typeof activity };
  assert.equal(completed.dueOn, activity.dueOn); assert.equal(completed.caseId, caseId); assert.equal(completed.notes, activity.notes); assert.equal(completed.assigneeId, context.userId);
  const results = await Promise.allSettled(['pending', 'cancelled'].map(async status => (await call(context, 'k5_agenda_update_activity', { activityId: activity.id, version: 2, status }))));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter(result => result.status === 'rejected').length, 1);
  const listed = await call(context, 'k5_agenda_list_activities', {}) as { total: number };
  assert.equal(listed.total, 1);
});

test('agenda: simultaneous create retries commit exactly one client and one activity', async () => {
  const { context, caseId } = (await fixture());
  // Exercise both the primary and office-scoped unique indexes under contention.
  const rounds = 5;
  for (let round = 0; round < rounds; round++) {
    const clientInput = { name: 'Cliente único', caseIds: [caseId], idempotencyKey: randomUUID() };
    const clients = await Promise.all(Array.from({ length: 8 }, () => call(context, 'k5_crm_create_client', clientInput))) as z.output<typeof agendaCapabilities.k5_crm_create_client.output>[];
    assert.equal(new Set(clients.map(result => result.client.id)).size, 1);
    assert.equal((await testDb.prepare('SELECT count(*) AS n FROM crm_client WHERE office_id=?').get(context.officeId))!.n, round + 1);
    const activityInput = { kind: 'task', title: 'Atividade única', idempotencyKey: randomUUID() };
    const activities = await Promise.all(Array.from({ length: 8 }, () => call(context, 'k5_agenda_create_activity', activityInput))) as z.output<typeof agendaCapabilities.k5_agenda_create_activity.output>[];
    assert.equal(new Set(activities.map(result => result.activity.id)).size, 1);
    assert.equal((await testDb.prepare('SELECT count(*) AS n FROM agenda_activity WHERE office_id=?').get(context.officeId))!.n, round + 1);
  }
});

test('agenda: client address and practice areas, filters, partial updates and retries', async () => {
  const a = (await fixture()); const b = (await fixture());
  type Client = z.output<typeof agendaCapabilities.k5_crm_create_client.output>['client'];
  const input = { name: 'João Pereira', addressLine: ' Rua da Aurora, 100, Boa Vista ', city: 'Recife', state: 'PE', postalCode: '50050-000',
    legalAreas: ['previdenciario', 'trabalhista', 'previdenciario'], idempotencyKey: randomUUID() };
  const { client } = await call(a.context, 'k5_crm_create_client', input) as { client: Client };
  assert.equal(client.addressLine, 'Rua da Aurora, 100, Boa Vista');
  assert.deepEqual([...client.legalAreas].sort(), ['previdenciario', 'trabalhista']);
  // The same retry is idempotent; a retry with a different profile is a conflict.
  assert.equal(((await call(a.context, 'k5_crm_create_client', input)) as { client: Client }).client.id, client.id);
  await assert.rejects(async () => (await call(a.context, 'k5_crm_create_client', { ...input, city: 'Olinda' })), { code: 'CONFLICT' });
  await call(a.context, 'k5_crm_create_client', { name: 'Sem área', city: '' });
  const byArea = await call(a.context, 'k5_crm_list_clients', { legalArea: 'trabalhista', limit: 50, offset: 0 }) as { clients: Client[]; total: number };
  assert.deepEqual(byArea.clients.map(c => c.id), [client.id]);
  assert.equal((await call(b.context, 'k5_crm_list_clients', { legalArea: 'trabalhista', limit: 50, offset: 0 }) as { total: number }).total, 0);
  // Omitted fields are preserved; cleared text becomes null.
  const updated = (await call(a.context, 'k5_crm_update_client', { clientId: client.id, version: client.version, legalAreas: ['civel'], addressLine: '' }) as { client: Client }).client;
  assert.deepEqual(updated.legalAreas, ['civel']); assert.equal(updated.addressLine, null); assert.equal(updated.city, 'Recife'); assert.equal(updated.postalCode, '50050-000');
  const expanded = (await call(a.context, 'k5_crm_update_client', { clientId: client.id, version: updated.version, legalAreas: [...legalAreas] }) as { client: Client }).client;
  assert.deepEqual([...expanded.legalAreas].sort(), [...legalAreas].sort());
  const criminal = agendaCapabilities.k5_crm_list_clients.output.parse(await call(a.context, 'k5_crm_list_clients', { legalArea: 'criminal' }));
  assert.deepEqual(criminal.clients.map(c => c.id), [client.id]);
  const cleared = (await call(a.context, 'k5_crm_update_client', { clientId: client.id, version: expanded.version, legalAreas: [] }) as { client: Client }).client;
  assert.deepEqual(cleared.legalAreas, []);
  for (const invalid of [{ state: 'XX' }, { postalCode: '5005' }, { legalAreas: ['inexistente'] }]) {
    await assert.rejects(async () => (await call(a.context, 'k5_crm_update_client', { clientId: client.id, version: cleared.version, ...invalid })));
  }
});

test('task delegation retries a failed start without creating another conversation', async () => {
  const a = await fixture();
  const { activity } = agendaCapabilities.k5_agenda_create_activity.output.parse(await call(a.context, 'k5_agenda_create_activity', { kind: 'task', title: 'Revisar minuta' }));
  const options = { ready: async () => true, start: async () => { throw new Error('Unavailable'); } };
  await assert.rejects(delegateTask(a.context, { activityId: activity.id }, options), /Unavailable/);
  const stored = agendaCapabilities.k5_agenda_get_activity.output.parse(await call(a.context, 'k5_agenda_get_activity', { activityId: activity.id }));
  let started = false;
  const recovered = await delegateTask(a.context, { activityId: activity.id }, { ready: options.ready, start: async () => { started = true; } });
  assert.ok(started); assert.equal(recovered.conversationId, stored.activity.agentConversationId);
});

type Activity = z.output<typeof agendaCapabilities.k5_agenda_create_activity.output>['activity'];
type Listed = { activities: Activity[]; total: number };

test('agenda: a task made in a case is in the Agenda, and each side sees the other\'s changes', async () => {
  const { context, caseId } = await fixture();
  const { task } = await runCapability(context, 'k5_case_tasks_create', { caseId, title: 'Prazo da contestação', dueOn: '2026-12-15', idempotencyKey: randomUUID() }) as { task: CaseTask };
  const open = await call(context, 'k5_agenda_list_activities', { kind: 'task', openOnly: true }) as Listed;
  assert.deepEqual(open.activities.map(item => [item.id, item.shared, item.caseId, item.dueOn]), [[task.id, true, caseId, '2026-12-15']]);
  const { activity: done } = await call(context, 'k5_agenda_update_activity', { activityId: task.id, version: task.version, status: 'completed' }) as { activity: Activity };
  assert.equal(done.status, 'completed'); assert.equal(done.version, 2);
  assert.equal((await listCaseTasks(context, { caseId })).tasks.find(item => item.id === task.id)?.status, 'completed');
  await assert.rejects(call(context, 'k5_agenda_update_activity', { activityId: task.id, version: 2, kind: 'meeting', dueOn: null, startsAt: '2026-12-15T12:00:00Z', endsAt: '2026-12-15T13:00:00Z' }), { code: 'INVALID' });
  // A model reads shared tasks through the case's capabilities, under the case's own rules.
  assert.equal((await call({ ...context, invocation: 'agent' }, 'k5_agenda_list_activities', { kind: 'task' }) as Listed).total, 0);
  // A task made in the Agenda for the case is a task of the case too, edited from there.
  const { activity: own } = await call(context, 'k5_agenda_create_activity', { kind: 'task', title: 'Ligar para o cliente', caseId, idempotencyKey: randomUUID() }) as { activity: Activity };
  const listed = (await listCaseTasks(context, { caseId })).tasks.find(item => item.id === own.id)!;
  assert.equal(listed.visibility, 'personal');
  await runCapability(context, 'k5_case_tasks_update', { caseId, activityId: own.id, version: own.version, title: own.title, notes: '', status: 'completed', dueOn: null, assigneeId: null });
  assert.equal((await call(context, 'k5_agenda_get_activity', { activityId: own.id }) as { activity: Activity }).activity.status, 'completed');
});

test('agenda: a meeting of a case keeps its place and is listed for the case', async () => {
  const { context, caseId } = await fixture();
  const input = { kind: 'meeting', title: 'Reunião com a cliente', caseId, startsAt: '2026-12-16T13:00:00Z', endsAt: '2026-12-16T14:00:00Z', location: ' https://meet.example/abc ', idempotencyKey: randomUUID() };
  const { activity } = await call(context, 'k5_agenda_create_activity', input) as { activity: Activity };
  assert.equal(activity.location, 'https://meet.example/abc');
  assert.equal((await call(context, 'k5_agenda_create_activity', input) as { activity: Activity }).activity.id, activity.id);
  const forCase = await call(context, 'k5_agenda_list_activities', { kind: 'meeting', caseId, from: '2026-12-16T00:00:00Z', openOnly: true }) as Listed;
  assert.deepEqual(forCase.activities.map(item => item.id), [activity.id]);
  const moved = (await call(context, 'k5_agenda_update_activity', { activityId: activity.id, version: 1, location: '' }) as { activity: Activity }).activity;
  assert.equal(moved.location, null); assert.equal(moved.caseId, caseId);
});

test('agenda: client search and activity search ignore accents and case', async () => {
  const { context } = await fixture();
  await call(context, 'k5_crm_create_client', { name: 'João Conceição' });
  await call(context, 'k5_agenda_create_activity', { kind: 'task', title: 'Contestação do réu' });
  assert.equal((await call(context, 'k5_crm_list_clients', { query: 'joao conceicao' }) as { total: number }).total, 1);
  assert.equal((await call(context, 'k5_crm_list_clients', { query: 'JOÃO' }) as { total: number }).total, 1);
  assert.equal((await call(context, 'k5_agenda_list_activities', { query: 'contestacao' }) as Listed).total, 1);
});

test('agenda: client phone and CPF/CNPJ are checked and stored in one form', async () => {
  const { context } = await fixture();
  type Client = z.output<typeof agendaCapabilities.k5_crm_create_client.output>['client'];
  await assert.rejects(runCapability(context, 'k5_crm_create_client', { name: 'Telefone errado', phone: 'abc' }), /Telefone inválido/);
  await assert.rejects(runCapability(context, 'k5_crm_create_client', { name: 'CPF errado', document: '123' }), /CPF/);
  await assert.rejects(runCapability(context, 'k5_crm_create_client', { name: 'CPF errado', document: '529.982.247-24' }), /CPF inválido/);
  const { client } = await call(context, 'k5_crm_create_client', { name: 'Ana Lima', phone: '+55 81 99999-1234', document: '52998224725' }) as { client: Client };
  assert.equal(client.phone, '(81) 99999-1234'); assert.equal(client.document, '529.982.247-25');
  const cleared = (await call(context, 'k5_crm_update_client', { clientId: client.id, version: client.version, phone: null, document: '' }) as { client: Client }).client;
  assert.equal(cleared.phone, null); assert.equal(cleared.document, null);
  // A number saved before the checks stays readable and editable around it.
  await testDb.prepare("UPDATE crm_client SET phone='abc' WHERE id=?").run(client.id);
  const legacy = (await call(context, 'k5_crm_get_client', { clientId: client.id }) as { client: Client }).client;
  assert.equal(legacy.phone, 'abc');
  assert.equal((await call(context, 'k5_crm_update_client', { clientId: client.id, version: legacy.version, notes: 'Retornar' }) as { client: Client }).client.phone, 'abc');
});

test('cases: the client typed into a case is a client of the office, checked like any other', async () => {
  const { context } = await fixture();
  type Client = z.output<typeof agendaCapabilities.k5_crm_create_client.output>['client'];
  const clients = async (caseId?: string) => (await call(context, 'k5_crm_list_clients', caseId ? { caseId } : {}) as { clients: Client[] }).clients;
  const first = (await createVaultCase(context.officeId, context.userId, 'Ação de cobrança', { client: { name: 'Maria Souza', document: '52998224725', phone: '81 3333-4444', email: 'maria@example.com' } })).case;
  assert.equal(first.client.document, '529.982.247-25'); assert.equal(first.client.phone, '(81) 3333-4444');
  const [maria] = await clients(first.id);
  assert.deepEqual([maria.name, maria.stage, maria.document, maria.phone, maria.email], ['Maria Souza', 'active', '529.982.247-25', '(81) 3333-4444', 'maria@example.com']);
  // The same person typed in another case, accents and case aside, is the same client.
  const second = (await createVaultCase(context.officeId, context.userId, 'Revisional', { client: { name: 'MARIA souza' } })).case;
  assert.deepEqual((await clients()).map(item => [item.id, [...item.caseIds].sort()]), [[maria.id, [first.id, second.id].sort()]]);
  // A phone changed on the case reaches the registry; an e-mail edited in Clientes is not undone by the case.
  await call(context, 'k5_crm_update_client', { clientId: maria.id, version: maria.version, email: 'maria@novo.example' });
  await updateVaultCase(context.officeId, first.id, context.userId, { client: { ...first.client, phone: '(81) 98888-7777' } });
  const [updated] = await clients(first.id);
  assert.equal(updated.phone, '(81) 98888-7777'); assert.equal(updated.email, 'maria@novo.example');
  await assert.rejects(createVaultCase(context.officeId, context.userId, 'CPF curto', { client: { name: 'Pedro', document: '123' } }), { status: 400, message: 'Digite os 11 números do CPF ou os 14 do CNPJ.' });
  await assert.rejects(updateVaultCase(context.officeId, first.id, context.userId, { client: { phone: 'abc' } }), { status: 400 });
  // A value saved before the checks does not block saving the rest of the case.
  await testDb.prepare("UPDATE vault_case SET client_document='123' WHERE id=?").run(second.id);
  assert.equal((await updateVaultCase(context.officeId, second.id, context.userId, { name: 'Revisional de contrato', client: { document: '123' } })).name, 'Revisional de contrato');
});
