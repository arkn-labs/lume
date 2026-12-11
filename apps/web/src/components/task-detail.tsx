'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { CanvasHeader, CanvasPage, CanvasSection } from '@/components/canvas/canvas-page';
import { StatusText } from '@/components/canvas/canvas-controls';
import { TASK_TONES } from '@/components/canvas/status';
import { CanvasMeta } from '@/components/shell/shell-context';
import { capabilityQuery, invalidateWorkspaceData, queryErrorMessage, useCapabilityQuery, WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { localDate } from '@/lib/calendar-days';
import type { AgendaActivity } from '@/lib/capabilities/agenda';
import { Button } from './ui/button';
import { LumeLogo } from './lume-logo';
import { BackLink, Facts } from './agenda-detail';
import { dayWord, statusWords } from './agenda-rows';
import { calendarHref, clientHref } from '@/lib/office-routes';

const AgendaEditor = dynamic(() => import('./agenda-forms').then(module => module.AgendaEditor));

const dateLabel = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR');
const instantLabel = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const linkClass = 'underline decoration-border-strong underline-offset-4 hover:decoration-current';

function when(activity: AgendaActivity, today: string) {
  if (!activity.dueOn) return statusWords[activity.status];
  const open = activity.status === 'pending' || activity.status === 'in_progress';
  if (!open) return `${statusWords[activity.status]} · ${dateLabel(activity.dueOn)}`;
  return `${statusWords[activity.status]} · ${activity.dueOn < today ? 'venceu' : 'vence'} ${dayWord(activity.dueOn, today, { withDate: true })}`;
}

/** A task as its own page in the canvas: what it is about, who has it, and its notes. */
export function TaskDetail({ taskId, from = 'list' }: { taskId: string; from?: 'list' | 'kanban' }) {
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');
  const queryClient = useQueryClient();
  const task = useQuery({
    ...capabilityQuery('k5_agenda_get_activity', { activityId: taskId }),
    // A task opened from the list shows at once with the row it came from, then refreshes.
    placeholderData: () => {
      for (const [, list] of queryClient.getQueriesData<{ activities?: AgendaActivity[] }>({ queryKey: [...WORKSPACE_KEY, 'agenda-list'] })) {
        const activity = list?.activities?.find(item => item.id === taskId);
        if (activity) return { activity };
      }
      return undefined;
    },
  });
  const activity = task.data?.activity;
  const isTask = activity?.kind === 'task';
  const members = useCapabilityQuery('k5_agenda_list_members', {}, { enabled: isTask });
  const cases = useCapabilityQuery('k5_vault_list_cases', {}, { enabled: isTask });
  const client = useCapabilityQuery('k5_crm_get_client', { clientId: activity?.clientId ?? '' }, { enabled: isTask && Boolean(activity?.clientId), keepPrevious: false });
  const partial = Boolean(members.error || cases.error || client.error);
  const retry = () => invalidateWorkspaceData();

  const back = from === 'kanban' ? <BackLink href={calendarHref('tasks', { layout: 'kanban' })}>Voltar ao quadro</BackLink> : <BackLink href={calendarHref('tasks')}>Tarefas</BackLink>;
  const failure = activity && !isTask ? 'Registro não encontrado neste escritório.' : !activity && task.error ? queryErrorMessage(task.error, 'Não foi possível carregar a tarefa.') : '';
  if (failure) return <CanvasPage className="gap-5 md:gap-5">{back}<CanvasHeader title="Tarefa indisponível" />
    <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-[13.5px] text-destructive">{failure}</p><Button variant="outline" onClick={retry}>Tentar novamente</Button></div></CanvasPage>;
  if (!activity) return <CanvasPage>{back}<p role="status" className="text-[13.5px] text-muted-foreground">Carregando tarefa…</p></CanvasPage>;

  const today = localDate(new Date());
  const memberList = members.data?.members ?? [];
  const caseList = cases.data?.cases ?? [];
  const clientRecord = client.data?.client ?? null;
  const caseName = caseList.find(item => item.id === activity.caseId)?.name;
  return <CanvasPage className="gap-6 md:gap-8">
    <CanvasMeta title={activity.title} subject={{ kind: 'module', slug: 'calendar', title: activity.title }} />
    <div className="flex flex-col gap-3">
      {back}
      <CanvasHeader eyebrow={when(activity, today)} title={<span className="break-words">{activity.title}</span>}
        actions={<Button variant="outline" onClick={() => { setNotice(''); setEditing(true); }}>Editar tarefa</Button>} />
    </div>
    {notice && <p role="status" className="-mt-3 text-[13px] text-muted-foreground">{notice}</p>}
    {partial && <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-[13.5px] text-destructive">Alguns vínculos não puderam ser carregados e aparecem sem nome.</p><Button variant="outline" onClick={retry}>Tentar novamente</Button></div>}
    <CanvasSection title="Detalhes">
      <Facts items={[
        { label: 'Situação', value: TASK_TONES[activity.status] === 'muted' ? statusWords[activity.status] : <StatusText tone={TASK_TONES[activity.status]}>{statusWords[activity.status]}</StatusText> },
        { label: 'Data', value: activity.dueOn ? dateLabel(activity.dueOn) : 'Sem data', mono: Boolean(activity.dueOn) },
        { label: 'Responsável', value: activity.assigneeId ? memberList.find(member => member.id === activity.assigneeId)?.name ?? 'Responsável anterior' : 'Sem responsável' },
        { label: 'Cliente', value: activity.clientId ? <Link href={clientHref(activity.clientId)} className={linkClass}>{clientRecord?.name ?? 'Abrir cliente'}</Link> : 'Sem cliente' },
        { label: 'Caso do Cofre', value: activity.caseId ? <Link href={`/app/vault/cases/${encodeURIComponent(activity.caseId)}`} className={linkClass}>{caseName ?? 'Abrir caso'}</Link> : 'Sem caso' },
        { label: 'Criada em', value: instantLabel(activity.createdAt), mono: true },
        { label: 'Atualizada em', value: instantLabel(activity.updatedAt), mono: true },
      ]} />
    </CanvasSection>
    <CanvasSection title="Observações" label="Observações">
      <p className="max-w-[68ch] text-[14.5px] leading-relaxed break-words whitespace-pre-wrap text-muted-foreground">{activity.notes || 'Sem observações.'}</p>
    </CanvasSection>
    {activity.agentConversationId && <Link href={`/app/agents?conversationId=${encodeURIComponent(activity.agentConversationId)}${activity.caseId ? `&caseId=${encodeURIComponent(activity.caseId)}` : ''}`}
      className="inline-flex min-h-11 items-center gap-2 self-start rounded-md text-[13.5px] text-brand-ink hover:underline focus-visible:outline-2 focus-visible:outline-ring md:min-h-8"><LumeLogo className="h-3.5" />Abrir sessão da Justisia</Link>}
    {editing && <AgendaEditor mode="activity" fields="task-details" activity={activity} cases={caseList} clients={clientRecord ? [clientRecord] : []} members={memberList} day={today} caseId="" clientId="" timeZone={Intl.DateTimeFormat().resolvedOptions().timeZone}
      close={() => setEditing(false)} saved={() => { setEditing(false); setNotice('Tarefa atualizada.'); }} />}
  </CanvasPage>;
}
