import { localDate } from '@/lib/calendar-days';
import type { Day } from './today';

/** A deadline's urgency on the week: late (red), today or tomorrow (amber), later (neutral). */
export type WeekMark = 'late' | 'soon' | 'later';

export type WeekDay = { date: string; weekday: string; day: number; today: boolean; marks: WeekMark[] };

const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const ORDER: Record<WeekMark, number> = { late: 0, soon: 1, later: 2 };

/** The Sunday that closes the person's week, the last date "Esta semana" asks for. */
export function weekEnd(day: Day): string {
  const end = new Date(day.start);
  end.setDate(end.getDate() + (7 - (end.getDay() || 7)));
  return localDate(end);
}

/**
 * Monday to Sunday, each day with one mark per open deadline. A deadline already late has no later
 * day to wait on, so it shows on today; the days gone by stay empty.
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
