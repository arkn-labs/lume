import { localDate } from '@/lib/calendar-days';
import type { AgendaActivity } from '@/lib/capabilities/agenda';

export type CalendarSpan = '3d' | '5d';

export type GridDay = {
  iso: string;
  weekdayShort: string;
  dayNum: string;
  isToday: boolean;
  items: AgendaActivity[];
};

export const GRID_START_HOUR = 8;
export const GRID_END_HOUR = 18;
export const GRID_ROW_HEIGHT = 56;
export const GRID_MIN_BLOCK_HEIGHT = 44;

const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

const atNoon = (iso: string) => new Date(`${iso}T12:00:00`);

export function shiftIsoDate(iso: string, deltaDays: number): string {
  const date = atNoon(iso);
  date.setDate(date.getDate() + deltaDays);
  return localDate(date);
}

function startTimeOf(activity: AgendaActivity): number {
  if (activity.kind === 'meeting' && activity.startsAt) return new Date(activity.startsAt).getTime();
  return Number.POSITIVE_INFINITY;
}

function compareActivities(a: AgendaActivity, b: AgendaActivity): number {
  const byTime = startTimeOf(a) - startTimeOf(b);
  if (byTime !== 0) return byTime;
  return a.title.localeCompare(b.title, 'pt-BR');
}

export function calendarWindowDays(
  startIso: string,
  span: CalendarSpan,
  todayIso: string,
  activities: readonly AgendaActivity[],
): GridDay[] {
  const count = span === '5d' ? 5 : 3;
  return Array.from({ length: count }, (_, index) => {
    const iso = shiftIsoDate(startIso, index);
    const date = atNoon(iso);
    const items = activities
      .filter((activity) => activity.kind === 'meeting'
        ? Boolean(activity.startsAt) && localDate(new Date(activity.startsAt!)) === iso
        : activity.dueOn === iso)
      .sort(compareActivities);
    return {
      iso,
      weekdayShort: WEEKDAYS_SHORT[date.getDay()] ?? '',
      dayNum: String(date.getDate()),
      isToday: iso === todayIso,
      items,
    };
  });
}

const clock = (instant: string) =>
  new Date(instant).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function activityBlockMetrics(
  activity: AgendaActivity,
  startHour: number = GRID_START_HOUR,
  rowHeight: number = GRID_ROW_HEIGHT,
): { topPx: number; heightPx: number; timeLabel: string } {
  if (activity.kind !== 'meeting' || !activity.startsAt) {
    return { topPx: 0, heightPx: GRID_MIN_BLOCK_HEIGHT, timeLabel: '' };
  }
  const start = new Date(activity.startsAt);
  const startMinutes = start.getHours() * 60 + start.getMinutes();
  const topPx = Math.max(0, ((startMinutes - startHour * 60) / 60) * rowHeight);
  let durationMinutes = 60;
  if (activity.endsAt) {
    durationMinutes = Math.max(0, (new Date(activity.endsAt).getTime() - start.getTime()) / 60_000);
  }
  const heightPx = Math.max(GRID_MIN_BLOCK_HEIGHT, (durationMinutes / 60) * rowHeight);
  const timeLabel = activity.endsAt ? `${clock(activity.startsAt)} às ${clock(activity.endsAt)}` : clock(activity.startsAt);
  return { topPx, heightPx, timeLabel };
}
