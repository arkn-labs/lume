import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { legalAreaLabels, legalAreas, stageLabels, type ClientStage, type CrmClient, type LegalArea } from '@k5/contracts/crm-client';
import { officeSections, type OfficeView } from '@k5/contracts/office-routes';
import type { VaultCase } from '@k5/contracts/vault-case';
import { Choices, FilterChip, type Option } from '@/components/choice-field';
import { ClientRow } from '@/components/clients/client-row';
import { ActivityView } from '@/components/office/activity-view';
import { AssociatesView } from '@/components/office/associates-view';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { listCases } from '@/lib/cases';
import { listClients, type ClientQuery } from '@/lib/clients';
import { useColors } from '@/lib/theme';
import { NamedInput } from '@/components/named-input';
import { AlertText } from '@/components/alert-text';

const PAGE = 50;
const SEARCH_DELAY_MS = 300;
const stageOptions: Option[] = [{ value: '', label: 'Todos' }, ...(Object.keys(stageLabels) as ClientStage[]).map(value => ({ value, label: stageLabels[value] }))];
const areaOptions: Option[] = [{ value: '', label: 'Todas' }, ...legalAreas.map(area => ({ value: area, label: legalAreaLabels[area] }))];

const failureOf = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);
const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

/** "12 clientes, 3 em prospecção", the web's line over the title; it counts the whole office, whatever the filters show. */
async function officeSummary() {
  const [all, prospects] = await Promise.all([listClients({ limit: 1 }), listClients({ stage: 'prospect', limit: 1 })]);
  if (!all.total) return 'Nenhum cliente cadastrado';
  return `${count(all.total, 'cliente', 'clientes')}${prospects.total ? `, ${prospects.total} em prospecção` : ''}`;
}

/**
 * Escritório, as the web on a phone: the views Clientes, Associados and Atividade under one row of tabs.
 */
export default function OfficeScreen() {
  // The file reader's "Ver toda a atividade" arrives with the view to open.
  const { visao } = useLocalSearchParams<{ visao?: string }>();
  const [view, setView] = useState<OfficeView>('clients');
  useEffect(() => {
    const asked = officeSections.find(section => section.slug === visao);
    if (asked) setView(asked.slug);
  }, [visao]);
  const tabs = <Choices label="Visões do escritório" value={view} options={officeSections.map(({ slug, label }) => ({ value: slug, label }))} onChange={setView} />;
  if (view === 'associates') return <AssociatesView tabs={tabs} />;
  if (view === 'activity') return <ActivityView tabs={tabs} />;
  return <ClientsView tabs={tabs} />;
}

/** Clientes, with the search, the relationship, the area and the case to filter, fifty at a time. A row opens the client; "Novo cliente" opens the form. */
function ClientsView({ tabs }: { tabs: ReactNode }) {
  const colors = useColors();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState('');
  const [legalArea, setLegalArea] = useState('');
  const [caseId, setCaseId] = useState('');
  const [cases, setCases] = useState<VaultCase[]>([]);
  const [summary, setSummary] = useState('');
  const [clients, setClients] = useState<{ items: CrmClient[]; total: number } | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const loadingMore = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const filters = useMemo<ClientQuery>(() => ({
    ...(search ? { query: search } : {}), ...(stage ? { stage: stage as ClientStage } : {}),
    ...(legalArea ? { legalArea: legalArea as LegalArea } : {}), ...(caseId ? { caseId } : {}),
  }), [search, stage, legalArea, caseId]);

  // Each read takes a number; an answer that arrives after a newer read began belongs to an old filter and is dropped.
  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = ++request.current;
    const current = () => mine === request.current;
    setError('');
    // The count and the case names only dress the list: their failure leaves the rows in place.
    officeSummary().then(text => { if (current()) setSummary(text); }).catch(() => undefined);
    listCases().then(found => { if (current()) setCases(found); }).catch(() => undefined);
    try {
      const page = await listClients({ ...filters, limit: PAGE, offset: 0 });
      if (current()) setClients({ items: page.clients, total: page.total });
    } catch (cause) {
      if (current()) setError(failureOf(cause, 'Não foi possível carregar os clientes.'));
    }
  }, [filters]);

  // Read again each time the screen comes back, so a client just created or edited is already in the list.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function more() {
    if (!clients || clients.items.length >= clients.total || loadingMore.current) return;
    loadingMore.current = true;
    const mine = request.current;
    try {
      const page = await listClients({ ...filters, limit: PAGE, offset: clients.items.length });
      if (mine !== request.current) return;
      setClients(current => current && { items: [...current.items, ...page.clients.filter(item => !current.items.some(old => old.id === item.id))], total: page.total });
    } catch (cause) {
      if (mine === request.current) setError(failureOf(cause, 'Não foi possível carregar mais clientes.'));
    } finally {
      loadingMore.current = false;
    }
  }

  // A new filter starts the list over, with the spinner, instead of showing the old rows under it.
  const filter = (set: (value: string) => void) => (value: string) => { set(value); setClients(null); };
  const caseOptions: Option[] = [{ value: '', label: 'Todos os casos' }, ...cases.map(item => ({ value: item.id, label: item.name }))];
  const filtered = Boolean(search || stage || legalArea || caseId);

  const header = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{summary || ' '}</Text>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>Clientes</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => router.push('/cliente-form')} hitSlop={8}
          style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: colors.brandInk, fontSize: 15, fontWeight: '500' }}>Novo cliente</Text>
        </Pressable>
      </View>
      {tabs}
      <NamedInput name="Buscar clientes" placeholder="Buscar clientes" placeholderTextColor={colors.subtleForeground} value={query} onChangeText={setQuery}
        returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false}
        style={{ minHeight: 44, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.lg, paddingHorizontal: 14, fontSize: 16, color: colors.foreground, backgroundColor: colors.card }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <FilterChip label="Relacionamento" value={stage} options={stageOptions} onChange={filter(setStage)} />
        <FilterChip label="Área" value={legalArea} options={areaOptions} onChange={filter(setLegalArea)} />
        <FilterChip label="Caso" value={caseId} options={caseOptions} onChange={filter(setCaseId)} />
      </ScrollView>
      {error && clients ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
    </View>
  );

  if (!clients) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {header}
        {error ? (
          <View style={{ padding: 16, gap: 16 }}>
            <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
            <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
          </View>
        ) : <ActivityIndicator accessibilityLabel="Carregando clientes…" color={colors.brand} style={{ flex: 1 }} />}
      </View>
    );
  }

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: colors.background }}
      data={clients.items}
      keyExtractor={item => item.id}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      onEndReached={() => void more()}
      ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>{filtered ? 'Nenhum cliente encontrado.' : 'Nenhum cliente cadastrado.'}</Text>}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 52 }} />}
      renderItem={({ item }) => <ClientRow client={item} />}
    />
  );
}
