'use client';

import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import { StatusText } from '@/components/canvas/canvas-controls';
import { Skeleton } from '@/components/ui/skeleton';
import { agendaCall } from '@/lib/agenda-client';
import type { AgendaActivity } from '@/lib/capabilities/agenda';
import { localDate } from '@/lib/calendar-days';
import { calendarHref, taskHref } from '@/lib/office-routes';
import { invalidateWorkspaceData, queryErrorMessage, useCapabilityQuery } from '@/lib/query/workspace-query';
import { cn } from '@/lib/utils';
import { groupInboxTasks, visibleInboxGroups, type InboxFilter, type InboxSectionKey } from './inbox-model';

const filters: { value: InboxFilter; label: string }[] = [
  { value: 'all', label: 'Tudo' },
  { value: 'overdue', label: 'Atrasadas' },
  { value: 'today', label: 'Hoje' },
];

const sectionTitles: Record<InboxSectionKey, string> = {
  overdue: 'Atrasadas',
  today: 'Hoje',
  upcoming: 'Entrada',
};

function dueLabel(task: AgendaActivity, todayIso: string): string {
  if (!task.dueOn) return 'Sem data';
  if (task.dueOn === todayIso) return 'Hoje';
  const date = new Date(`${task.dueOn}T12:00:00`);
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

function dueTone(task: AgendaActivity, todayIso: string) {
  if (!task.dueOn) return 'muted' as const;
  if (task.dueOn < todayIso) return 'danger' as const;
  if (task.dueOn === todayIso) return 'warning' as const;
  return 'muted' as const;
}

export function InboxPanel({ active, onSwitchToSig }: { active: boolean; onSwitchToSig(): void }) {
  const [today] = useState(() => localDate(new Date()));
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [title, setTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const query = useCapabilityQuery(
    'k5_agenda_list_activities',
    { kind: 'task', openOnly: true, limit: 50 },
    { enabled: active },
  );

  const groups = useMemo(
    () => groupInboxTasks(query.data?.activities ?? [], today),
    [query.data, today],
  );
  const sections = useMemo(() => visibleInboxGroups(groups, filter), [groups, filter]);
  const visibleSections = sections.filter((section) => section.tasks.length > 0);
  const loading = active && query.isPending;
  const failed = Boolean(query.error);

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (trimmed.length < 2 || creating) return;
    setCreating(true);
    setActionError('');
    try {
      await agendaCall('k5_agenda_create_activity', {
        kind: 'task',
        title: trimmed,
        notes: '',
        status: 'pending',
        dueOn: filter === 'today' ? today : null,
        startsAt: null,
        endsAt: null,
        clientId: null,
        caseId: null,
        assigneeId: null,
        idempotencyKey: crypto.randomUUID(),
      });
      setTitle('');
      invalidateWorkspaceData();
    } catch (error) {
      setActionError(error instanceof Error && error.message ? error.message : 'Não foi possível criar a tarefa.');
    } finally {
      setCreating(false);
    }
  }

  async function completeTask(task: AgendaActivity) {
    if (completingId) return;
    setCompletingId(task.id);
    setActionError('');
    try {
      await agendaCall('k5_agenda_update_activity', {
        activityId: task.id,
        version: task.version,
        status: 'completed',
        idempotencyKey: crypto.randomUUID(),
      });
      invalidateWorkspaceData();
    } catch (error) {
      setActionError(error instanceof Error && error.message ? error.message : 'Não foi possível concluir a tarefa.');
    } finally {
      setCompletingId(null);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 px-5">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="font-heading text-xl font-normal">Entrada</h2>
          <span className="text-[13px] tabular-nums text-muted-foreground">{groups.counts.all}</span>
        </div>
        <button
          type="button"
          onClick={onSwitchToSig}
          className="shrink-0 rounded-full bg-secondary px-3.5 py-1.5 text-[13px] text-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-selected focus-visible:ring-2 focus-visible:ring-ring"
        >
          Sig
        </button>
      </div>

      <div className="flex shrink-0 flex-wrap gap-1.5 px-5 pt-1">
        {filters.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={filter === item.value}
            onClick={() => setFilter(item.value)}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-[13px] outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring',
              filter === item.value
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary text-foreground hover:bg-selected',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      <form onSubmit={(event) => void createTask(event)} className="shrink-0 px-5 pt-4">
        <label className="sr-only" htmlFor="inbox-quick-capture">Nova tarefa rápida</label>
        <input
          id="inbox-quick-capture"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          disabled={creating}
          placeholder="+ Nova tarefa rapida (Enter)..."
          autoComplete="off"
          className="h-10 w-full rounded-full border border-border bg-pane px-4 text-sm text-foreground outline-none transition-colors duration-150 ease-(--ease) placeholder:text-subtle-foreground focus:border-ring disabled:opacity-60"
        />
      </form>

      {actionError && <p role="alert" className="px-5 pt-3 text-[13px] text-destructive">{actionError}</p>}

      <div className="canvas-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4 [scrollbar-color:var(--border-strong)_transparent] [scrollbar-width:thin]">
        {loading ? (
          <div role="status" aria-label="Carregando tarefas" className="flex flex-col gap-3">
            <Skeleton className="h-4 w-24 bg-muted" />
            <Skeleton className="h-11 w-full bg-muted" />
            <Skeleton className="h-11 w-full bg-muted" />
            <Skeleton className="h-4 w-20 bg-muted" />
            <Skeleton className="h-11 w-full bg-muted" />
          </div>
        ) : failed ? (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="text-sm text-muted-foreground">
              {queryErrorMessage(query.error, 'Não foi possível carregar suas tarefas.')}
            </p>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="rounded-full bg-secondary px-3.5 py-1.5 text-[13px] text-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-selected focus-visible:ring-2 focus-visible:ring-ring"
            >
              Tentar novamente
            </button>
          </div>
        ) : groups.counts.all === 0 ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">Entrada livre. Capture uma tarefa acima ou acompanhe seus prazos na Agenda.</p>
            <Link
              href={calendarHref('tasks')}
              className="rounded-full px-1 text-sm text-muted-foreground underline-offset-4 outline-none transition-colors duration-150 ease-(--ease) hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              Abrir tarefas na Agenda
            </Link>
          </div>
        ) : visibleSections.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {filter === 'overdue' ? 'Nenhuma tarefa atrasada.' : filter === 'today' ? 'Nenhuma tarefa para hoje.' : 'Nada por aqui.'}
          </p>
        ) : (
          <div className="flex flex-col gap-6">
            {visibleSections.map((section) => (
              <section key={section.key} aria-label={sectionTitles[section.key]} className="flex flex-col gap-1">
                <h3 className="pb-1 text-[13px]">
                  {section.key === 'overdue'
                    ? <StatusText tone="danger">{sectionTitles[section.key]}</StatusText>
                    : <span className="font-medium text-muted-foreground">{sectionTitles[section.key]}</span>}
                </h3>
                <ul className="flex flex-col">
                  {section.tasks.map((task) => (
                    <li key={task.id} className="group flex min-h-11 items-center gap-3 rounded-md px-2 py-2 transition-colors duration-150 ease-(--ease) hover:bg-accent">
                      <input
                        type="checkbox"
                        aria-label={`Concluir ${task.title}`}
                        disabled={completingId === task.id}
                        onChange={() => void completeTask(task)}
                        className="size-5 shrink-0 cursor-pointer appearance-none rounded-full border border-border-strong bg-card outline-none transition-colors duration-150 ease-(--ease) checked:border-primary checked:bg-primary focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50"
                      />
                      <Link
                        href={taskHref(task.id)}
                        className="min-w-0 flex-1 truncate text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                      >
                        {task.title}
                      </Link>
                      <StatusText tone={dueTone(task, today)} className="shrink-0 text-[12.5px] tabular-nums">
                        {dueLabel(task, today)}
                      </StatusText>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
