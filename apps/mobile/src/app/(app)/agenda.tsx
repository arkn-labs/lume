import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, SectionList, Text, TextInput, View } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { activityDate, addDays, localDate, longDate, type AgendaActivity, type AgendaProposal } from '@k5/contracts/agenda';
import { AgendaRow, TaskRow } from '@/components/agenda/agenda-rows';
import { DescribeLink, SuggestionRows } from '@/components/agenda/agenda-suggestions';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { listActivities, listProposals, loadChoices, updateActivity, type ActivityQuery, type AgendaChoices } from '@/lib/agenda';
import { useColors } from '@/lib/theme';

type ScreenView = 'agenda' | 'tasks';
type Span = 'week' | 'month';
type Situation = 'open' | 'completed' | 'cancelled';

const PAGE = 50;
const WEEK = 7;
const SEARCH_DELAY_MS = 300;
const NO_CHOICES: AgendaChoices = { members: [], clients: [], cases: [] };
const situations: { value: Situation; label: string }[] = [{ value: 'open', label: 'Abertas' }, { value: 'completed', label: 'Concluídas' }, { value: 'cancelled', label: 'Canceladas' }];
const emptyTasks: Record<Situation, string> = { open: 'Nenhuma tarefa aberta.', completed: 'Nenhuma tarefa concluída.', cancelled: 'Nenhuma tarefa cancelada.' };

const failureOf = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);
const monthStart = (day: string) => `${day.slice(0, 7)}-01`;
const monthEnd = (start: string) => { const [year, month] = start.split('-').map(Number); return localDate(new Date(year, month, 0)); };
const shiftMonth = (start: string, months: number) => { const [year, month] = start.split('-').map(Number); return localDate(new Date(year, month - 1 + months, 1)); };
const monthLabel = (start: string) => { const label = new Date(`${start}T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return label.charAt(0).toUpperCase() + label.slice(1); };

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

function Choices<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  const colors = useColors();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: 'row', gap: 6 }}>
      {options.map(option => {
        const selected = option.value === value;
        return (
          <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => onChange(option.value)}
            style={({ pressed }) => ({ minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 18, borderWidth: 1,
              borderColor: selected ? colors.foreground : colors.border, backgroundColor: selected ? colors.foreground : pressed ? colors.accent : 'transparent' })}>
            <Text style={{ color: selected ? colors.background : colors.foreground, fontSize: 14, fontWeight: '500' }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Calendário, as the web on a phone: Agenda lists the week from today, or a month, day by day; Tarefas lists the
 * tasks by situation, with a search and the checkbox that concludes or reopens a task. Above both, the suggestions the
 * Lume prepared wait for their review, and "Descrever ao Lume" asks for a new one.
 */
export default function AgendaScreen() {
  const colors = useColors();
  const [view, setView] = useState<ScreenView>('agenda');
  const [span, setSpan] = useState<Span>('week');
  const [month, setMonth] = useState(() => monthStart(localDate(new Date())));
  const [situation, setSituation] = useState<Situation>('open');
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
  const [toggling, setToggling] = useState<ReadonlySet<string>>(new Set());
  const loadedMore = useRef(false);
  const today = localDate(new Date());

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const first = span === 'week' ? today : month;
  const last = span === 'week' ? addDays(today, WEEK - 1) : monthEnd(month);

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
    try {
      if (view === 'agenda') {
        const rows = await readRange(rangeQuery(first, last));
        if (current()) setRange(rows);
      } else {
        const scope = situation === 'open' ? { openOnly: true } : { status: situation };
        const page = await listActivities({ kind: 'task', ...scope, ...(search ? { query: search } : {}), limit: PAGE, offset: 0 });
        if (current()) setTasks({ items: page.activities, total: page.total });
      }
    } catch (cause) {
      if (current()) setError(failureOf(cause, 'Não foi possível carregar.'));
    }
  }, [view, first, last, situation, search]);

  // Read again each time the screen comes back, so a task just created or edited is already in the list.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function more() {
    if (!tasks || tasks.items.length >= tasks.total || loadedMore.current) return;
    loadedMore.current = true;
    const mine = request.current;
    try {
      const scope = situation === 'open' ? { openOnly: true } : { status: situation };
      const page = await listActivities({ kind: 'task', ...scope, ...(search ? { query: search } : {}), limit: PAGE, offset: tasks.items.length });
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

  const sections = useMemo(() => (range ? byDay(range, first) : []), [range, first]);
  const create = () => router.push({ pathname: '/agenda-form', params: { tipo: view === 'agenda' ? 'meeting' : 'task' } });
  const loading = view === 'agenda' ? !range : !tasks;
  const refreshControl = <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />;
  const separator = () => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 52 }} />;

  const header = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Choices label="Visão do calendário" value={view} options={[{ value: 'agenda', label: 'Agenda' }, { value: 'tasks', label: 'Tarefas' }]}
          onChange={next => { setView(next); setError(''); setNotice(''); }} />
        <Pressable accessibilityRole="button" onPress={create} hitSlop={8} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: colors.brandInk, fontSize: 15, fontWeight: '500' }}>{view === 'agenda' ? 'Nova reunião' : 'Nova tarefa'}</Text>
        </Pressable>
      </View>
      {view === 'agenda' ? (
        <View style={{ gap: 10 }}>
          <Choices label="Período" value={span} options={[{ value: 'week', label: 'Semana' }, { value: 'month', label: 'Mês' }]} onChange={next => { setSpan(next); setRange(null); }} />
          {span === 'month' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Mês anterior" onPress={() => { setMonth(current => shiftMonth(current, -1)); setRange(null); }} hitSlop={8}
                style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.foreground, fontSize: 20 }}>‹</Text>
              </Pressable>
              <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{monthLabel(month)}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Próximo mês" onPress={() => { setMonth(current => shiftMonth(current, 1)); setRange(null); }} hitSlop={8}
                style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.foreground, fontSize: 20 }}>›</Text>
              </Pressable>
            </View>
          ) : <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Hoje e os próximos seis dias</Text>}
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <TextInput accessibilityLabel="Buscar tarefas" placeholder="Buscar tarefas" placeholderTextColor={colors.subtleForeground} value={query} onChangeText={setQuery}
            returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false}
            style={{ minHeight: 44, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.lg, paddingHorizontal: 14, fontSize: 16, color: colors.foreground, backgroundColor: colors.card }} />
          <Choices label="Situação" value={situation} options={situations} onChange={next => { setSituation(next); setTasks(null); setNotice(''); }} />
        </View>
      )}
      <SuggestionRows proposals={proposals} />
      {proposalFailure ? <Text accessibilityRole="alert" style={{ color: colors.destructive, fontSize: 13 }}>{proposalFailure}</Text> : null}
      <DescribeLink />
      {notice ? <Text accessibilityRole="alert" style={{ color: colors.mutedForeground, fontSize: 13 }}>{notice}</Text> : null}
      {error && !loading ? <Text accessibilityRole="alert" style={{ color: colors.destructive, fontSize: 14 }}>{error}</Text> : null}
    </View>
  );

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {header}
        {error ? (
          <View style={{ padding: 16, gap: 16 }}>
            <Text accessibilityRole="alert" style={{ color: colors.foreground, fontSize: 16 }}>{error}</Text>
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
        ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>{span === 'week' ? 'Nada marcado nestes sete dias.' : 'Nada marcado neste mês.'}</Text>}
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>{longDate(section.day)}</Text>
        )}
        ItemSeparatorComponent={separator}
        renderItem={({ item }) => <AgendaRow activity={item} today={today} names={names} />}
      />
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
