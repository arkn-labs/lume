import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activityBlockMetrics,
  calendarWindowDays,
  shiftIsoDate,
} from '../src/components/agenda-time-grid-model';
import type { AgendaActivity } from '../src/lib/capabilities/agenda';

function activity(overrides: Partial<AgendaActivity>): AgendaActivity {
  return {
    id: 'a', kind: 'task', title: 'Atividade', status: 'pending', notes: '',
    dueOn: null, startsAt: null, endsAt: null, caseId: null, clientId: null,
    assigneeId: null, version: 1, createdAt: '', updatedAt: '', ...overrides,
  };
}

function meeting(id: string, title: string, day: string, startH: number, endH: number, endM = 0): AgendaActivity {
  const start = new Date(`${day}T12:00:00`); start.setHours(startH, 0, 0, 0);
  const end = new Date(`${day}T12:00:00`); end.setHours(endH, endM, 0, 0);
  return activity({ id, kind: 'meeting', title, startsAt: start.toISOString(), endsAt: end.toISOString() });
}

test('shiftIsoDate shifts local civil dates across month and year bounds', () => {
  assert.equal(shiftIsoDate('2026-10-28', 3), '2026-10-31');
  assert.equal(shiftIsoDate('2026-10-28', -28), '2026-09-30');
  assert.equal(shiftIsoDate('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftIsoDate('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftIsoDate('2026-10-28', 0), '2026-10-28');
});

test('calendarWindowDays builds 3 consecutive days and detects today', () => {
  const days = calendarWindowDays('2026-10-28', '3d', '2026-10-29', []);
  assert.deepEqual(days.map((d) => d.iso), ['2026-10-28', '2026-10-29', '2026-10-30']);
  // 28/10/2026 is a Wednesday.
  assert.deepEqual(days.map((d) => d.weekdayShort), ['Qua', 'Qui', 'Sex']);
  assert.deepEqual(days.map((d) => d.dayNum), ['28', '29', '30']);
  assert.deepEqual(days.map((d) => d.isToday), [false, true, false]);
  assert.deepEqual(days.map((d) => d.items), [[], [], []]);
});

test('calendarWindowDays builds 5 consecutive days across a month boundary', () => {
  const days = calendarWindowDays('2026-10-30', '5d', '2026-11-02', []);
  assert.deepEqual(days.map((d) => d.iso), ['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03']);
  assert.deepEqual(days.map((d) => d.isToday), [false, false, false, true, false]);
});

test('calendarWindowDays assigns meetings by local start date and tasks by dueOn, sorted by time then title', () => {
  const activities = [
    meeting('m2', 'Reunião B', '2026-10-29', 14, 15),
    meeting('m1', 'Reunião A', '2026-10-29', 9, 10),
    activity({ id: 't1', kind: 'task', title: 'Protocolar', dueOn: '2026-10-29' }),
    activity({ id: 't2', kind: 'task', title: 'Arquivar', dueOn: '2026-10-28' }),
    meeting('m3', 'Fora da janela', '2026-11-05', 9, 10),
    activity({ id: 't3', kind: 'task', title: 'Sem data', dueOn: null }),
  ];
  const days = calendarWindowDays('2026-10-28', '3d', '2026-10-28', activities);
  assert.deepEqual(days[0]!.items.map((a) => a.id), ['t2']);
  assert.deepEqual(days[1]!.items.map((a) => a.id), ['m1', 'm2', 't1']);
  assert.deepEqual(days[2]!.items, []);
});

test('calendarWindowDays returns an empty window when nothing is scheduled', () => {
  const days = calendarWindowDays('2026-10-28', '5d', '2026-10-28', []);
  assert.equal(days.length, 5);
  assert.equal(days.reduce((sum, d) => sum + d.items.length, 0), 0);
});

test('activityBlockMetrics positions a meeting inside the 08:00-18:00 grid', () => {
  const metrics = activityBlockMetrics(meeting('m', 'Reunião', '2026-10-28', 10, 11));
  assert.equal(metrics.topPx, 2 * 56);
  assert.equal(metrics.heightPx, 56);
  assert.match(metrics.timeLabel, /10:00 às 11:00/);
});

test('activityBlockMetrics clamps short blocks to at least 44px', () => {
  const halfHour = activityBlockMetrics(meeting('m', 'Curta', '2026-10-28', 9, 9, 30));
  assert.equal(halfHour.topPx, 56);
  assert.ok(halfHour.heightPx >= 44, `expected >= 44, got ${halfHour.heightPx}`);
  const fortyFive = activityBlockMetrics(meeting('m2', 'Média', '2026-10-28', 9, 9, 45));
  assert.ok(fortyFive.heightPx >= 44);
});

test('activityBlockMetrics respects custom start hour and row height', () => {
  const metrics = activityBlockMetrics(meeting('m', 'Reunião', '2026-10-28', 10, 12), 8, 40);
  assert.equal(metrics.topPx, 80);
  assert.equal(metrics.heightPx, 80);
});

test('activityBlockMetrics puts tasks at the top with the minimum height and no time label', () => {
  const metrics = activityBlockMetrics(activity({ id: 't', kind: 'task', title: 'Tarefa', dueOn: '2026-10-28' }));
  assert.equal(metrics.topPx, 0);
  assert.equal(metrics.heightPx, 44);
  assert.equal(metrics.timeLabel, '');
});
