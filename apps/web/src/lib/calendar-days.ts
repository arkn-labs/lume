import type { AgendaActivity } from './capabilities/agenda';

export function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Civil dates for tasks; half-open local-day overlap for meetings, including DST. */
export function occursOn(activity: AgendaActivity, day: string) {
  if (activity.kind === 'task') return activity.dueOn === day;
  const [year, month, date] = day.split('-').map(Number);
  const start = new Date(year, month - 1, date);
  const end = new Date(year, month - 1, date + 1);
  return !!activity.startsAt && !!activity.endsAt && new Date(activity.startsAt) < end && new Date(activity.endsAt) > start;
}

export type DayMark = 'late' | 'soon' | 'later';

/**
 * One mark per activity on each day of the month. An open deadline already late shows on today, in
 * red, because it has no later day to wait on; today's and tomorrow's are amber, the rest neutral.
 */
export function monthMarks(activities: readonly AgendaActivity[], today: string, tomorrow: string) {
  const marks: Record<string, DayMark[]> = {};
  const add = (day: string, mark: DayMark) => { (marks[day] ??= []).push(mark); };
  for (const item of activities) {
    if (item.kind === 'meeting') { if (item.startsAt) add(localDate(new Date(item.startsAt)), 'later'); continue; }
    if (!item.dueOn || item.status === 'cancelled') continue;
    const open = item.status !== 'completed';
    if (open && item.dueOn < today) add(today, 'late');
    else add(item.dueOn, open && item.dueOn <= tomorrow ? 'soon' : 'later');
  }
  const order: Record<DayMark, number> = { late: 0, soon: 1, later: 2 };
  for (const day of Object.keys(marks)) marks[day]!.sort((a, b) => order[a] - order[b]);
  return marks;
}

export function calendarDays(month: string, activities: AgendaActivity[]) {
  const [year, index] = month.split('-').map(Number);
  const result: Record<string, number> = {};
  for (let date = new Date(year, index - 1, 1); date.getMonth() === index - 1; date = new Date(year, index - 1, date.getDate() + 1)) {
    const day = localDate(date);
    const count = activities.filter(activity => occursOn(activity, day)).length;
    if (count) result[day] = count;
  }
  return result;
}
