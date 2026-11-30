'use client';

import type { ReactNode } from 'react';
import { CheckIcon, XIcon } from '@/components/ui/icons';
import { InitialsAvatar, StatusText } from '@/components/canvas/canvas-controls';
import { CanvasRow } from '@/components/canvas/canvas-page';
import { Skeleton } from '@/components/ui/skeleton';
import type { Choice } from '@/lib/agenda-client';
import { activityDate, addDays, clockTime, dayMonth, dayWord, isOpenActivity as isOpen, isUrgent, statusWords } from '@k5/contracts/agenda';
import type { AgendaActivity, CrmClient } from '@/lib/capabilities/agenda';
import { clientHref, taskHref } from '@k5/contracts/office-routes';
import { stageLabels } from '@k5/contracts/crm-client';
import type { PortalClientStatus } from '@/lib/client-portal/overview-contracts';
import { portalCountLines, portalStateLine } from '@/components/client-portal/office-status';

export { activityDate, addDays, clockTime, dayMonth, dayWord, isUrgent, longDate, statusWords } from '@k5/contracts/agenda';
export { stageLabels } from '@k5/contracts/crm-client';


export type Names = { cases: Choice[]; clients: Choice[]; members: Choice[] };
const nameIn = (choices: Choice[], id: string | null) => id ? choices.find(choice => choice.id === id)?.name : undefined;

/** What the activity is about: its case, its client and who is responsible, in that order. */
export function contextOf(activity: AgendaActivity, names: Names) {
  return [nameIn(names.cases, activity.caseId), nameIn(names.clients, activity.clientId), nameIn(names.members, activity.assigneeId)].filter(Boolean).join(', ') || undefined;
}

/** What a row says under its title: the case, or the client when it has no case. */
const aboutOf = (activity: AgendaActivity, names: Names) => nameIn(names.cases, activity.caseId) ?? nameIn(names.clients, activity.clientId);

/** A deadline in color: late in red, today or tomorrow in amber, anything else quiet. */
function dueTone(date: string, today: string, open: boolean) {
  if (!open) return 'muted' as const;
  return date < today ? 'danger' as const : date <= addDays(today, 1) ? 'warning' as const : 'muted' as const;
}

export type TaskGroup = { key: string; title: string; tone: 'danger' | 'warning' | 'muted'; tasks: AgendaActivity[] };

/** Tarefas by what comes first: Vencidas, Hoje, Esta semana, Depois and Sem data, leaving out the empty ones. */
export function taskGroups(activities: readonly AgendaActivity[], today: string): TaskGroup[] {
  const weekEnd = addDays(today, 7);
  const groups: TaskGroup[] = [
    { key: 'late', title: 'Vencidas', tone: 'danger', tasks: [] }, { key: 'today', title: 'Hoje', tone: 'warning', tasks: [] },
    { key: 'week', title: 'Esta semana', tone: 'muted', tasks: [] }, { key: 'later', title: 'Depois', tone: 'muted', tasks: [] },
    { key: 'none', title: 'Sem data', tone: 'muted', tasks: [] },
  ];
  for (const task of activities) {
    const due = task.dueOn;
    groups[!due ? 4 : due < today ? 0 : due === today ? 1 : due <= weekEnd ? 2 : 3]!.tasks.push(task);
  }
  return groups.filter((group) => group.tasks.length);
}

/** The task checkbox: the prototype's square in the secondary ink, a check once done. */
function TaskCheck({ activity, disabled, onToggle }: { activity: AgendaActivity; disabled: boolean; onToggle: () => void }) {
  const done = activity.status === 'completed';
  return (
    <label className="group/check relative -m-2 flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground has-disabled:cursor-default max-md:after:absolute max-md:after:-inset-1.5">
      <input type="checkbox" aria-label={`${done ? 'Reabrir' : 'Concluir'} ${activity.title}`} checked={done} disabled={disabled} onChange={onToggle}
 className="peer size-[13px] appearance-none rounded-[3px] border border-current checked:border-transparent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:opacity-50" />
 <CheckIcon aria-hidden="true" className="pointer-events-none absolute size-2.5 opacity-0 group-hover/check:opacity-70 peer-checked:hidden peer-disabled:hidden" />
 <CheckIcon aria-hidden="true" className="pointer-events-none absolute hidden size-4 peer-checked:block" />
 </label>
 );
}

/** A row of Tarefas: the checkbox, the title over its case and client, the due date and the situation. */
export function TaskRow({ activity, today, names, busy, onToggle }: { activity: AgendaActivity; today: string; names: Names; busy: boolean; onToggle: (activity: AgendaActivity) => void }) {
  const open = isOpen(activity);
  const about = aboutOf(activity, names);
  const state = activity.status === 'in_progress' ? 'em andamento' : activity.status === 'cancelled' ? 'cancelada' : null;
 const lead = activity.status ==='cancelled'
    ? { icon: <XIcon /> }
    : { control: <TaskCheck activity={activity} disabled={busy} onToggle={() => onToggle(activity)} /> };
  return (
    <CanvasRow stacked {...lead} title={activity.title} detail={[about, state].filter(Boolean).join(', ') || undefined}
      meta={activity.dueOn ? <StatusText tone={dueTone(activity.dueOn, today, open)}>{activity.dueOn === today ? 'Hoje' : dayMonth(activity.dueOn)}</StatusText> : undefined}
      href={taskHref(activity.id)} label={activity.title} />
  );
}

/** A row of Agenda: a meeting at its time, a deadline on its date, and the day in words. */
export function AgendaRow({ activity, today, names, onOpen }: { activity: AgendaActivity; today: string; names: Names; onOpen: (activity: AgendaActivity) => void }) {
  const meeting = activity.kind === 'meeting';
  const date = activityDate(activity);
  const detail = meeting ? `${clockTime(activity.startsAt!)} às ${clockTime(activity.endsAt!)}` : aboutOf(activity, names);
  const word = date ? dayWord(date, today, { withDate: true }) : '';
  return (
    <CanvasRow stacked title={activity.title} detail={detail}
      meta={date ? <StatusText tone={meeting ? 'muted' : dueTone(date, today, isOpen(activity))}>{word.charAt(0).toUpperCase() + word.slice(1)}</StatusText> : undefined}
      label={activity.title}
      {...(meeting ? { onClick: () => onOpen(activity) } : { href: taskHref(activity.id) })} />
  );
}

const stageTone = { active: 'success', prospect: 'warning', archived: 'muted' } as const;

/**
 * A row of Clientes: the initials, the relationship under the name in its color, the cases on the
 * right and, under them, the portal's most urgent state in its color (nothing without a portal).
 */
export function ClientRow({ client, portal }: { client: CrmClient; portal?: PortalClientStatus }) {
  const cases = client.caseIds.length;
  const lines = portal ? portalCountLines(portal) : [];
  const state = portal && !lines.length ? portalStateLine(portal.portalState, portal.lastAccessAt) : null;
  const first = lines[0] ?? state;
  const spoken = [...lines, ...(state ? [state] : [])].map(line => line.text).join(', ');
  return (
    <CanvasRow stacked icon={<InitialsAvatar name={client.name} />} title={client.name}
      detail={<StatusText tone={stageTone[client.stage]}>{stageLabels[client.stage]}</StatusText>}
      meta={cases ? `${cases} ${cases === 1 ? 'caso' : 'casos'}` : 'Sem caso'}
      status={first ? <StatusText tone={first.tone} className="text-[12.5px]">{first.text}</StatusText> : undefined}
      href={clientHref(client.id)} label={spoken ? `${client.name}, ${spoken}` : client.name} />
  );
}

/** Rows standing in for a list that is still loading. */
export function RowsLoading({ label, rows = 4 }: { label: string; rows?: number }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-0.5">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex min-h-14 items-center gap-3 py-2">
          <Skeleton className="size-4 shrink-0 rounded-sm" />
          <div className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-3.5 w-2/5" /><Skeleton className="h-3 w-3/5" /></div>
          <Skeleton className="h-3.5 w-12" />
        </div>
      ))}
    </div>
  );
}

/** The quiet sentence of an empty list. */
export function EmptyRows({ children }: { children: ReactNode }) {
  return <p className="py-3 text-[13.5px] text-muted-foreground">{children}</p>;
}
