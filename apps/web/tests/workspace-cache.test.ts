import test from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient, type QueryKey } from '@tanstack/react-query';
import { capabilityCompleted, registerWorkspaceQueryClient, WORKSPACE_KEY } from '../src/lib/query/invalidation';
import { capabilityWriteAreas } from '../src/lib/query/areas';
import { changeListItem, writeOptimistically } from '../src/lib/query/optimistic';
import { writeCapabilities } from '../src/lib/capabilities/write-capabilities';

const reads = {
  tasks: [...WORKSPACE_KEY, 'capability', 'k5_agenda_list_activities', { kind: 'task' }],
  agendaList: [...WORKSPACE_KEY, 'agenda-list', { view: 'tasks' }],
  fees: [...WORKSPACE_KEY, 'capability', 'k5_honorarios_list', { view: 'pending' }],
  inbox: [...WORKSPACE_KEY, 'judicial-inbox', {}],
  home: [...WORKSPACE_KEY, 'route', 'home', '2026-10-29'],
  unknown: [...WORKSPACE_KEY, 'a-screen-added-later'],
} satisfies Record<string, QueryKey>;

/** Fills a client with every read above, runs `write`, and says which reads it marked stale. */
function staleAfter(write: () => void) {
  const client = new QueryClient();
  const unregister = registerWorkspaceQueryClient(client);
  try {
    for (const key of Object.values(reads)) client.setQueryData(key, { filled: true });
    write();
    return Object.entries(reads).filter(([, key]) => client.getQueryState(key)?.isInvalidated).map(([name]) => name).sort();
  } finally { unregister(); client.clear(); }
}

test('completing a task refreshes the agenda and what gathers the office, not fees or the courts', () => {
  assert.deepEqual(staleAfter(() => capabilityCompleted('k5_agenda_update_activity')), ['agendaList', 'home', 'tasks', 'unknown']);
});

test('a write that renames what other screens show refreshes every read', () => {
  assert.deepEqual(staleAfter(() => capabilityCompleted('k5_vault_update_case')), Object.keys(reads).sort());
  assert.deepEqual(staleAfter(() => capabilityCompleted('k5_crm_update_client')), Object.keys(reads).sort());
});

test('a read capability changes nothing', () => {
  assert.deepEqual(staleAfter(() => capabilityCompleted('k5_agenda_list_activities')), []);
});

test('every write capability names the areas it changes, except the ones that rename shared records', () => {
  const everything = [...writeCapabilities].filter(name => capabilityWriteAreas(name) === 'all').sort();
  assert.deepEqual(everything, [
    'k5_crm_create_client', 'k5_crm_update_client', 'k5_session_end_global', 'k5_vault_create_case', 'k5_vault_delete_case', 'k5_vault_update_case',
  ]);
});

test('an optimistic write shows at once, stays when it works and is undone when it fails', async () => {
  const client = new QueryClient();
  const tasks = [...WORKSPACE_KEY, 'capability', 'k5_agenda_list_activities', {}];
  const fees = [...WORKSPACE_KEY, 'capability', 'k5_honorarios_list', {}];
  const listed = { activities: [{ id: 't1', status: 'pending' }, { id: 't2', status: 'pending' }], total: 2 };
  const feeList = { installments: [{ id: 't1' }] };
  client.setQueryData(tasks, listed);
  client.setQueryData(fees, feeList);
  const complete = changeListItem<{ id: string; status: string }>('activities', 't1', (task) => ({ ...task, status: 'completed' }));
  const statuses = () => client.getQueryData<typeof listed>(tasks)!.activities.map((task) => task.status);

  let during: string[] = [];
  assert.equal(await writeOptimistically(client, complete, async () => { during = statuses(); return 'saved'; }), 'saved');
  assert.deepEqual(during, ['completed', 'pending'], 'the change is on screen while the server works');
  assert.deepEqual(statuses(), ['completed', 'pending']);
  assert.equal(client.getQueryData(fees), feeList, 'a read the change does not apply to is the same object');

  client.setQueryData(tasks, listed);
  await assert.rejects(writeOptimistically(client, complete, async () => { throw new Error('CONFLICT'); }), /CONFLICT/);
  assert.deepEqual(client.getQueryData(tasks), listed, 'a refused write puts the read back');
  assert.equal(client.getQueryState(tasks)?.isInvalidated, true, 'and asks the server again');
  client.clear();
});
