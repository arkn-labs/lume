'use client';

import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarBlankIcon, CheckSquareIcon } from '@/components/ui/icons';
import { MonthCard } from '@/components/agenda-calendar';
import { CanvasRow, CanvasSection, CanvasSectionLink } from '@/components/canvas/canvas-page';
import { calendarDays, localDate } from '@/lib/calendar-days';
import type { AgendaActivity } from '@/lib/capabilities/agenda';
import { calendarHref, taskHref } from '@/lib/office-routes';
import { readCapability, WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { dayAgenda, monthWindow } from './month-agenda';
import { dateLine } from './today';

const PAGE = 100;
const VISIBLE_ROWS = 5;
const clock = (value: string) => new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** A meeting that began on an earlier day has no time to show on this one. */
const meetingTime = (activity: AgendaActivity, day: string) => localDate(new Date(activity.startsAt!)) === day ? clock(activity.startsAt!) : 'continua';

/**
 * Início's calendar: the month on the Agenda's own card (`MonthCard`: arrow keys move the day,
 * Enter and Space choose it, days with meetings or tasks carry a dot) and, under it, what the chosen
 * day holds, each item opening its place in Calendário. The month is read whole, once, so changing the
 * day costs nothing and the dots and the list can never disagree.
 */
export function DayCalendar({ today, caseNames }: { today: string | null; caseNames: Record<string, string> }) {
  // Until the person picks a day, the widget follows today, including across midnight.
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  const month = day?.slice(0, 7) ?? '';
  const query = useQuery({
    queryKey: [...WORKSPACE_KEY, 'inicio-month', month],
    enabled: Boolean(month),
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const window = monthWindow(month);
      const all: AgendaActivity[] = [];
      for (let offset = 0; ; offset += PAGE) {
        const result = await readCapability('k5_agenda_list_activities', { openOnly: true, ...window, limit: PAGE, offset }, signal);
        all.push(...result.activities);
        if (all.length >= result.total || !result.activities.length) break;
      }
      return all;
    },
  });

  // The previous month stays on screen while the next one loads, but its items say nothing about the chosen day.
  const loading = (!query.data || query.isPlaceholderData) && !query.error;
  const failed = Boolean(query.error) && (!query.data || query.isPlaceholderData);
  const items = day && query.data && !query.isPlaceholderData ? dayAgenda(query.data, day) : [];
  const visible = items.slice(0, VISIBLE_ROWS);
  return (
    <CanvasSection title="Calendário" label="Calendário" action={<CanvasSectionLink href={calendarHref()}>Abrir calendário</CanvasSectionLink>}>
      {day ? <MonthCard day={day} markers={query.data && !query.isPlaceholderData ? calendarDays(month, query.data) : {}} showMarkers={Boolean(query.data) && !query.isPlaceholderData} onChange={setPicked}
        status={failed ? <p role="alert" className="mt-2 text-xs text-muted-foreground">Não foi possível carregar os dias marcados.</p> : undefined} />
        : <div aria-hidden="true" className="h-[318px] rounded-lg bg-muted" />}

      {day && (
        <div role="region" aria-label={`Itens de ${dateLine(new Date(`${day}T12:00:00`))}`} aria-live="polite" aria-busy={loading} className="flex flex-col gap-0.5">
          <p className="px-0.5 pb-1 text-[13px] text-muted-foreground">{dateLine(new Date(`${day}T12:00:00`))}{day === today && ' · hoje'}</p>
          {loading ? <div role="status" className="flex flex-col gap-2 py-1"><span className="sr-only">Carregando o dia…</span>
              <span aria-hidden="true" className="h-9 rounded-md bg-muted" /><span aria-hidden="true" className="h-9 rounded-md bg-muted" /></div>
            : failed ? <p role="alert" className="flex flex-wrap items-baseline gap-x-2 py-1 text-sm text-muted-foreground">Não foi possível carregar o dia.
                <button type="button" onClick={() => void query.refetch()} className="rounded-sm text-foreground underline underline-offset-4 outline-ring focus-visible:outline-2 focus-visible:outline-offset-2">Tentar novamente</button></p>
            : visible.length ? <>
                {visible.map((item) => (
                  <CanvasRow key={item.id} stacked icon={item.kind === 'task' ? <CheckSquareIcon /> : <CalendarBlankIcon />} title={item.title}
                    detail={item.caseId ? caseNames[item.caseId] : undefined}
                    href={item.kind === 'task' ? taskHref(item.id) : calendarHref('calendar', { activityId: item.id })}
                    meta={item.kind === 'task' ? 'prazo' : <time dateTime={item.startsAt!}>{meetingTime(item, day)}</time>} />
                ))}
                {items.length > visible.length && <CanvasRow href={calendarHref()} title={`Mais ${items.length - visible.length} no Calendário`} className="text-muted-foreground" />}
              </>
            : <p className="py-1 text-sm text-muted-foreground">Nada marcado para este dia.</p>}
        </div>
      )}
    </CanvasSection>
  );
}
