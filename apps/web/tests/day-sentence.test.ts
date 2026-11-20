import { test } from 'node:test';
import assert from 'node:assert/strict';
import { daySentence, type DayFacts } from '../src/lib/day-sentence';

const quiet: DayFacts = { publications: null, tasks: { count: 0, first: null }, meetings: { count: 0, nextTime: null }, today: '2026-10-25' };

test('day sentence: a publication comes first, then the deadline with its case, then the meeting', () => {
  assert.equal(daySentence({
    ...quiet,
    publications: { count: 1, caseName: 'Silva vs. Construtora' },
    tasks: { count: 1, first: { title: 'Réplica à contestação', dueOn: '2026-10-25', caseName: 'Silva vs. Construtora' } },
    meetings: { count: 1, nextTime: '15:00' },
  }), 'Chegou uma publicação do caso Silva vs. Construtora, a tarefa “Réplica à contestação” do caso Silva vs. Construtora vence hoje, e você tem uma reunião às 15:00.');
});

test('day sentence: counts when there are several, and says when a task is late', () => {
  assert.equal(daySentence({ ...quiet, publications: { count: 3, caseName: 'Silva' }, tasks: { count: 4, first: { title: 'x', dueOn: '2026-10-20', caseName: null } } }),
    'Chegaram 3 publicações e 4 tarefas vencem até hoje.');
  assert.equal(daySentence({ ...quiet, tasks: { count: 1, first: { title: 'Protocolar recurso', dueOn: '2026-10-24', caseName: null } } }),
    'A tarefa “Protocolar recurso” está atrasada.');
});

test('day sentence: without Processos or anything due, the day is quiet', () => {
  assert.equal(daySentence(quiet), 'Nada vence hoje na sua agenda.');
  assert.equal(daySentence({ ...quiet, publications: { count: 0, caseName: null }, meetings: { count: 2, nextTime: '09:30' } }), 'Você tem 2 reuniões, a próxima às 09:30.');
});
