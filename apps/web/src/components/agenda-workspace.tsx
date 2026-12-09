'use client';

import { z } from 'zod';
import dynamic from 'next/dynamic';
import { useRouter } from '@/components/lume/canvas-navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowsClockwiseIcon, CalendarBlankIcon, CheckSquareIcon, KanbanIcon, ListBulletsIcon, UserPlusIcon, UsersIcon } from '@/components/ui/icons';
import Link from 'next/link';
import { officeHref } from '@/lib/office-routes';
import { cn } from '@/lib/utils';
import { CanvasPage } from '@/components/canvas/canvas-page';
import { Button } from '@/components/ui/button';
import { agendaCall } from '@/lib/agenda-client';
import { calendarDays, localDate, monthMarks } from '@/lib/calendar-days';
import { legalAreaLabels, legalAreas, type AgendaActivity, type CrmClient } from '@/lib/capabilities/agenda';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { changeListItem, writeOptimistically } from '@/lib/query/optimistic';
import { capabilityQuery, invalidateWorkspaceData, queryErrorMessage, readCapability, useCapabilityQuery, useWorkspaceQuery, WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { portalClientStatusesDto, type PortalClientStatus } from '@/lib/client-portal/overview-contracts';
import { portalHidden } from './client-portal/office-status';
import { MonthCard } from './agenda-calendar';
import { FilterMenu, SearchField } from './agenda-filters';
import { ChoiceGroup, SegmentedBar, StatusText } from '@/components/canvas/canvas-controls';
import { viewTitle } from '@/components/canvas/canvas-page';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { activityDate, addDays, AgendaRow, ClientRow, EmptyRows, RowsLoading, stageLabels, taskGroups, TaskRow, type Names } from './agenda-rows';
import { AgendaSuggestions } from './agenda-suggestions';
import { ClientPicker } from './client-picker';
import { NewMenu, OfficeNavigation } from './office-navigation';
import { Hint } from '@/components/ui/tooltip';
import { useTaskMoves } from './task-moves';
import { DayOverview } from './inicio/day-overview';
import { AgendaTimeGrid } from './agenda-time-grid';
import { shiftIsoDate, type CalendarSpan } from './agenda-time-grid-model';

const AgendaEditor = dynamic(() => import('./agenda-forms').then(module => module.AgendaEditor));
const CalendarPanel = dynamic(() => import('./google/calendar-panel').then(module => module.CalendarPanel));
const TaskBoard = dynamic(() => import('./task-board').then(module => module.TaskBoard), { ssr: false });

type View = 'tasks' | 'calendar' | 'clients';
type Layout = 'list' | 'kanban';
type Situation = 'open' | 'completed' | 'cancelled';
type Editor = { mode: 'activity'; activity?: AgendaActivity } | { mode: 'client'; client?: CrmClient };
type LegalArea = (typeof legalAreas)[number];

const PAGE = 50;
const WEEK = 7;
const heads: Record<View, { title: string; action: string; empty: string; loading: string }> = {
  tasks: { title: 'Tarefas', action: 'Nova tarefa', empty: 'Nenhuma tarefa aberta.', loading: 'Carregando tarefas' },
  calendar: { title: 'Agenda', action: 'Nova reunião', empty: 'Nenhum compromisso nos próximos sete dias.', loading: 'Carregando agenda' },
  clients: { title: 'Clientes', action: 'Novo cliente', empty: 'Nenhum cliente encontrado.', loading: 'Carregando clientes' },
};
const situations = [{ value: 'open', label: 'Abertas' }, { value: 'completed', label: 'Concluídas' }, { value: 'cancelled', label: 'Canceladas' }] as const;
const stageOptions = [{ value: '', label: 'Todos' }, ...Object.entries(stageLabels).map(([value, label]) => ({ value, label }))];
const areaOptions = [{ value: '', label: 'Todas' }, ...legalAreas.map(area => ({ value: area, label: legalAreaLabels[area] }))];
const layouts = [{ value: 'list', label: 'Ver em lista', icon: <ListBulletsIcon className="size-3.5" aria-hidden="true" /> }, { value: 'kanban', label: 'Ver em quadro', icon: <KanbanIcon className="size-3.5" aria-hidden="true" /> }] as const;
type CalendarMode = 'office' | 'personal';
const sources = [
  { value: 'office', label: 'Escritório', hint: 'Reuniões e tarefas do escritório.' },
  { value: 'personal', label: 'Google', hint: 'Sua agenda Google pessoal.' },
] as const;
// The source last chosen on this device; read after hydration, like the day.
const SOURCE_KEY = 'k5-agenda-source';
function storedSource(): CalendarMode | null {
  try { const value = window.localStorage.getItem(SOURCE_KEY); return value === 'office' || value === 'personal' ? value : null; } catch { return null; }
}
function storeSource(value: CalendarMode) {
  try { window.localStorage.setItem(SOURCE_KEY, value); } catch { /* storage unavailable: the choice lasts this visit */ }
}

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;
function savedNotice(editor: Editor, fallbackKind: 'task' | 'meeting') {
  if (editor.mode === 'client') return editor.client ? 'Cliente atualizado.' : 'Cliente cadastrado.';
  const name = (editor.activity?.kind ?? fallbackKind) === 'meeting' ? 'Reunião' : 'Tarefa';
  return `${name} ${editor.activity ? 'atualizada' : 'criada'}.`;
}
const message = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

/** The office's day to day: Agenda and Tarefas inside Calendário, Clientes inside Escritório, each a list of rows (`Main.dc.html`, `v.modulo`). */
export function AgendaWorkspace({ initialCaseId, initialClientId, initialActivityId, initialProposalId = '', initialView = 'tasks', initialAction = '', initialPersonalEventId = '', initialTaskLayout = 'list' }: {
  initialTaskLayout?: Layout; initialCaseId: string; initialClientId: string; initialActivityId: string; initialProposalId?: string; initialView?: View; initialAction?: string; initialPersonalEventId?: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const view = initialView;
  const [taskLayout, setTaskLayout] = useState(initialTaskLayout);
  const board = view === 'tasks' && taskLayout === 'kanban';
  const [calendarMode, setCalendarMode] = useState<CalendarMode>(initialPersonalEventId ? 'personal' : 'office');
  const [calendarLayout, setCalendarLayout] = useState<'grade' | 'lista'>('grade');
  const [calendarSpan, setCalendarSpan] = useState<CalendarSpan>('3d');
  const personal = view === 'calendar' && calendarMode === 'personal';
  const [day, setDay] = useState('');
  const [timeZone, setTimeZone] = useState('');
  const [caseId, setCaseId] = useState(initialCaseId);
  const [clientId, setClientId] = useState(initialClientId);
  const [situation, setSituation] = useState<Situation>('open');
  const [stage, setStage] = useState('');
  const [legalArea, setLegalArea] = useState('');
  const [query, setQuery] = useState('');
  const searchQuery = useDebouncedValue(query);
  const [offset, setOffset] = useState(0);
  // Clients chosen in the picker or read one by one for row labels, beyond the CRM's first page.
  const [extraClients, setExtraClients] = useState<CrmClient[]>([]);
  const [failure, setFailure] = useState('');
  const [newKind, setNewKind] = useState<'task' | 'meeting'>(view === 'calendar' ? 'meeting' : 'task');
  const [editor, setEditor] = useState<Editor | null>(initialAction === 'new' ? { mode: view === 'clients' ? 'client' : 'activity' } : null);
  const [busy, setBusy] = useState(false);
  // Tasks whose checkbox was just ticked: the row shows the change at once and waits for the server.
  const [toggling, setToggling] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState('');
  // Writes already mark the cache stale; Atualizar asks the server again for what is on screen.
  const refresh = useCallback(() => { setFailure(''); invalidateWorkspaceData(); }, []);
  const today = day ? localDate(new Date()) : '';

  useEffect(() => {
    // Resolve the person's civil date after hydration, rather than using the server's timezone.
    // The remembered source comes in the same frame, so the office lists never load for a Google choice.
    const frame = requestAnimationFrame(() => {
      setDay(localDate(new Date())); setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
      const source = initialPersonalEventId ? null : storedSource();
      if (source) setCalendarMode(source);
    });
    return () => cancelAnimationFrame(frame);
  }, [initialPersonalEventId]);
  function changeCalendarMode(mode: CalendarMode) {
    setCalendarMode(mode); storeSource(mode);
  }

  // The case, member and client choices every view shares; cached, so the other views open with them.
  const casesQuery = useCapabilityQuery('k5_vault_list_cases', {});
  const membersQuery = useCapabilityQuery('k5_agenda_list_members', {});
  const clientsQuery = useCapabilityQuery('k5_crm_list_clients', { limit: 100, offset: 0 });
  const cases = useMemo(() => casesQuery.data?.cases ?? [], [casesQuery.data]);
  const members = useMemo(() => membersQuery.data?.members ?? [], [membersQuery.data]);
  const clients = useMemo(() => {
    const first = clientsQuery.data?.clients ?? [];
    return [...first, ...extraClients.filter(client => !first.some(item => item.id === client.id))];
  }, [clientsQuery.data, extraClients]);
  const optionsReady = Boolean(casesQuery.data && membersQuery.data && clientsQuery.data);
  const optionsError = casesQuery.error ?? membersQuery.error ?? clientsQuery.error;
  const optionsFailure = optionsError && !optionsReady ? queryErrorMessage(optionsError, 'Não foi possível carregar os vínculos.') : '';
  const names: Names = { cases, clients, members };

  const initialActivity = useCapabilityQuery('k5_agenda_get_activity', { activityId: initialActivityId }, { enabled: Boolean(initialActivityId), keepPrevious: false });
  const [openedActivity, setOpenedActivity] = useState('');
  if (initialActivity.data && openedActivity !== initialActivityId) { setOpenedActivity(initialActivityId); setEditor({ mode: 'activity', activity: initialActivity.data.activity }); }
  const activityFailure = initialActivity.error ? queryErrorMessage(initialActivity.error, 'Atividade indisponível.') : '';

  const counting = view === 'clients' && Boolean(day);
  const prospects = useCapabilityQuery('k5_crm_list_clients', { stage: 'prospect', limit: 1 }, { enabled: counting });
  const activeClients = useCapabilityQuery('k5_crm_list_clients', { stage: 'active', limit: 1 }, { enabled: counting });
  const archivedClients = useCapabilityQuery('k5_crm_list_clients', { stage: 'archived', limit: 1 }, { enabled: counting });
  const portfolio = activeClients.data && prospects.data && archivedClients.data ? { active: activeClients.data.total, prospect: prospects.data.total, archived: archivedClients.data.total } : null;

  const month = day.slice(0, 7);
  const markersQuery = useQuery({
    queryKey: [...WORKSPACE_KEY, 'agenda-markers', { month, searchQuery, caseId, clientId }],
    enabled: view === 'calendar' && calendarMode === 'office' && Boolean(month),
    queryFn: async ({ signal }) => {
      const [year, index] = month.split('-').map(Number);
      const from = new Date(year, index - 1, 1); const to = new Date(year, index, 1);
      const all: AgendaActivity[] = [];
      for (let next = 0; ; next += 100) {
        const result = await readCapability('k5_agenda_list_activities', { query: searchQuery, dueFrom: localDate(from), dueTo: localDate(new Date(year, index, 0)), from: from.toISOString(), to: to.toISOString(), ...(caseId ? { caseId } : {}), ...(clientId ? { clientId } : {}), limit: 100, offset: next }, signal);
        all.push(...result.activities);
        if (all.length >= result.total || !result.activities.length) break;
      }
      return { counts: calendarDays(month, all), marks: monthMarks(all, today, addDays(today, 1)) };
    },
  });
  const markers = markersQuery.data?.counts ?? {};
  const dayMarks = markersQuery.data?.marks ?? {};
  const markersLoading = markersQuery.isFetching;
  const markerFailure = markersQuery.error ? 'Não foi possível carregar os marcadores do mês.' : '';

  const listQuery = useQuery({
    queryKey: [...WORKSPACE_KEY, 'agenda-list', { view, board, day, caseId, clientId, searchQuery, situation, stage, legalArea, offset, calendarLayout, calendarSpan }],
    enabled: Boolean(day) && !personal,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      if (view === 'clients') {
        const result = await readCapability('k5_crm_list_clients', { query: searchQuery, ...(caseId ? { caseId } : {}), ...(stage ? { stage } : {}), ...(legalArea ? { legalArea: legalArea as LegalArea } : {}), limit: PAGE, offset }, signal);
        return { clients: result.clients, activities: [] as AgendaActivity[], total: result.total };
      }
      const links = { ...(caseId ? { caseId } : {}), ...(clientId ? { clientId } : {}) };
      const fetchDays = view === 'calendar' && calendarLayout === 'grade' ? Math.max(WEEK, calendarSpan === '5d' ? 5 : 3) : WEEK;
      const start = new Date(`${day}T00:00:00`); const end = new Date(start); end.setDate(end.getDate() + fetchDays);
      const scope = view === 'tasks'
        ? { kind: 'task' as const, ...(board ? {} : situation === 'open' ? { openOnly: true } : { status: situation }) }
        : { dueFrom: day, dueTo: addDays(day, fetchDays - 1), from: start.toISOString(), to: end.toISOString() };
      const result = await readCapability('k5_agenda_list_activities', { query: searchQuery, ...scope, ...links, limit: PAGE, offset }, signal);
      const all = [...result.activities];
      // The board shows every task at once, so it reads the remaining pages too.
      for (let next = all.length; board && next < result.total; next += 100) {
        const page = await readCapability('k5_agenda_list_activities', { kind: 'task', query: searchQuery, ...links, limit: 100, offset: next }, signal);
        all.push(...page.activities);
        if (!page.activities.length) break;
      }
      return { clients: [] as CrmClient[], activities: all, total: result.total };
    },
  });
  const activities = useMemo(() => listQuery.data?.activities ?? [], [listQuery.data]);
  const clientRows = listQuery.data?.clients ?? [];
  const total = listQuery.data?.total ?? 0;
  // Rows show at once from the cache; only a first load with nothing to show keeps the skeleton.
  const loading = !listQuery.data && listQuery.fetchStatus !== 'idle';
  const refreshing = listQuery.isFetching && !loading;
  const listFailure = listQuery.error && !listQuery.data ? queryErrorMessage(listQuery.error, 'Não foi possível carregar.') : '';
  const moves = useTaskMoves(activities);
  // The portal's state for the clients on screen, in one read; people who only see shared cases get nothing.
  const portalIds = view === 'clients' ? clientRows.map(client => client.id).join(',') : '';
  const portalQuery = useWorkspaceQuery<unknown>(['client-portal-statuses', portalIds], portalIds ? `/api/client-portal/overview/clients?ids=${encodeURIComponent(portalIds)}` : null);
  const portalStatuses = useMemo(() => {
    const parsed = portalQuery.data === undefined ? null : portalClientStatusesDto.safeParse(portalQuery.data);
    return new Map<string, PortalClientStatus>(parsed?.success ? parsed.data.clients.map(status => [status.clientId, status]) : []);
  }, [portalQuery.data]);
  const portalFailure = Boolean(portalIds) && Boolean(portalQuery.error) && !portalHidden(portalQuery.error) && !portalStatuses.size;

  // Labels for the rows: clients beyond the first page of the CRM are read one by one, through the cache.
  useEffect(() => {
    const missing = [...new Set([clientId, ...activities.map(activity => activity.clientId)].filter((id): id is string => Boolean(id)))].filter(id => !clients.some(client => client.id === id));
    if (!optionsReady || !missing.length) return;
    let cancelled = false;
    void Promise.all(missing.map(id => queryClient.fetchQuery(capabilityQuery('k5_crm_get_client', { clientId: id })).then(result => result.client).catch(() => null))).then(results => {
      const found = results.filter((client): client is CrmClient => client !== null);
      if (!cancelled && found.length) setExtraClients(current => [...current, ...found.filter(client => !current.some(item => item.id === client.id))]);
    });
    return () => { cancelled = true; };
  }, [activities, clientId, clients, optionsReady, queryClient]);

  function filter<T>(set: (value: T) => void) {
    return (value: T) => { set(value); setOffset(0); };
  }
  async function toggle(activity: AgendaActivity) {
    const status = activity.status === 'completed' ? 'pending' : 'completed';
    setFailure(''); setToggling(current => new Set(current).add(activity.id));
    try {
      await writeOptimistically(queryClient, changeListItem<AgendaActivity>('activities', activity.id, item => ({ ...item, status })),
        () => agendaCall('k5_agenda_update_activity', { activityId: activity.id, version: activity.version, status, idempotencyKey: crypto.randomUUID() }));
    } catch (error) { setFailure(message(error, 'Não foi possível atualizar.')); }
    finally { setToggling(current => { const next = new Set(current); next.delete(activity.id); return next; }); }
  }
  async function delegate(activity: AgendaActivity) {
    setBusy(true); setFailure('');
    try {
      const response = await fetch('/api/agenda/delegate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ activityId: activity.id, timeZone }) });
      const result: unknown = await response.json();
      if (!response.ok) throw new Error(z.object({ error: z.string() }).parse(result).error);
      router.push(z.object({ url: z.string() }).parse(result).url);
    } catch (error) { setFailure(message(error, 'Não foi possível iniciar a sessão.')); }
    finally { setBusy(false); }
  }
  function changeTaskLayout(layout: Layout) {
    if (layout === taskLayout) return;
    setTaskLayout(layout); setOffset(0);
    const url = new URL(window.location.href);
    url.searchParams.set('layout', layout);
    window.history.replaceState(null, '', url);
  }
  function create(kind: 'task' | 'meeting' | 'client') {
    setNotice(''); if (kind !== 'client') setNewKind(kind);
    setEditor({ mode: kind === 'client' ? 'client' : 'activity' });
  }

  const head = heads[view];
  const searchField = <SearchField label="Procurar aqui" value={query} onChange={filter(setQuery)} className="max-sm:w-full md:w-44" />;
  const opening = editor !== null && !optionsReady && !optionsFailure;
  const onDay = (activity: AgendaActivity) => activityDate(activity) === today;
  const problem = failure || listFailure || activityFailure || optionsFailure;
  const empty = view === 'tasks' && situation !== 'open' ? `Nenhuma tarefa ${situation === 'completed' ? 'concluída' : 'cancelada'}.` : head.empty;
  const rows = view === 'clients' ? clientRows.map(client => <ClientRow key={client.id} client={client} portal={portalStatuses.get(client.id)} />)
    : view === 'tasks' ? activities.map(activity => <TaskRow key={activity.id} activity={activity} today={today} names={names} busy={busy || toggling.has(activity.id)} onToggle={activity => void toggle(activity)} />)
    : activities.filter(activity => day !== today || !onDay(activity)).map(activity => <AgendaRow key={activity.id} activity={activity} today={today} names={names} onOpen={activity => setEditor({ mode: 'activity', activity })} />);

  const taskRow = (activity: AgendaActivity) => <TaskRow key={activity.id} activity={activity} today={today} names={names} busy={busy || toggling.has(activity.id)} onToggle={activity => void toggle(activity)} />;
  const groupedTasks = view === 'tasks' && situation === 'open';
  const list = <section aria-label={head.title} aria-busy={loading || refreshing} className="flex min-w-0 flex-1 flex-col gap-3">
    {view === 'calendar' && !personal && <h2 className="font-heading text-[20px] tracking-[-0.015em]">{day === today ? 'Próximos dias' : 'Neste período'}</h2>}
    {view !== 'clients' && optionsReady && !personal && <AgendaSuggestions cases={cases} clients={clients} members={members} day={day} timeZone={timeZone} initialProposalId={initialProposalId} refreshed={refresh} describing={false} onDescribingChange={() => undefined} />}
    {problem && <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-[13.5px] text-destructive">{problem}</p><Button variant="outline" onClick={refresh}>Tentar novamente</Button></div>}
    {board && moves.failure && <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-[13.5px] text-destructive">{moves.failure}</p><Button variant="outline" onClick={moves.dismiss}>Fechar</Button></div>}
    {loading || !day ? <RowsLoading label={head.loading} /> : listFailure ? null
      : board ? <TaskBoard activities={moves.activities} names={names} today={today} busy={busy} saving={moves.saving} move={moves.move} delegate={activity => void delegate(activity)} />
      : total === 0 || !rows.length ? <EmptyRows>{empty}</EmptyRows>
      : groupedTasks ? <div className="flex flex-col gap-8">{taskGroups(activities, today).map(group => <section key={group.key} aria-label={group.title} className="flex flex-col gap-1">
        <StatusText tone={group.tone} className="font-heading text-[17px] font-normal tracking-[-0.01em]">{group.title}</StatusText>
        <div className="flex flex-col gap-0.5">{group.tasks.map(taskRow)}</div>
      </section>)}</div>
      : <div className="flex flex-col gap-0.5">{rows}</div>}
    {view === 'clients' && portalFailure && <div className="flex flex-wrap items-center gap-2 text-[13.5px] text-muted-foreground">
      Não foi possível carregar o portal dos clientes.
      <Button variant="outline" size="sm" onClick={() => void portalQuery.refetch()}>Tentar novamente</Button>
    </div>}
    {!loading && !listFailure && !board && total > PAGE && <div className="flex items-center justify-between gap-3 pt-2">
      <span className="text-[13px] text-muted-foreground tabular-nums">{offset + 1}–{Math.min(offset + PAGE, total)} de {total}</span>
      <div className="flex gap-1"><Button variant="ghost" disabled={offset === 0} onClick={() => setOffset(offset - PAGE)}>Anterior</Button><Button variant="ghost" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Próxima</Button></div>
    </div>}
  </section>;

  return <CanvasPage width={view === 'calendar' || board ? 'full' : 'default'} className="gap-5 md:gap-5">
    <header className="flex items-center gap-3">
      <h1 className={cn(viewTitle, 'min-w-0 flex-1')}>{view === 'clients' ? 'Escritório' : 'Agenda'}</h1>
      {!personal && <NewMenu busy={opening}>
        {view === 'clients' ? <>
          <DropdownMenuItem onSelect={() => create('client')}><UserPlusIcon aria-hidden="true" />Novo cliente</DropdownMenuItem>
          <DropdownMenuItem asChild><Link href={officeHref('associates', { invite: '1' })}><UsersIcon aria-hidden="true" />Convidar associado</Link></DropdownMenuItem>
        </> : <>
          <DropdownMenuItem onSelect={() => create('meeting')}><CalendarBlankIcon aria-hidden="true" />Nova reunião</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => create('task')}><CheckSquareIcon aria-hidden="true" />Nova tarefa</DropdownMenuItem>
        </>}
      </NewMenu>}
    </header>
    {view === 'clients' ? <OfficeNavigation module="office" view="clients">{searchField}</OfficeNavigation>
      : <OfficeNavigation module="calendar" view={view}>
        {view === 'calendar' && <ChoiceGroup label="Origem da agenda" value={calendarMode} options={sources} onChange={changeCalendarMode} />}
        {!personal && searchField}
        {view === 'tasks' && <ChoiceGroup label="Visualização das tarefas" value={taskLayout} options={layouts} onChange={changeTaskLayout} />}
      </OfficeNavigation>}
    {view === 'clients' && portfolio && portfolio.active + portfolio.prospect + portfolio.archived > 0 && <div className="flex flex-col gap-2.5">
      <SegmentedBar label={`${count(portfolio.active, 'cliente ativo', 'clientes ativos')}, ${count(portfolio.prospect, 'potencial', 'potenciais')} e ${count(portfolio.archived, 'arquivado', 'arquivados')}`}
        parts={[{ value: portfolio.active, tone: 'success' }, { value: portfolio.prospect, tone: 'warning' }, { value: portfolio.archived, tone: 'muted' }]} />
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-[13.5px]">
        <StatusText tone="success">{count(portfolio.active, 'ativo', 'ativos')}</StatusText>
        <StatusText tone="warning">{count(portfolio.prospect, 'potencial', 'potenciais')}</StatusText>
        <StatusText>{count(portfolio.archived, 'arquivado', 'arquivados')}</StatusText>
      </p>
    </div>}
    {notice && <p role="status" className="text-[13px] text-muted-foreground">{notice}</p>}
    {!personal && <div className="-ml-2.5 flex flex-wrap items-center gap-1">
      {view === 'tasks' && !board && <FilterMenu quiet showChoice label="Situação" value={situation} options={situations} onChange={filter(value => setSituation(value as Situation))} />}
      {view === 'clients' && <FilterMenu quiet label="Relacionamento" value={stage} options={stageOptions} onChange={filter(setStage)} />}
      {view === 'clients' && <FilterMenu quiet label="Área" value={legalArea} options={areaOptions} onChange={filter(setLegalArea)} />}
      <FilterMenu quiet label="Caso" value={caseId} options={[{ value: '', label: 'Todos os casos' }, ...(caseId && !cases.some(item => item.id === caseId) ? [{ value: caseId, label: 'Caso selecionado' }] : []), ...cases.map(item => ({ value: item.id, label: item.name }))]} onChange={filter(setCaseId)} />
      {view !== 'clients' && <ClientPicker variant="quiet" label="Cliente" emptyLabel="Todos os clientes" value={clientId} choices={clients} onChange={(id, client) => { filter(setClientId)(id); if (client) setExtraClients(current => current.some(item => item.id === client.id) ? current : [...current, client]); }} />}
      <div className="ml-auto flex items-center gap-2">
        {view === 'calendar' && calendarMode === 'office' && day && (
          <ChoiceGroup label="Visualização do calendário" value={calendarLayout} options={[{ value: 'grade', label: 'Grade' }, { value: 'lista', label: 'Lista' }]} onChange={setCalendarLayout} />
        )}
        <Hint label="Atualizar"><Button variant="ghost" size="icon-sm" aria-label="Atualizar" className="text-muted-foreground" onClick={refresh} disabled={listQuery.isFetching || markersLoading}><ArrowsClockwiseIcon aria-hidden="true" className="size-3.5" /></Button></Hint>
      </div>
    </div>}
    {view === 'calendar'
      ? personal && day
        ? <div className="flex flex-col gap-8 md:flex-row md:items-start">
          <section aria-label="Agenda Google pessoal" className="min-w-0 flex-1"><CalendarPanel day={day} initialEventId={initialPersonalEventId} /></section>
          <div className="md:w-[264px] md:shrink-0"><MonthCard day={day} markers={{}} marks={dayMarks} showMarkers={false} onChange={value => { setDay(value); setOffset(0); }} /></div>
        </div>
        : calendarLayout === 'grade'
          ? day
            ? <AgendaTimeGrid startIso={day} span={calendarSpan} todayIso={today || localDate(new Date())} activities={activities} loading={loading}
              onSpanChange={setCalendarSpan}
              onShift={delta => { setDay(shiftIsoDate(day, delta)); setOffset(0); }}
              onToday={() => { setDay(localDate(new Date())); setOffset(0); }}
              onOpen={activity => setEditor({ mode: 'activity', activity })}
              onToggle={activity => void toggle(activity)}
              onCreate={() => create('meeting')} />
            : <RowsLoading label={head.loading} />
          : <div className="flex flex-col gap-8 md:flex-row md:items-start">
            <div className="flex min-w-0 flex-1 flex-col gap-8"><DayOverview />{list}</div>
            {day && <div className="md:w-[264px] md:shrink-0"><MonthCard day={day} markers={markers} marks={dayMarks} showMarkers onChange={value => { setDay(value); setOffset(0); }}
              status={markersLoading ? <p role="status" className="mt-2 text-xs text-muted-foreground">Carregando marcadores…</p> : markerFailure && <div className="mt-2 flex items-center justify-between gap-2"><p role="alert" className="text-xs text-destructive">{markerFailure}</p><Button variant="ghost" size="sm" onClick={refresh}>Tentar novamente</Button></div>} /></div>}
          </div>
      : list}
    {editor && optionsReady && day && <AgendaEditor {...editor} initialKind={newKind} cases={cases} clients={clients} members={members} day={day} caseId={caseId} clientId={clientId} timeZone={timeZone}
      close={() => setEditor(null)} saved={() => { setNotice(savedNotice(editor, newKind)); setEditor(null); }} />}
  </CanvasPage>;
}
