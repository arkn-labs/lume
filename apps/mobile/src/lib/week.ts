import { localDate } from '@k5/contracts/agenda';
import { listActivities } from './agenda';
import { ApiRequestError, apiJson } from './api';
import type { CaseTask, Day } from './day-overview';

/** A deadline's urgency on the week, as the web's: late (red), today or tomorrow (amber), later (neutral). */
export type WeekMark = 'late' | 'soon' | 'later';

export type WeekDay = { date: string; weekday: string; day: number; today: boolean; marks: WeekMark[] };

const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const ORDER: Record<WeekMark, number> = { late: 0, soon: 1, later: 2 };
const LIST_LIMIT = 50;

/** The Sunday that closes the person's week, the last date "Esta semana" asks for. */
export function weekEnd(day: Day): string {
  const end = new Date(day.start);
  end.setDate(end.getDate() + (7 - (end.getDay() || 7)));
  return localDate(end);
}

/**
 * The web's `weekStrip`: Monday to Sunday, each day with one mark per open deadline. A deadline already late has no
 * later day to wait on, so it shows on today; the days gone by stay empty.
 */
export function weekStrip(dueDates: readonly string[], day: Day): WeekDay[] {
  const monday = new Date(day.start);
  monday.setDate(monday.getDate() - ((monday.getDay() || 7) - 1));
  return WEEKDAYS.map((weekday, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    const key = localDate(date);
    const marks = dueDates.flatMap((due): WeekMark[] => {
      if (due < day.today) return key === day.today ? ['late'] : [];
      if (due !== key) return [];
      return [due === day.today || due === day.tomorrow ? 'soon' : 'later'];
    }).sort((a, b) => ORDER[a] - ORDER[b]);
    return { date: key, weekday, day: date.getDate(), today: key === day.today, marks };
  });
}

/** The due dates "Esta semana" marks, as the web reads them: open tasks and shared-case tasks due by Sunday. */
export async function loadWeekDueDates(day: Day): Promise<string[]> {
  const end = weekEnd(day);
  const [tasks, home] = await Promise.all([
    listActivities({ kind: 'task', openOnly: true, dueTo: end, limit: LIST_LIMIT }).then(found => found.activities, (cause: unknown) => {
      if (cause instanceof ApiRequestError && (cause.status === 403 || cause.status === 404)) return [];
      throw cause;
    }),
    apiJson<{ tasks: CaseTask[] }>(`/api/home?today=${end}`),
  ]);
  return [...tasks.flatMap(task => (task.dueOn ? [task.dueOn] : [])), ...home.tasks.map(task => task.dueOn)];
}
