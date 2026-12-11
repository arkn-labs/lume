'use client';

import { useMemo } from 'react';
import { CaretLeftIcon, CaretRightIcon, CheckIcon } from '@/components/ui/icons';
import { ChoiceGroup } from '@/components/canvas/canvas-controls';
import { Button } from '@/components/ui/button';
import { Hint } from '@/components/ui/tooltip';
import { useAskSig } from '@/components/lume/conversation-bridge';
import type { AgendaActivity } from '@/lib/capabilities/agenda';
import { cn } from '@/lib/utils';
import {
  activityBlockMetrics,
  calendarWindowDays,
  GRID_END_HOUR,
  GRID_ROW_HEIGHT,
  GRID_START_HOUR,
  type CalendarSpan,
} from './agenda-time-grid-model';

const HOURS = Array.from({ length: GRID_END_HOUR - GRID_START_HOUR }, (_, i) => GRID_START_HOUR + i);
const GRID_HEIGHT = HOURS.length * GRID_ROW_HEIGHT;

function formatRange(startIso: string, endIso: string): string {
  const start = new Date(`${startIso}T12:00:00`);
  const end = new Date(`${endIso}T12:00:00`);
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const month = end.toLocaleDateString('pt-BR', { month: 'long' });
  if (sameMonth) return `${start.getDate()} a ${end.getDate()} de ${month}`;
  const startMonth = start.toLocaleDateString('pt-BR', { month: 'long' });
  return `${start.getDate()} de ${startMonth} a ${end.getDate()} de ${month}`;
}

function DayProgressRing({ isToday }: { isToday: boolean }) {
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  const progress = isToday
    ? Math.min(1, Math.max(0, (minutes - GRID_START_HOUR * 60) / ((GRID_END_HOUR - GRID_START_HOUR) * 60)))
    : 0;
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 shrink-0 -rotate-90">
      <circle cx="12" cy="12" r={radius} fill="none" className="stroke-border" strokeWidth="2.5" />
      <circle
        cx="12" cy="12" r={radius} fill="none"
        className="stroke-brand"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - progress)}
      />
    </svg>
  );
}

function ActivityBlock({ activity, offsetPx, onOpen, onToggle }: {
  activity: AgendaActivity;
  offsetPx: number;
  onOpen: (activity: AgendaActivity) => void;
  onToggle: (activity: AgendaActivity) => void;
}) {
  const metrics = activityBlockMetrics(activity);
  const isMeeting = activity.kind === 'meeting';
  const done = activity.status === 'completed';
  const topPx = isMeeting ? metrics.topPx : offsetPx;
  return (
    <div
      className={cn(
        'absolute right-1 left-1 flex min-h-[44px] items-start gap-1.5 rounded-xl border border-border bg-pane px-2 py-1.5',
        isMeeting && 'border-l-2 border-l-brand',
      )}
      style={{ top: topPx, minHeight: Math.max(44, metrics.heightPx) }}
    >
      {!isMeeting && (
        <button
          type="button"
          aria-label={done ? `Reabrir ${activity.title}` : `Concluir ${activity.title}`}
          aria-pressed={done}
          onClick={() => onToggle(activity)}
          className={cn(
            'mt-0.5 grid size-[18px] shrink-0 cursor-pointer place-items-center rounded-full border outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring',
            done ? 'border-brand bg-brand text-brand-foreground' : 'border-border-strong bg-card text-transparent hover:border-brand hover:text-brand',
          )}
        >
          <CheckIcon aria-hidden="true" className="size-3" />
        </button>
      )}
      <button
        type="button"
        onClick={() => onOpen(activity)}
        className="min-w-0 flex-1 cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
      >
        <span className={cn('block truncate text-[12.5px] leading-tight font-medium', done && 'text-muted-foreground line-through')}>
          {activity.title}
        </span>
        {metrics.timeLabel && (
          <span className="block truncate text-[11.5px] leading-tight text-muted-foreground tabular-nums">{metrics.timeLabel}</span>
        )}
      </button>
    </div>
  );
}

export function AgendaTimeGrid({
  startIso,
  span,
  todayIso,
  activities,
  loading = false,
  onSpanChange,
  onShift,
  onToday,
  onOpen,
  onToggle,
  onCreate,
}: {
  startIso: string;
  span: CalendarSpan;
  todayIso: string;
  activities: readonly AgendaActivity[];
  loading?: boolean;
  onSpanChange: (span: CalendarSpan) => void;
  onShift: (deltaDays: number) => void;
  onToday: () => void;
  onOpen: (activity: AgendaActivity) => void;
  onToggle: (activity: AgendaActivity) => void;
  onCreate: (kind: 'meeting') => void;
}) {
  const askSig = useAskSig();
  const days = useMemo(
    () => calendarWindowDays(startIso, span, todayIso, activities),
    [startIso, span, todayIso, activities],
  );
  const totalInWindow = days.reduce((sum, day) => sum + day.items.length, 0);
  const spanDays = span === '5d' ? 5 : 3;
  const columns = `52px repeat(${days.length}, minmax(0, 1fr))`;
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowTopPx = ((nowMinutes - GRID_START_HOUR * 60) / 60) * GRID_ROW_HEIGHT;
  const showNow = nowMinutes >= GRID_START_HOUR * 60 && nowMinutes <= GRID_END_HOUR * 60;
  const isEmpty = !loading && totalInWindow === 0;

  return (
    <section aria-label="Grade de horários" aria-busy={loading} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 flex-1 font-heading text-[22px] leading-tight font-normal tracking-[-0.015em]">
          {days.length ? formatRange(days[0]!.iso, days[days.length - 1]!.iso) : ''}
        </h2>
        <ChoiceGroup
          label="Período da grade"
          value={span}
          options={[
            { value: '3d', label: '3 dias' },
            { value: '5d', label: '5 dias' },
          ]}
          onChange={onSpanChange}
        />
        <Button type="button" variant="outline" size="sm" onClick={onToday}>Hoje</Button>
        <div className="flex items-center gap-1">
          <Hint label="Período anterior">
            <Button type="button" variant="outline" size="icon-sm" aria-label="Período anterior" onClick={() => onShift(-spanDays)}>
              <CaretLeftIcon aria-hidden="true" className="size-4" />
            </Button>
          </Hint>
          <Hint label="Próximo período">
            <Button type="button" variant="outline" size="icon-sm" aria-label="Próximo período" onClick={() => onShift(spanDays)}>
              <CaretRightIcon aria-hidden="true" className="size-4" />
            </Button>
          </Hint>
        </div>
      </div>

      <div className="relative min-w-0">
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="grid border-b border-border" style={{ gridTemplateColumns: columns }} role="row">
            <span aria-hidden="true" />
            {days.map((day) => (
              <div
                key={day.iso}
                className={cn(
                  'flex items-center justify-center gap-1.5 px-1 py-2 text-center',
                  day.isToday && 'bg-brand-soft text-brand-ink',
                )}
              >
                {day.isToday && <DayProgressRing isToday />}
                <span className="flex flex-col items-center leading-tight">
                  <span className={cn('text-[12px]', day.isToday ? 'font-medium text-brand-ink' : 'text-muted-foreground')}>
                    {day.isToday ? 'Hoje' : day.weekdayShort}
                  </span>
                  <span className="text-[15px] tabular-nums">{day.dayNum}</span>
                </span>
              </div>
            ))}
          </div>

          <div className="relative grid" style={{ gridTemplateColumns: columns, height: GRID_HEIGHT }} role="grid" aria-label="Horários das 08:00 às 18:00">
            <div aria-hidden="true" className="relative">
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  className={cn(
                    'absolute right-2 text-[11.5px] text-muted-foreground tabular-nums',
                    hour === GRID_START_HOUR ? 'translate-y-1' : '-translate-y-1/2',
                  )}
                  style={{ top: (hour - GRID_START_HOUR) * GRID_ROW_HEIGHT }}
                >
                  {`${String(hour).padStart(2, '0')}:00`}
                </span>
              ))}
            </div>
            {days.map((day) => {
              let taskOffset = 0;
              return (
                <div key={day.iso} className={cn('relative border-l border-border', day.isToday && 'bg-brand-soft/40')} role="gridcell" aria-label={`${day.weekdayShort}, dia ${day.dayNum}`}>
                  {HOURS.map((hour) => (
                    <span
                      key={hour}
                      aria-hidden="true"
                      className="absolute right-0 left-0 border-t border-border"
                      style={{ top: (hour - GRID_START_HOUR) * GRID_ROW_HEIGHT }}
                    />
                  ))}
                  {day.isToday && showNow && (
                    <span aria-hidden="true" className="absolute right-0 left-0 z-10 flex items-center" style={{ top: nowTopPx }}>
                      <span className="size-[7px] shrink-0 rounded-full bg-brand" />
                      <span className="h-px flex-1 bg-brand" />
                    </span>
                  )}
                  {day.items.map((activity) => {
                    const offsetPx = activity.kind === 'meeting' ? 0 : taskOffset;
                    if (activity.kind !== 'meeting') taskOffset += 48;
                    return (
                      <ActivityBlock
                        key={activity.id}
                        activity={activity}
                        offsetPx={offsetPx}
                        onOpen={onOpen}
                        onToggle={onToggle}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>

        {isEmpty && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center p-4">
            <div className="pointer-events-auto flex w-full max-w-[380px] flex-col items-center gap-2 rounded-2xl border border-border bg-card/95 px-5 py-5 text-center shadow-(--shadow-float)">
              <h3 className="font-heading text-[20px] leading-tight font-normal tracking-[-0.015em]">
                {`Agenda livre nos próximos ${spanDays} dias`}
              </h3>
              <p className="text-[13.5px] leading-snug text-muted-foreground">
                Nenhuma reunião ou tarefa neste período.
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                <Button type="button" onClick={() => onCreate('meeting')}>Nova reunião</Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => { void askSig(`Ajude a organizar minha agenda nos próximos ${spanDays} dias.`); }}
                >
                  Pedir à Justisia
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
