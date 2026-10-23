'use client';

import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { Bell, Calendar, Plus } from 'lucide-react';
import { CanvasHeader, CanvasPage, CanvasRow, CanvasSection, CanvasSectionLink } from '@/components/canvas/canvas-page';
import { CanvasMeta } from '@/components/shell/shell-context';
import { Button } from '@/components/ui/button';
import { agendaCall } from '@/lib/agenda-client';
import { localDate } from '@/lib/calendar-days';
import type { AgendaActivity } from '@/lib/capabilities/agenda';
import type { HomeOverview } from '@/lib/home-overview';
import { CapabilityRequestError, invalidateWorkspaceData, useCapabilityQuery, useWorkspaceQuery } from '@/lib/query/workspace-query';
import { LumeWorkList } from './lume-work';
import { RecentCases } from './recent-cases';
import { TodayList } from './today-list';
import { dayOf, doneLabel, todayItems, type Day } from './today';
import type { LumeWork } from './types';
import { useNow } from './use-minute';
import { calendarHref } from '@/lib/office-routes';

const LIST_LIMIT = 50;
const UPCOMING = 3;
const ACTIVITY = 5;
// A module the person cannot open has nothing for them today; it is not a failure of the page.
const unavailable = (error: unknown) => error instanceof CapabilityRequestError && ['FORBIDDEN', '403', 'NOT_FOUND', '404'].includes(error.code);
const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const clock = (value: string) => new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** A figure that opens where it comes from: a KPI tile as a link. */
function Stat({ label, value, href, tone }: { label: string; value: ReactNode; href: string; tone?: 'urgent' }) {
  return (
    <Link href={href} className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card px-4 py-3.5 transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      <span className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
        {tone === 'urgent' && <span aria-hidden="true" className="size-1.5 rounded-full bg-brand" />}{label}
      </span>
      <span className="truncate font-mono text-[21px] leading-[1.45] tracking-[-0.01em]">{value}</span>
    </Link>
  );
}

/** The sentence under "Hoje": what weighs on the day, in the order the person acts on it. */
function daySentence(due: number, late: number, nextMeeting: AgendaActivity | undefined) {
  const parts = [
    late ? plural(late, 'item atrasado', 'itens atrasados') : '',
    due ? plural(due, 'vence hoje', 'vencem hoje') : '',
    nextMeeting?.startsAt ? `próxima reunião às ${clock(nextMeeting.startsAt)}` : '',
  ].filter(Boolean);
  if (!parts.length) return 'Nada vence hoje. Bom momento para adiantar os casos.';
  const text = parts.join(' · ');
  return text.charAt(0).toUpperCase() + text.slice(1) + '.';
}

/**
 * Início: the person's day first (figures, then what needs them), the cases that moved, and on the
 * side the next meetings, new notifications, what the Lume did and the latest work in the cases.
 * Everything reads through the workspace cache, so returning here is instant and refreshes quietly.
 */
export function Inicio({ lume }: { lume: LumeWork[] | null }) {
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
  const alerts = useCapabilityQuery('k5_judicial_list_alerts', { unreadOnly: true, limit: LIST_LIMIT }, { enabled: ready });
  const notifications = useCapabilityQuery('k5_notifications_list', { unreadOnly: true, limit: 4 });
  const cases = useCapabilityQuery('k5_vault_list_cases', {});
  const home = useWorkspaceQuery<HomeOverview>(['home', today], ready ? `/api/home?today=${today}` : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');

  const caseNames = useMemo(() => Object.fromEntries((cases.data?.cases ?? []).map((item) => [item.id, item.name])), [cases.data]);
  const todayMeetings = useMemo(() => (meetings.data?.activities ?? []).filter((item) => item.startsAt && (!day || new Date(item.startsAt) < day.end)), [meetings.data, day]);
  const items = useMemo(() => !day ? [] : todayItems({
    tasks: tasks.data?.activities ?? [],
    caseTasks: home.data?.tasks ?? [],
    meetings: todayMeetings.filter((item) => !now || new Date(item.endsAt ?? item.startsAt!) >= now),
    fees: fees.data?.installments ?? [],
    alerts: alerts.data?.alerts ?? [],
  }, day, caseNames), [day, now, tasks.data, home.data, todayMeetings, fees.data, alerts.data, caseNames]);
  const upcoming = (meetings.data?.activities ?? []).filter((item) => item.startsAt && now && new Date(item.startsAt) >= now).slice(0, UPCOMING);
  const sources = [tasks, meetings, fees, alerts];
  const listLoading = !day || sources.some((query) => query.isPending && query.fetchStatus !== 'idle') || home.isPending;
  const listFailed = sources.some((query) => query.error && !unavailable(query.error)) || Boolean(home.error) || Boolean(home.data?.partial.tasks);

  const late = items.filter((item) => item.urgent && item.kind !== 'publication').length;
  const due = items.filter((item) => (item.kind === 'task' || item.kind === 'case-task') && !item.urgent).length;
  const feesAvailable = Boolean(fees.data);

  async function complete(task: AgendaActivity) {
    setBusy(task.id); setFailure(''); setNotice('');
    try {
      await agendaCall('k5_agenda_update_activity', { activityId: task.id, version: task.version, status: 'completed', idempotencyKey: crypto.randomUUID() });
      setNotice(`Tarefa concluída: ${task.title}`);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'Não foi possível concluir a tarefa.');
    } finally { setBusy(null); }
  }

  const activity = home.data?.activity.slice(0, ACTIVITY) ?? [];
  return (
    <CanvasPage width="wide" className="md:gap-8">
      <CanvasMeta title="Início" subject={{ kind: 'office' }} />
      <CanvasHeader title="Hoje" eyebrow={<span className="block min-h-[1lh]">{!listLoading && daySentence(due, late, upcoming[0])}</span>}
        actions={<>
          <Button variant="ghost" size="lg" className="text-muted-foreground max-md:h-11" onClick={invalidateWorkspaceData}>Atualizar</Button>
          <Button asChild variant="outline" size="lg" className="max-md:h-11 [&_svg]:size-3.5"><Link href={calendarHref('tasks', { action: 'new' })}><Plus aria-hidden="true" />Nova tarefa</Link></Button>
        </>} />

      <nav aria-label="Resumo do dia" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Vencem hoje" value={listLoading ? '–' : due} href={calendarHref('tasks')} />
        <Stat label="Atrasados" value={listLoading ? '–' : late} href={calendarHref('tasks')} tone={late ? 'urgent' : undefined} />
        <Stat label="Reuniões hoje" value={meetings.data ? todayMeetings.length : '–'} href={calendarHref('calendar')} />
        {feesAvailable
          ? <Stat label="A receber no mês" value={money(fees.data!.summary.pendingCents)} href="/app/honorarios" />
          : <Stat label="Notificações novas" value={notifications.data ? notifications.data.notifications.length : '–'} href="/app/command-center?notificacoes=1" />}
      </nav>

      {failure && <p role="alert" className="-mt-4 text-sm text-destructive">{failure}</p>}
      <p aria-live="polite" className="sr-only">{notice}</p>

      <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-10">
        <div className="flex min-w-0 flex-col gap-8 md:gap-10">
          <CanvasSection title="Para hoje" label="Para hoje" action={<CanvasSectionLink href={calendarHref('tasks')}>Ver tarefas</CanvasSectionLink>}>
            <TodayList items={items} loading={listLoading} failed={listFailed} busy={busy} onComplete={(task) => void complete(task)} onRetry={invalidateWorkspaceData} />
          </CanvasSection>
          <div>
            <RecentCases now={now} cases={home.error ? null : (home.data?.cases ?? []).slice(0, 3).map((item) => ({ id: item.id, name: item.name, summary: item.description, updatedAt: item.updatedAt, people: [] }))} />
          </div>
        </div>

        <aside aria-label="Mais do dia" className="flex min-w-0 flex-col gap-8">
          <CanvasSection title="Próximas reuniões" label="Próximas reuniões" action={<CanvasSectionLink href={calendarHref('calendar')}>Agenda</CanvasSectionLink>}>
            {!meetings.data ? <p role="status" className="text-sm text-muted-foreground">{meetings.error ? 'Não foi possível carregar as reuniões.' : 'Carregando…'}</p>
              : upcoming.length ? <div className="flex flex-col gap-0.5">{upcoming.map((item) => (
                <CanvasRow key={item.id} stacked icon={<Calendar />} title={item.title} href={calendarHref('calendar', { activityId: item.id })}
                  detail={new Date(item.startsAt!).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })}
                  meta={<time dateTime={item.startsAt!}>{clock(item.startsAt!)}</time>} />
              ))}</div>
              : <p className="text-sm text-muted-foreground">Nenhuma reunião nos próximos 7 dias.</p>}
          </CanvasSection>

          <CanvasSection title="Notificações" label="Notificações novas" action={<CanvasSectionLink href="/app/command-center?notificacoes=1">Ver todas</CanvasSectionLink>}>
            {!notifications.data ? <p role="status" className="text-sm text-muted-foreground">{notifications.error ? 'Não foi possível carregar as notificações.' : 'Carregando…'}</p>
              : notifications.data.notifications.length ? <div className="flex flex-col gap-0.5">{notifications.data.notifications.map((item) => (
                <CanvasRow key={item.id} stacked icon={<Bell />} title={item.title} detail={item.summary} href={item.href}
                  meta={now && <time dateTime={item.createdAt}>{doneLabel(item.createdAt, now)}</time>} />
              ))}</div>
              : <p className="text-sm text-muted-foreground">Nenhuma notificação nova.</p>}
          </CanvasSection>

          <div className="max-md:hidden"><LumeWorkList work={lume} now={now} /></div>

          <CanvasSection title="Atividade nos casos" label="Atividade recente nos casos">
            {home.error ? <p role="alert" className="text-sm text-muted-foreground">Não foi possível carregar a atividade.</p>
              : !home.data ? <p role="status" className="text-sm text-muted-foreground">Carregando…</p>
              : activity.length ? <ol className="flex flex-col">{activity.map((item) => (
                <li key={item.id}>
                  <Link href={item.href} className="flex min-w-0 flex-col gap-0.5 rounded-md px-2 py-2 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                    <span className="truncate text-[13.5px]">{item.title}</span>
                    <span className="flex min-w-0 items-baseline gap-2 text-xs text-muted-foreground">
                      <span className="truncate">{[item.actor, item.caseName].filter(Boolean).join(' · ')}</span>
                      <time dateTime={item.at} className="ml-auto shrink-0 font-mono">{now && doneLabel(item.at, now)}</time>
                    </span>
                  </Link>
                </li>
              ))}</ol>
              : <p className="text-sm text-muted-foreground">Nada novo nos casos recentes.</p>}
            {home.data?.partial.activity && <p role="alert" className="text-xs text-muted-foreground">A atividade de alguns casos não pôde ser carregada.</p>}
          </CanvasSection>
        </aside>
      </div>
    </CanvasPage>
  );
}
