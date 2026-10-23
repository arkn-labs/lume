import assert from 'node:assert/strict';
import test from 'node:test';
import { dayAgenda, monthWindow } from '../src/components/inicio/month-agenda';
import { calendarDays, occursOn } from '../src/lib/calendar-days';
import type { AgendaActivity } from '../src/lib/capabilities/agenda';

function activity(overrides: Partial<AgendaActivity>): AgendaActivity {
  return { id: 'a', kind: 'task', title: 'Atividade', status: 'pending', notes: '', dueOn: null, startsAt: null, endsAt: null, caseId: null, clientId: null, assigneeId: null, version: 1, createdAt: '', updatedAt: '', ...overrides };
}
const meeting = (id: string, start: Date, end: Date) => activity({ id, kind: 'meeting', title: id, startsAt: start.toISOString(), endsAt: end.toISOString() });

test('the month window asks for the whole civil month, tasks by date and meetings by instant', () => {
  const window = monthWindow('2026-02');
  assert.deepEqual([window.dueFrom, window.dueTo], ['2026-02-01', '2026-02-28']);
  assert.equal(window.from, new Date(2026, 1, 1).toISOString());
  assert.equal(window.to, new Date(2026, 2, 1).toISOString());
  assert.equal(monthWindow('2024-02').dueTo, '2024-02-29');
});

test('the day list holds the day\'s meetings by start, then its tasks by title, and the dots agree with it', () => {
  const items = [
    activity({ id: 'z', title: 'Zelar', dueOn: '2026-10-07' }),
    activity({ id: 'later', dueOn: '2026-10-08', title: 'Amanhã' }),
    meeting('afternoon', new Date(2026, 9, 7, 15), new Date(2026, 9, 7, 16)),
    meeting('morning', new Date(2026, 9, 7, 9), new Date(2026, 9, 7, 10)),
    meeting('overnight', new Date(2026, 9, 6, 22), new Date(2026, 9, 7, 1)),
    meeting('ends at midnight', new Date(2026, 9, 6, 22), new Date(2026, 9, 7)),
    activity({ id: 'a', title: 'Ação', dueOn: '2026-10-07' }),
  ];
  assert.deepEqual(dayAgenda(items, '2026-10-07').map((item) => item.id), ['overnight', 'morning', 'afternoon', 'a', 'z']);
  const marks = calendarDays('2026-10', items);
  for (const day of Object.keys(marks)) assert.equal(items.filter((item) => occursOn(item, day)).length, marks[day]);
  assert.equal(marks['2026-10-07'], 5);
});

test('a day with nothing is an empty list', () => {
  assert.deepEqual(dayAgenda([activity({ dueOn: '2026-10-08' })], '2026-10-07'), []);
});
