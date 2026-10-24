import { localDate, occursOn } from '@/lib/calendar-days';
import type { AgendaActivity } from '@/lib/capabilities/agenda';

/** What the month query asks the agenda for: tasks by civil date, meetings by instant overlap. */
export function monthWindow(month: string) {
  const [year, index] = month.split('-').map(Number);
  const first = new Date(year, index - 1, 1);
  const next = new Date(year, index, 1);
  return { dueFrom: localDate(first), dueTo: localDate(new Date(year, index, 0)), from: first.toISOString(), to: next.toISOString() };
}

/**
 * The selected day's items: timed meetings first by start, then the day's tasks by title. A
 * meeting that began on an earlier day sorts first, as it is already under way.
 */
export function dayAgenda(activities: AgendaActivity[], day: string): AgendaActivity[] {
  return activities.filter((activity) => occursOn(activity, day)).sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'meeting' ? -1 : 1;
    return a.kind === 'meeting'
      ? new Date(a.startsAt!).getTime() - new Date(b.startsAt!).getTime() || a.id.localeCompare(b.id)
      : a.title.localeCompare(b.title, 'pt-BR') || a.id.localeCompare(b.id);
  });
}
