'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Fragment, useMemo, useState } from 'react';
import { setCaseTaskDone } from '@/components/case-collaboration';
import { StatusText } from '@/components/canvas/canvas-controls';
import type { CaseTask } from '@/lib/case-tasks/contracts';
import { CanvasSection, CanvasSectionLink } from '@/components/canvas/canvas-page';
import { useModuleOpen } from '@/components/module-access';
import { agendaCall } from '@/lib/agenda-client';
import { localDate } from '@/lib/calendar-days';
import type { AgendaActivity } from '@/lib/capabilities/agenda';
import type { HomeOverview } from '@/lib/home-overview';
import { calendarHref } from '@/lib/office-routes';
import { changeListItem, writeOptimistically } from '@/lib/query/optimistic';
import { CapabilityRequestError, invalidateWorkspaceData, useCapabilityQuery, useWorkspaceQuery } from '@/lib/query/workspace-query';
import { cn } from '@/lib/utils';
import { TodayList } from './today-list';
import { TodayPublications } from './today-publications';
import { dayOf, publicationRows, todayItems, type Day } from './today';
import { useNow } from './use-minute';

const LIST_LIMIT = 50;
// A module the person cannot open has nothing for them today; it is not a failure of the section.
const unavailable = (error: unknown) => error instanceof CapabilityRequestError && ['FORBIDDEN', '403', 'NOT_FOUND', '404'].includes(error.code);
const clock = (instant: string) => new Date(instant).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * Today's meetings in time: past ones fade, and a line marks the present among them. Only the hours
 * that hold a meeting show, so a light day does not become a long empty column.
 */
function DayHours({ meetings, now }: { meetings: readonly AgendaActivity[]; now: Date | null }) {
  const sorted = [...meetings].sort((a, b) => a.startsAt!.localeCompare(b.startsAt!));
  const isPast = (item: AgendaActivity) => Boolean(now) && new Date(item.endsAt ?? item.startsAt!) < now!;
  const nowAt = now ? sorted.findIndex((item) => !isPast(item)) : -2;
  const nowLine = <li aria-label="Agora" className="flex items-center gap-1 pl-[54px]"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-brand" /><span aria-hidden="true" className="h-0.5 flex-1 bg-brand" /></li>;
  return (
    <ol aria-label="Reuniões de hoje" className="flex flex-col gap-2">
      {sorted.map((item, index) => (
        <Fragment key={item.id}>
          {index === nowAt && nowLine}
          <li className="grid grid-cols-[44px_minmax(0,1fr)] gap-2.5">
            <time dateTime={item.startsAt!} className="pt-2 text-[12.5px] text-muted-foreground tabular-nums">{clock(item.startsAt!)}</time>
            <div className={cn('rounded-md bg-muted px-3 py-2', isPast(item) && 'opacity-55')}>
              <p className="truncate text-[13.5px] leading-tight font-medium">{item.title}</p>
              <p className="text-[12.5px] leading-snug text-muted-foreground">{clock(item.startsAt!)} às {clock(item.endsAt!)}</p>
            </div>
          </li>
        </Fragment>
      ))}
      {nowAt === -1 && sorted.length > 0 && nowLine}
    </ol>
  );
}

/**
 * Agenda's "Hoje": one line of counts, then what is due today (personal and shared-case tasks, fees
 * due by tomorrow), today's meetings in time, and the courts' publications of the day when Processos
 * is open. It reads through the workspace cache like the rest of Agenda.
 */
export function DayOverview() {
  const now = useNow();
  // The day changes once at midnight, not every minute: queries keep their keys until then.
  const dayKey = now ? localDate(now) : null;
  const day: Day | null = useMemo(() => dayKey ? dayOf(new Date(`${dayKey}T12:00:00`)) : null, [dayKey]);
  const today = day?.today ?? '';
  const ready = Boolean(day);
  const weekEnd = day ? new Date(day.start.getFullYear(), day.start.getMonth(), day.start.getDate() + 7) : null;
  const monthEnd = day ? localDate(new Date(day.start.getFullYear(), day.start.getMonth() + 1, 0)) : '';

  const tasks = useCapabilityQuery('k5_agenda_list_activities', { kind: 'task', openOnly: true, dueTo: today, limit: LIST_LIMIT }, { enabled: ready });
  const meetings = useCapabilityQuery('k5_agenda_list_activities', { kind: 'meeting', openOnly: true, from: day?.start.toISOString(), to: weekEnd?.toISOString(), limit: LIST_LIMIT }, { enabled: ready });
  const fees = useCapabilityQuery('k5_honorarios_list', { view: 'pending', dueTo: monthEnd, limit: LIST_LIMIT }, { enabled: ready });
  const publicationsOpen = useModuleOpen('publications');
  const publications = useCapabilityQuery('k5_judicial_list_publications', { from: today, to: today, limit: LIST_LIMIT }, { enabled: ready && publicationsOpen });
  const cases =useCapabilityQuery('k5_vault_list_cases', {});
  const home = useWorkspaceQuery<HomeOverview>(['home', today], ready ? `/api/home?today=${today}` : null);
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');

  const caseNames = useMemo(() => Object.fromEntries((cases.data?.cases ?? []).map((item) => [item.id, item.name])), [cases.data]);
  const todayMeetings = useMemo(() => (meetings.data?.activities ?? []).filter((item) => item.startsAt && (!day || new Date(item.startsAt) < day.end)), [meetings.data, day]);
  const items = useMemo(() => !day ? [] : todayItems({
    // A task completed here leaves at once, before the list is read again.
    // Tasks shared on a case come from Início's own read (caseTasks), with those of cases shared by other offices.
    tasks: (tasks.data?.activities ?? []).filter((task) => task.status !== 'completed' && !task.shared),
    caseTasks: home.data?.tasks ?? [],
    meetings: [],
    fees: fees.data?.installments ?? [],
  }, day, caseNames), [day, tasks.data, home.data, fees.data, caseNames]);
  const publishedToday = useMemo(() => publicationRows(publications.data?.publications ?? []), [publications.data]);
  // Without Processos the office has no publications to show, and the section stays out.
  const publicationsShown = publicationsOpen && !(publications.error && unavailable(publications.error));
  const sources = [tasks, meetings, fees];
  const listLoading = !day || sources.some((query) => query.isPending && query.fetchStatus !== 'idle') || home.isPending;
  const listFailed = sources.some((query) => query.error && !unavailable(query.error)) || Boolean(home.error) || Boolean(home.data?.partial.tasks);
  const late = items.filter((item) => item.urgent).length;
  const due = items.filter((item) => (item.kind === 'task' || item.kind === 'case-task') && !item.urgent).length;

  async function complete(task: AgendaActivity) {
    setFailure(''); setNotice(`Tarefa concluída: ${task.title}`);
    try {
      await writeOptimistically(queryClient, changeListItem<AgendaActivity>('activities', task.id, (item) => ({ ...item, status: 'completed' })),
        () => agendaCall('k5_agenda_update_activity', { activityId: task.id, version: task.version, status: 'completed', idempotencyKey: crypto.randomUUID() }));
    } catch (error) {
      setNotice('');
      setFailure(error instanceof Error ? error.message : 'Não foi possível concluir a tarefa.');
    }
  }

  async function completeCaseTask({ id, caseId }: { id: string; caseId: string }) {
    setFailure('');
    try {
      const response = await fetch(`/api/cases/${encodeURIComponent(caseId)}/tasks/${encodeURIComponent(id)}`);
      if (!response.ok) throw new Error('Não foi possível concluir a tarefa.');
      const { task } = await response.json() as { task: CaseTask };
      await setCaseTaskDone(caseId, task, true);
      setNotice(`Tarefa concluída: ${task.title}`);
      invalidateWorkspaceData();
    } catch (error) { setFailure(error instanceof Error ? error.message : 'Não foi possível concluir a tarefa.'); }
  }

  return (
    <section aria-label="Hoje" className="flex flex-col gap-6">
      {!listLoading && (late > 0 || due > 0 || todayMeetings.length > 0) && (
        <p className="flex flex-wrap gap-x-[18px] gap-y-1 text-[14px]">
          {late > 0 && <StatusText tone="danger">{plural(late, 'prazo vencido', 'prazos vencidos')}</StatusText>}
          {due > 0 && <StatusText tone="warning">{plural(due, 'prazo hoje', 'prazos hoje')}</StatusText>}
          {todayMeetings.length > 0 && <StatusText>{plural(todayMeetings.length, 'reunião hoje', 'reuniões hoje')}</StatusText>}
        </p>
      )}
      {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      <p aria-live="polite" className="sr-only">{notice}</p>
      <CanvasSection title="Hoje" label="Hoje" action={<CanvasSectionLink href={calendarHref('tasks')}>Ver tarefas</CanvasSectionLink>}>
        <TodayList items={items} loading={listLoading} failed={listFailed} hasMeetings={todayMeetings.length > 0} onComplete={(task) => void complete(task)} onCompleteCaseTask={(task) => void completeCaseTask(task)} onRetry={invalidateWorkspaceData} />
        {todayMeetings.length > 0 && <DayHours meetings={todayMeetings} now={now} />}
      </CanvasSection>
      {publicationsShown && <TodayPublications rows={publishedToday} loading={!day || (publications.isPending && publications.fetchStatus !== 'idle')}
        failed={Boolean(publications.error)} onRetry={invalidateWorkspaceData} />}
    </section>
  );
}
