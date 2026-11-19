import assert from 'node:assert/strict';
import test from 'node:test';
import type { CaseTask } from '../src/lib/case-tasks/contracts';
import { asideTasks, caseConversationRows, casePlace, deadlinePhrase, deadlineTimeline, deadlineTone, sectionParam } from '../src/components/casos/case-page-model';

const all = { processes: true, honorarios: true };

test('old section links land on the new tabs, menu panels and aside', () => {
  assert.deepEqual(casePlace(undefined, all), { tab: 'files', panel: null, tasks: false, sharing: false });
  for (const section of ['all', 'overview', 'files', 'artifacts', 'references']) assert.equal(casePlace(section, all).tab, 'files', section);
  assert.equal(casePlace('pages', all).tab, 'notes');
  assert.equal(casePlace('conversations', all).tab, 'conversations');
  assert.deepEqual(casePlace('tasks', all), { tab: 'files', panel: null, tasks: true, sharing: false });
  assert.equal(casePlace('participants', all).sharing, true);
  assert.equal(casePlace('processes', all).panel, 'processes');
  assert.equal(casePlace('honorarios', all).panel, 'honorarios');
  assert.equal(casePlace('nonsense', all).tab, 'files');
});

test('a panel the person may not open falls back to Arquivos', () => {
  const none = { processes: false, honorarios: false };
  assert.deepEqual(casePlace('processes', none), { tab: 'files', panel: null, tasks: false, sharing: false });
  assert.equal(casePlace('honorarios', none).panel, null);
});

test('the address names the tab or panel on screen, and Arquivos is the bare case', () => {
  assert.equal(sectionParam('files', null), null);
  assert.equal(sectionParam('notes', null), 'notes');
  assert.equal(sectionParam('notes', 'processes'), 'processes');
  for (const tab of ['files', 'notes', 'conversations'] as const) assert.equal(casePlace(sectionParam(tab, null), all).tab, tab);
});

test('a triage link opens its own tab in the case, even when it must explain that access is unavailable', () => {
  assert.equal(sectionParam('triage', null), 'triage');
  assert.equal(casePlace('triage', all).tab, 'triage');
  assert.equal(casePlace('triage', { processes: false, honorarios: false }).tab, 'triage');
});

test('deadlines read in words and are urgent within three days or late', () => {
  const today = '2026-10-28';
  assert.equal(deadlinePhrase('2026-10-28', today), 'hoje');
  assert.equal(deadlinePhrase('2026-10-29', today), 'amanhã');
  assert.equal(deadlinePhrase('2026-10-31', today), 'em 3 dias');
  assert.equal(deadlinePhrase('2026-11-20', today), '20/11');
  assert.equal(deadlinePhrase('2026-10-27', today), 'venceu ontem');
  assert.equal(deadlinePhrase('2026-10-24', today), 'venceu há 4 dias');
  assert.equal(deadlineTone('2026-10-27', today), 'danger');
  assert.equal(deadlineTone('2026-10-28', today), 'warning');
  assert.equal(deadlineTone('2026-10-29', today), 'warning');
  assert.equal(deadlineTone('2026-10-30', today), 'muted');
  assert.equal(deadlinePhrase('2026-11-02', '2026-10-30'), 'em 3 dias', 'across a month end');
});

const task = (id: string, status: CaseTask['status'], dueOn: string | null, updatedAt = '2026-10-01T00:00:00Z') =>
  ({ id, title: id, notes: '', status, dueOn, assigneeId: null, caseId: 'c', visibility: 'case', version: 1, createdAt: updatedAt, updatedAt } as CaseTask);

test('each task shows once: dated open ones in Prazos, the rest in Tarefas, cancelled in neither', () => {
  const { deadlines, todo } = asideTasks([
    task('late', 'pending', '2026-11-03'), task('soon', 'in_progress', '2026-10-29'), task('undated', 'pending', null),
    task('done-old', 'completed', '2026-10-01', '2026-10-02T00:00:00Z'), task('done-new', 'completed', null, '2026-10-20T00:00:00Z'),
    task('dropped', 'cancelled', '2026-10-30'),
  ]);
  assert.deepEqual(deadlines.map(item => item.id), ['soon', 'late']);
  assert.deepEqual(todo.map(item => item.id), ['undated', 'done-new', 'done-old']);
});

test('only the five latest done tasks stay in Tarefas', () => {
  const done = Array.from({ length: 7 }, (_, index) => task(`d${index}`, 'completed', null, `2026-10-0${index + 1}T00:00:00Z`));
  assert.deepEqual(asideTasks(done).todo.map(item => item.id), ['d6', 'd5', 'd4', 'd3', 'd2']);
});

test('Conversas joins cited conversations and those with documents, once each, newest first', () => {
  const cited = [
    { id: 'c1', title: 'Só citou', updatedAt: '2026-10-01T10:00:00Z' },
    { id: 'c2', title: 'Citou e gerou', updatedAt: '2026-10-02T10:00:00Z' },
  ];
  const artifacts = [
    { title: 'Minuta', updatedAt: '2026-10-05T10:00:00Z', conversationId: 'c2' },
    { title: 'Parecer', updatedAt: '2026-10-03T10:00:00Z', conversationId: 'c2' },
    { title: 'Petição', updatedAt: '2026-10-04T10:00:00Z', conversationId: 'c3' },
    { title: 'Avulso', updatedAt: '2026-10-09T10:00:00Z', conversationId: null },
  ];
  assert.deepEqual(caseConversationRows(cited, artifacts, []), [
    { id: 'c2', title: 'Citou e gerou', at: '2026-10-05T10:00:00Z', documents: 2 },
    { id: 'c3', title: 'Petição', at: '2026-10-04T10:00:00Z', documents: 1 },
    { id: 'c1', title: 'Só citou', at: '2026-10-01T10:00:00Z', documents: 0 },
  ]);
});

test('the live list renames and dates the rows of Conversas', () => {
  const rows = caseConversationRows(
    [{ id: 'c1', title: 'Antigo', updatedAt: '2026-10-01T10:00:00Z' }],
    [{ title: 'Minuta', updatedAt: '2026-10-02T10:00:00Z', conversationId: 'c2' }],
    [{ id: 'c1', title: 'Novo nome', updatedAt: '2026-10-08T10:00:00Z' }, { id: 'c2', title: '', updatedAt: '2026-10-03T10:00:00Z' }],
  );
  assert.deepEqual(rows.map((row) => [row.id, row.title, row.at]), [
    ['c1', 'Novo nome', '2026-10-08T10:00:00Z'],
    ['c2', 'Minuta', '2026-10-03T10:00:00Z'],
  ]);
});

test('the line of Prazos runs late, today, ahead, and shows today only when no deadline falls on it', () => {
  const today = '2026-11-03';
  const shape = (dates: string[]) => deadlineTimeline(asideTasks(dates.map((due, index) => task(`t${index}`, 'pending', due))).deadlines, today)
    .map(mark => mark.kind === 'today' ? 'hoje' : `${mark.phrase}:${mark.tone}`);
  assert.deepEqual(shape(['2026-11-02', '2026-11-04', '2026-11-18']), ['venceu ontem:danger', 'hoje', 'amanhã:warning', '18/11:muted']);
  assert.deepEqual(shape(['2026-11-03', '2026-11-18']), ['hoje:warning', '18/11:muted']);
  assert.deepEqual(shape(['2026-10-30']), ['venceu há 4 dias:danger', 'hoje']);
  assert.deepEqual(shape([]), []);
  assert.equal(shape(['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']).filter(mark => mark !== 'hoje').length, 4);
});
