'use client';

import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { CanvasSection, CanvasSectionLink } from '@/components/canvas/canvas-page';
import { useModuleOpen } from '@/components/module-access';
import { agendaCall } from '@/lib/agenda-client';
import { localDate } from '@/lib/calendar-days';
import type { AgendaActivity } from '@/lib/capabilities/agenda';
import type { HomeOverview } from '@/lib/home-overview';
import { calendarHref } from '@k5/contracts/office-routes';
import { changeListItem, writeOptimistically } from '@/lib/query/optimistic';
import { CapabilityRequestError, invalidateWorkspaceData, useCapabilityQuery, useWorkspaceQuery } from '@/lib/query/workspace-query';
import { TodayList } from './today-list';
import { TodayPublications } from './today-publications';
import { dayOf, publicationRows, todayItems, type Day } from './today';
import { useNow } from './use-minute';

const LIST_LIMIT = 50;
// A module the person cannot open has nothing for them today; it is not a failure of the section.
const unavailable = (error: unknown) => error instanceof CapabilityRequestError && ['FORBIDDEN', '403', 'NOT_FOUND', '404'].includes(error.code);
const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/** A figure that opens where it comes from: a KPI tile as a link. */
function Stat({ label, value, href, tone }: { label: string; value: ReactNode; href: string; tone?: 'urgent' }) {
  return (
    <Link href={href} className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card px-4 py-3.5 transition-colors duration-150 ease-(--ease) hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      <span className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
        {tone === 'urgent' && <span aria-hidden="true" className="size-1.5 rounded-full bg-brand" />}{label}
      </span>
      <span className="truncate font-mono text-[21px] leading-[1.45] tracking-[-0.01em]">{value}</span>
    </Link>
  );
}

/**
 * Agenda's "Hoje", once Início's dashboard: the day's figures as tiles, then "Para hoje" (personal and
 * shared-case tasks, today's meetings, fees due by tomorrow) and the courts' publications of the day
 * when Processos is open. It reads through the workspace cache like the rest of Agenda.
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
  const notifications = useCapabilityQuery('k5_notifications_list', { unreadOnly: true, limit: 4 });
  const cases = useCapabilityQuery('k5_vault_list_cases', {});
  const home = useWorkspaceQuery<HomeOverview>(['home', today], ready ? `/api/home?today=${today}` : null);
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');

  const caseNames = useMemo(() => Object.fromEntries((cases.data?.cases ?? []).map((item) => [item.id, item.name])), [cases.data]);
  const todayMeetings = useMemo(() => (meetings.data?.activities ?? []).filter((item) => item.startsAt && (!day || new Date(item.startsAt) < day.end)), [meetings.data, day]);
  const items = useMemo(() => !day ? [] : todayItems({
    // A task completed here leaves at once, before the list is read again.
    tasks: (tasks.data?.activities ?? []).filter((task) => task.status !== 'completed'),
    caseTasks: home.data?.tasks ?? [],
    meetings: todayMeetings.filter((item) => !now || new Date(item.endsAt ?? item.startsAt!) >= now),
    fees: fees.data?.installments ?? [],
  }, day, caseNames), [day, now, tasks.data, home.data, todayMeetings, fees.data, caseNames]);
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

  return (
    <section aria-label="Hoje" className="flex flex-col gap-6">
      <nav aria-label="Resumo do dia" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Vencem hoje" value={listLoading ? '–' : due} href={calendarHref('tasks')} />
        <Stat label="Atrasados" value={listLoading ? '–' : late} href={calendarHref('tasks')} tone={late ? 'urgent' : undefined} />
        <Stat label="Reuniões hoje" value={meetings.data ? todayMeetings.length : '–'} href={calendarHref('calendar')} />
        {fees.data
          ? <Stat label="A receber no mês" value={money(fees.data.summary.pendingCents)} href="/app/honorarios" />
          : <Stat label="Notificações novas" value={notifications.data ? notifications.data.notifications.length : '–'} href="/app/command-center?notificacoes=1" />}
      </nav>
      {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      <p aria-live="polite" className="sr-only">{notice}</p>
      <CanvasSection title="Para hoje" label="Para hoje" action={<CanvasSectionLink href={calendarHref('tasks')}>Ver tarefas</CanvasSectionLink>}>
        <TodayList items={items} loading={listLoading} failed={listFailed} onComplete={(task) => void complete(task)} onRetry={invalidateWorkspaceData} />
      </CanvasSection>
      {publicationsShown && <TodayPublications rows={publishedToday} loading={!day || (publications.isPending && publications.fetchStatus !== 'idle')}
        failed={Boolean(publications.error)} onRetry={invalidateWorkspaceData} />}
    </section>
  );
}
