import assert from 'node:assert/strict';
import test from 'node:test';
import type { AgendaActivity } from '../src/lib/capabilities/agenda';
import { groupInboxTasks, visibleInboxGroups } from '../src/components/shell/inbox-model';

const TODAY = '2026-11-23';

function activity(overrides: Partial<AgendaActivity> = {}): AgendaActivity {
  return {
    id: 'task-1',
    kind: 'task',
    title: 'Tarefa',
    notes: '',
    status: 'pending',
    dueOn: null,
    startsAt: null,
    endsAt: null,
    clientId: null,
    caseId: null,
    assigneeId: null,
    version: 1,
    createdAt: '2026-11-20T12:00:00.000Z',
    updatedAt: '2026-11-20T12:00:00.000Z',
    ...overrides,
  };
}

test('groupInboxTasks splits overdue, today and upcoming tasks', () => {
  const groups = groupInboxTasks([
    activity({ id: 'overdue', dueOn: '2026-11-22' }),
    activity({ id: 'today', dueOn: TODAY }),
    activity({ id: 'future', dueOn: '2026-11-24' }),
    activity({ id: 'undated', dueOn: null }),
  ], TODAY);

  assert.deepEqual(groups.overdue.map((item) => item.id), ['overdue']);
  assert.deepEqual(groups.today.map((item) => item.id), ['today']);
  assert.deepEqual(groups.upcoming.map((item) => item.id), ['future', 'undated']);
  assert.deepEqual(groups.counts, { all: 4, overdue: 1, today: 1 });
});

test('groupInboxTasks keeps only open tasks and excludes meetings', () => {
  const groups = groupInboxTasks([
    activity({ id: 'pending', status: 'pending' }),
    activity({ id: 'in-progress', status: 'in_progress' }),
    activity({ id: 'completed', status: 'completed' }),
    activity({ id: 'cancelled', status: 'cancelled' }),
    activity({ id: 'meeting', kind: 'meeting', dueOn: null, startsAt: '2026-11-23T12:00:00.000Z', endsAt: '2026-11-23T13:00:00.000Z' }),
  ], TODAY);

  assert.deepEqual(groups.counts, { all: 2, overdue: 0, today: 0 });
  assert.deepEqual(groups.upcoming.map((item) => item.id).sort(), ['in-progress', 'pending']);
});

test('groupInboxTasks sorts by earliest due date, then newest update, then title', () => {
  const groups = groupInboxTasks([
    activity({ id: 'later', dueOn: '2026-11-20', updatedAt: '2026-11-22T12:00:00.000Z' }),
    activity({ id: 'earliest-new', dueOn: '2026-11-19', updatedAt: '2026-11-22T12:00:00.000Z', title: 'Beta' }),
    activity({ id: 'earliest-old', dueOn: '2026-11-19', updatedAt: '2026-11-21T12:00:00.000Z', title: 'Alfa' }),
    activity({ id: 'earliest-new-a', dueOn: '2026-11-19', updatedAt: '2026-11-22T12:00:00.000Z', title: 'Alfa' }),
  ], TODAY);

  assert.deepEqual(
    groups.overdue.map((item) => item.id),
    ['earliest-new-a', 'earliest-new', 'earliest-old', 'later'],
  );
});

test('groupInboxTasks puts undated tasks after dated upcoming tasks', () => {
  const groups = groupInboxTasks([
    activity({ id: 'undated-new', dueOn: null, updatedAt: '2026-11-23T12:00:00.000Z' }),
    activity({ id: 'future', dueOn: '2026-12-01' }),
    activity({ id: 'undated-old', dueOn: null, updatedAt: '2026-11-20T12:00:00.000Z' }),
  ], TODAY);

  assert.deepEqual(groups.upcoming.map((item) => item.id), ['future', 'undated-new', 'undated-old']);
});

test('groupInboxTasks handles an empty list', () => {
  const groups = groupInboxTasks([], TODAY);
  assert.deepEqual(groups, { overdue: [], today: [], upcoming: [], counts: { all: 0, overdue: 0, today: 0 } });
});

test('visibleInboxGroups returns every section for the all filter', () => {
  const groups = groupInboxTasks([
    activity({ id: 'overdue', dueOn: '2026-11-22' }),
    activity({ id: 'today', dueOn: TODAY }),
    activity({ id: 'upcoming', dueOn: null }),
  ], TODAY);

  const sections = visibleInboxGroups(groups, 'all');
  assert.deepEqual(sections.map((section) => section.key), ['overdue', 'today', 'upcoming']);
  assert.deepEqual(sections.map((section) => section.tasks.map((item) => item.id)), [['overdue'], ['today'], ['upcoming']]);
});

test('visibleInboxGroups returns only overdue tasks for the overdue filter', () => {
  const groups = groupInboxTasks([
    activity({ id: 'overdue', dueOn: '2026-11-22' }),
    activity({ id: 'today', dueOn: TODAY }),
    activity({ id: 'upcoming', dueOn: null }),
  ], TODAY);

  const sections = visibleInboxGroups(groups, 'overdue');
  assert.deepEqual(sections.map((section) => section.key), ['overdue']);
  assert.deepEqual(sections[0]?.tasks.map((item) => item.id), ['overdue']);
});

test('visibleInboxGroups returns only today tasks for the today filter', () => {
  const groups = groupInboxTasks([
    activity({ id: 'overdue', dueOn: '2026-11-22' }),
    activity({ id: 'today', dueOn: TODAY }),
    activity({ id: 'upcoming', dueOn: null }),
  ], TODAY);

  const sections = visibleInboxGroups(groups, 'today');
  assert.deepEqual(sections.map((section) => section.key), ['today']);
  assert.deepEqual(sections[0]?.tasks.map((item) => item.id), ['today']);
});
