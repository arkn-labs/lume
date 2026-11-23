import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, RefreshControl, ScrollView, SectionList, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { activityDate, addDays, calendarDays, localDate, longDate, timeZoneLabel, type AgendaActivity, type AgendaProposal } from '@k5/contracts/agenda';
import { AgendaRow, TaskRow } from '@/components/agenda/agenda-rows';
import { DayOverview } from '@/components/agenda/day-overview';
import { DescribeLink, SuggestionRows } from '@/components/agenda/agenda-suggestions';
import { MonthCard } from '@/components/agenda/month-card';
import { PersonalCalendar } from '@/components/agenda/personal-calendar';
import { TaskBoard, taskColumns, type TaskStatus } from '@/components/agenda/task-board';
import { Choices, FilterChip } from '@/components/choice-field';
import { OutlineAction } from '@/components/outline-action';
import { PrimaryButton } from '@/components/primary-button';
import { usePhoneBarHeight } from '@/components/shell/phone-bar';
import { ApiRequestError } from '@/lib/api';
import { getActivity, listActivities, listProposals, loadChoices, updateActivity, type ActivityQuery, type AgendaChoices } from '@/lib/agenda';
import { useColors } from '@/lib/theme';
import { NamedInput } from '@/components/named-input';
import { AlertText } from '@/components/alert-text';

type ScreenView = 'agenda' | 'tasks';
type Source = 'office' | 'personal';
type Situation = 'open' | 'completed' | 'cancelled';

const PAGE = 50;
/** The board shows every task at once and reads them a hundred at a time, as the web. */
const BOARD_PAGE = 100;
const WEEK = 7;
const SEARCH_DELAY_MS = 300;
const NO_CHOICES: AgendaChoices = { members: [], clients: [], cases: [] };
const situations: { value: Situation; label: string }[] = [{ value: 'open', label: 'Abertas' }, { value: 'completed', label: 'Concluídas' }, { value: 'cancelled', label: 'Canceladas' }];
type TaskLayout = 'list' | 'board';
/** The web's "Origem da agenda": the office's agenda, or the person's own Google events. */
const sources: { value: Source; label: string }[] = [{ value: 'office', label: 'Escritório' }, { value: 'personal', label: 'Google pessoal' }];
const layouts: { value: TaskLayout; label: string }[] = [{ value: 'list', label: 'Lista' }, { value: 'board', label: 'Quadro' }];
const emptyTasks: Record<Situation, string> = { open: 'Nenhuma tarefa aberta.', completed: 'Nenhuma tarefa concluída.', cancelled: 'Nenhuma tarefa cancelada.' };

const failureOf = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);
const monthEnd = (day: string) => { const [year, month] = day.split('-').map(Number); return localDate(new Date(year, month, 0)); };
const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

/** The dates of a range, inclusive, as the server's dueFrom/dueTo, and its instants, local midnight to midnight, as from/to. */
function rangeQuery(first: string, last: string): ActivityQuery {
  return { dueFrom: first, dueTo: last, from: new Date(`${first}T00:00:00`).toISOString(), to: new Date(`${addDays(last, 1)}T00:00:00`).toISOString() };
}

/** Every activity of the range: the Agenda shows the whole week or month at once, so it reads the remaining pages too. */
async function readRange(query: ActivityQuery) {
  const all: AgendaActivity[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await listActivities({ ...query, limit: 100, offset });
    all.push(...page.activities);
    if (all.length >= page.total || !page.activities.length) return all;
  }
}

/** Grouped by day; a meeting that began before the range sits on its first day. Deadlines lead each day, then meetings by time. */
function byDay(activities: AgendaActivity[], first: string) {
  const days = new Map<string, AgendaActivity[]>();
  for (const activity of activities) {
    const date = activityDate(activity);
    if (!date) continue;
    const day = date < first ? first : date;
    days.set(day, [...(days.get(day) ?? []), activity]);
  }
  const order = (activity: AgendaActivity) => (activity.kind === 'meeting' ? activity.startsAt! : '');
  return [...days.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([day, items]) => ({ day, data: [...items].sort((a, b) => order(a).localeCompare(order(b))) }));
}

/**
 * Calendário, as the web on a phone: Agenda lists the week from today, or a month, day by day; Tarefas lists the
 * tasks by situation, with a search and the checkbox that concludes or reopens a task. Above both, the suggestions the
 * Lume prepared wait for their review, and "Descrever ao Lume" asks for a new one.
 */
export default function AgendaScreen() {
  const colors = useColors();
  const barHeight = usePhoneBarHeight();
  // On Android the keyboard covered the search, which sits low on the screen under the day's panel: the list now ends
  // above the keyboard, and the focused field comes into view. The offset is the top bar's height, as in the conversation.
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={barHeight} style={{ flex: 1, backgroundColor: colors.background }}>
      <Calendar />
    </KeyboardAvoidingView>
  );
}

function Calendar() {
  const colors = useColors();
  const [view, setView] = useState<ScreenView>('agenda');
  const [source, setSource] = useState<Source>('office');
  const personal = view === 'agenda' && source === 'personal';
  // The chosen day of the month card: the Agenda lists it and the six days after, as the web's.
  const [day, setDay] = useState(() => localDate(new Date()));
  const [caseId, setCaseId] = useState('');
  const [clientId, setClientId] = useState('');
  const [markers, setMarkers] = useState<Record<string, number>>({});
  const [markerFailure, setMarkerFailure] = useState('');
  const [taskSummary, setTaskSummary] = useState('');
  // A client's "Ver na agenda" sends its id and name; the name labels the chip when the client is beyond the first hundred.
  const { cliente, nome } = useLocalSearchParams<{ cliente?: string; nome?: string }>();
  const [clientName, setClientName] = useState('');
  useEffect(() => {
    if (!cliente) return;
    // A fresh Agenda of the client, as the web's link opens: today's week, no search and no case left from before.
    setView('agenda'); setSource('office'); setQuery(''); setSearch(''); setCaseId(''); setDay(localDate(new Date()));
    setClientId(cliente); setClientName(nome ?? '');
    // Taken once: coming back to Calendário later keeps whatever filter the person chose since.
    router.setParams({ cliente: undefined, nome: undefined });
  }, [cliente, nome]);
  const [situation, setSituation] = useState<Situation>('open');
  const [layout, setLayout] = useState<TaskLayout>('list');
  const [moving, setMoving] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [names, setNames] = useState<AgendaChoices>(NO_CHOICES);
  const [range, setRange] = useState<AgendaActivity[] | null>(null);
  const [tasks, setTasks] = useState<{ items: AgendaActivity[]; total: number } | null>(null);
  const [proposals, setProposals] = useState<AgendaProposal[]>([]);
  const [proposalFailure, setProposalFailure] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  // Each pull reads the day's overview again too; the overview reads itself when the screen comes back.
  const [revision, setRevision] = useState(0);
  const [toggling, setToggling] = useState<ReadonlySet<string>>(new Set());
  const loadedMore = useRef(false);
  const today = localDate(new Date());

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const first = day;
  const last = addDays(day, WEEK - 1);
  const month = day.slice(0, 7);
  // The search, the case and the client narrow the Agenda and its month's dots alike, as on the web.
  const links = useMemo(() => ({ ...(search ? { query: search } : {}), ...(caseId ? { caseId } : {}), ...(clientId ? { clientId } : {}) }), [search, caseId, clientId]);

  // Each read takes a number; an answer that arrives after a newer read began belongs to an old filter and is dropped.
  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = ++request.current;
    const current = () => mine === request.current;
    setError('');
    // The names only label the rows: without them the rows still show, so their failure stays quiet.
    loadChoices().then(setNames).catch(() => undefined);
    // The Lume's suggestions sit above both views; their failure leaves the activities in place.
    listProposals().then(found => { if (current()) { setProposals(found); setProposalFailure(''); } })
      .catch(() => { if (current()) setProposalFailure('Não foi possível consultar as sugestões do Lume.'); });
    if (personal) return;
    try {
      if (view === 'agenda') {
        const rows = await readRange({ ...rangeQuery(first, last), ...links });
        if (current()) setRange(rows);
      } else {
        // The eyebrow counts the office's open and late tasks, whatever the filters show.
        Promise.all([listActivities({ kind: 'task', openOnly: true, limit: 1 }), listActivities({ kind: 'task', openOnly: true, dueTo: addDays(today, -1), limit: 1 })])
          .then(([open, late]) => { if (current()) setTaskSummary(open.total ? `${count(open.total, 'aberta', 'abertas')}${late.total ? `, ${count(late.total, 'atrasada', 'atrasadas')}` : ''}` : 'Nenhuma tarefa aberta'); })
          .catch(() => { if (current()) setTaskSummary(''); });
        // The board has a column for each situation, so it reads them all, every page.
        const board = layout === 'board';
        const scope = board ? {} : situation === 'open' ? { openOnly: true } : { status: situation };
        const page = await listActivities({ kind: 'task', ...scope, ...links, limit: board ? BOARD_PAGE : PAGE, offset: 0 });
        let items = page.activities;
        for (let next = items.length; board && next < page.total; next += BOARD_PAGE) {
          if (!current()) return;
          const rest = await listActivities({ kind: 'task', ...links, limit: BOARD_PAGE, offset: next });
          if (!rest.activities.length) break;
          // A task created or removed between pages shifts the offsets; one seen already is not drawn twice.
          const seen = new Set(items.map(item => item.id));
          items = [...items, ...rest.activities.filter(item => !seen.has(item.id))];
        }
        if (current()) setTasks({ items, total: page.total });
      }
    } catch (cause) {
      if (current()) setError(failureOf(cause, 'Não foi possível carregar.'));
    }
  }, [view, personal, first, last, situation, layout, search, links, today]);

  // Read again each time the screen comes back, so a task just created or edited is already in the list.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  // The month card's dots: every activity of the chosen day's month under the same filters.
  const markerRequest = useRef(0);
  const loadMarkers = useCallback(async () => {
    const mine = ++markerRequest.current;
    setMarkerFailure('');
    try {
      const rows = await readRange({ ...rangeQuery(`${month}-01`, monthEnd(month)), ...links });
      if (mine === markerRequest.current) setMarkers(calendarDays(month, rows));
    } catch {
      if (mine === markerRequest.current) setMarkerFailure('Não foi possível carregar os marcadores do mês.');
    }
  }, [month, links]);
  useFocusEffect(useCallback(() => { if (view === 'agenda' && !personal) void loadMarkers(); }, [view, personal, loadMarkers]));

  async function refresh() {
    setRefreshing(true);
    setRevision(value => value + 1);
    if (view === 'agenda') void loadMarkers();
    await load();
    setRefreshing(false);
  }

  async function more() {
    if (!tasks || layout === 'board' || tasks.items.length >= tasks.total || loadedMore.current) return;
    loadedMore.current = true;
    const mine = request.current;
    try {
      const scope = situation === 'open' ? { openOnly: true } : { status: situation };
      const page = await listActivities({ kind: 'task', ...scope, ...links, limit: PAGE, offset: tasks.items.length });
      if (mine !== request.current) return;
      setTasks(current => current && { items: [...current.items, ...page.activities.filter(item => !current.items.some(old => old.id === item.id))], total: page.total });
    } catch (cause) {
      if (mine === request.current) setError(failureOf(cause, 'Não foi possível carregar mais tarefas.'));
    } finally {
      loadedMore.current = false;
    }
  }

  // The row changes at once and waits for the server; a failure puts it back and says why.
  async function toggle(activity: AgendaActivity) {
    const status = activity.status === 'completed' ? 'pending' : 'completed';
    const swap = (next: AgendaActivity) => setTasks(current => current && { ...current, items: current.items.map(item => (item.id === next.id ? next : item)) });
    setError('');
    setNotice('');
    setToggling(current => new Set(current).add(activity.id));
    swap({ ...activity, status });
    try {
      swap(await updateActivity(activity, { status }));
      setNotice(status === 'completed' ? 'Tarefa concluída.' : 'Tarefa reaberta.');
    } catch (cause) {
      swap(activity);
      setError(failureOf(cause, 'Não foi possível atualizar.'));
    } finally {
      setToggling(current => { const next = new Set(current); next.delete(activity.id); return next; });
    }
  }

  // A card moves at once and waits for the server; a failure says so and reads the task again, as the web's board.
  async function moveTask(activity: AgendaActivity, status: TaskStatus) {
    const swap = (next: AgendaActivity) => setTasks(current => current && { ...current, items: current.items.map(item => (item.id === next.id ? next : item)) });
    const mark = (on: boolean) => setMoving(current => { const next = new Set(current); if (on) next.add(activity.id); else next.delete(activity.id); return next; });
    setError(''); setNotice('');
    mark(true);
    swap({ ...activity, status });
    try {
      swap(await updateActivity(activity, { status }));
    } catch (cause) {
      const column = taskColumns.find(item => item.status === status)?.title;
      setError(`Não foi possível mover “${activity.title}” para ${column}. ${failureOf(cause, '')}`.trim());
      swap(await getActivity(activity.id).catch(() => activity));
    } finally {
      mark(false);
    }
  }

  const sections = useMemo(() => (range ? byDay(range, first) : []), [range, first]);
  const create = () => router.push({ pathname: '/agenda-form', params: { tipo: view === 'agenda' ? 'meeting' : 'task' } });
  const loading = view === 'agenda' ? !range : !tasks;
  const refreshControl = <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />;
  const separator = () => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 52 }} />;
  const caseNames = useMemo(() => Object.fromEntries(names.cases.map(item => [item.id, item.name])), [names]);
  const openTasks = () => { setView('tasks'); setError(''); setNotice(''); };

  const switchView = (next: ScreenView) => { setView(next); setQuery(''); setSearch(''); setError(''); setNotice(''); };
  // The rows on screen stay while the new ones load, as the web keeps the previous page: the list does not jump to the top.
  const filterBy = (set: (value: string) => void) => (value: string) => set(value);
  const caseOptions = [{ value: '', label: 'Todos os casos' }, ...names.cases.map(item => ({ value: item.id, label: item.name }))];
  const clientOptions = [{ value: '', label: 'Todos os clientes' },
    ...(clientId && !names.clients.some(item => item.id === clientId) ? [{ value: clientId, label: clientName || 'Cliente escolhido' }] : []),
    ...names.clients.map(item => ({ value: item.id, label: item.name }))];
  const eyebrow = view === 'agenda' ? [longDate(today), timeZoneLabel(Intl.DateTimeFormat().resolvedOptions().timeZone)].filter(Boolean).join(' · ') : taskSummary;
  const searchLabel = view === 'agenda' ? 'Buscar na agenda' : 'Buscar tarefas';

  const header = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{eyebrow || ' '}</Text>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{view === 'agenda' ? 'Agenda' : 'Tarefas'}</Text>
      </View>
      {personal ? null : <OutlineAction label={view === 'agenda' ? 'Nova reunião' : 'Nova tarefa'} onPress={create} />}
      <Choices label="Visão do calendário" value={view} options={[{ value: 'agenda', label: 'Agenda' }, { value: 'tasks', label: 'Tarefas' }]} onChange={switchView} />
      {view === 'agenda' && !personal ? <DayOverview revision={revision} caseNames={caseNames} onTasks={openTasks} /> : null}
      {view === 'agenda' ? <Choices label="Origem da agenda" value={source} options={sources} onChange={setSource} /> : null}
      {personal ? null : <>
      <NamedInput name={searchLabel} placeholder={searchLabel} placeholderTextColor={colors.subtleForeground} value={query} onChangeText={setQuery}
        returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false}
        style={{ minHeight: 44, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.lg, paddingHorizontal: 14, fontSize: 16, color: colors.foreground, backgroundColor: colors.card }} />
      {/* The web's filters under the search: Tarefas adds Situação first; the case and the client narrow both views. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
        {view === 'tasks' && layout === 'list' ? <FilterChip label="Situação" value={situation} options={situations} unfiltered="open"
          onChange={next => { setSituation(next as Situation); setTasks(null); setNotice(''); }} /> : null}
        <FilterChip label="Caso" value={caseId} options={caseOptions} onChange={filterBy(setCaseId)} />
        <FilterChip label="Cliente" value={clientId} options={clientOptions} onChange={filterBy(setClientId)} />
      </ScrollView>
      {view === 'tasks' ? <Choices label="Visualização das tarefas" value={layout} options={layouts}
        onChange={next => { setLayout(next); setTasks(null); setError(''); setNotice(''); }} /> : null}
      <SuggestionRows proposals={proposals} />
      {proposalFailure ? <AlertText style={{ color: colors.destructive, fontSize: 13 }}>{proposalFailure}</AlertText> : null}
      <DescribeLink />
      {notice ? <AlertText style={{ color: colors.mutedForeground, fontSize: 13 }}>{notice}</AlertText> : null}
      {error && !loading ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      </>}
    </View>
  );
  const monthCard = (
    <View style={{ padding: 16 }}>
      <MonthCard day={day} markers={personal ? {} : markers} onChange={setDay} status={personal ? '' : markerFailure} />
    </View>
  );

  // Google pessoal lists the chosen day's own events above the month card, as the web's panel beside it.
  if (personal) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.background }} keyboardShouldPersistTaps="handled">
        {header}
        <View style={{ paddingHorizontal: 16 }}><PersonalCalendar day={day} /></View>
        {monthCard}
      </ScrollView>
    );
  }

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {header}
        {error ? (
          <View style={{ padding: 16, gap: 16 }}>
            <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
            <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
          </View>
        ) : <ActivityIndicator accessibilityLabel={view === 'agenda' ? 'Carregando agenda…' : 'Carregando tarefas…'} color={colors.brand} style={{ flex: 1 }} />}
      </View>
    );
  }

  if (view === 'agenda') {
    return (
      <SectionList
        style={{ flex: 1, backgroundColor: colors.background }}
        sections={sections}
        keyExtractor={item => item.id}
        ListHeaderComponent={header}
        refreshControl={refreshControl}
        stickySectionHeadersEnabled={false}
        ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>Nada marcado nestes sete dias.</Text>}
        ListFooterComponent={monthCard}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>{longDate(section.day)}</Text>
        )}
        ItemSeparatorComponent={separator}
        renderItem={({ item }) => <AgendaRow activity={item} today={today} names={names} />}
      />
    );
  }

  if (layout === 'board') {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.background }} refreshControl={refreshControl} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {header}
        <TaskBoard activities={tasks!.items} today={today} names={names} saving={moving} move={(activity, status) => void moveTask(activity, status)} />
      </ScrollView>
    );
  }

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: colors.background }}
      data={tasks!.items}
      keyExtractor={item => item.id}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={refreshControl}
      onEndReached={() => void more()}
      ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>{search ? 'Nenhuma tarefa com esse nome.' : emptyTasks[situation]}</Text>}
      ItemSeparatorComponent={separator}
      renderItem={({ item }) => <TaskRow activity={item} today={today} names={names} busy={toggling.has(item.id)} onToggle={activity => void toggle(activity)} />}
    />
  );
}
