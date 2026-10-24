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
