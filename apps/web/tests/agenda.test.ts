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
