import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { honorariosViewLabels, honorariosViews, money, type HonorarioInstallment, type HonorariosList, type HonorariosOptions, type HonorariosView } from '@k5/contracts/honorarios';
import { Row } from '@/components/agenda/agenda-rows';
import { Choices, FilterChip, type Option } from '@/components/choice-field';
import { DueFilter, type Due } from '@/components/honorarios/due-filter';
import { HonorariosActions } from '@/components/honorarios/honorarios-actions';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { honorariosOptions, listHonorarios, type HonorariosQuery } from '@/lib/honorarios';
import { useColors } from '@/lib/theme';
import { NamedInput } from '@/components/named-input';
import { AlertText } from '@/components/alert-text';
import { TAB_BAR_SCROLL } from '@/components/shell/glass-tabs';

/** The web's page size. */
const PAGE = 30;
const SEARCH_DELAY_MS = 300;
const empty: Record<HonorariosView, string> = {
  pending: 'Nenhuma parcela a receber para estes filtros.',
  received: 'Nenhuma parcela recebida para estes filtros.',
  cancelled: 'Nenhuma parcela cancelada para estes filtros.',
};
/** The web's section tabs: the installments' situations, then the proposals, which open their own screen. */
type Tab = HonorariosView | 'propostas';
const tabs: { value: Tab; label: string }[] = [...honorariosViews.map(value => ({ value, label: honorariosViewLabels[value] })), { value: 'propostas', label: 'Propostas' }];
const shortDate = (day: string) => day.split('-').reverse().slice(0, 2).join('/');
const failureOf = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);

const glyphs: Record<HonorariosView, ComponentProps<typeof Icon>['name']> = {
  pending: { ios: 'wallet.pass', android: 'account_balance_wallet' },
  received: { ios: 'checkmark', android: 'check' },
  cancelled: { ios: 'xmark', android: 'close' },
};

/** "All" first, then the names; a choice made elsewhere that the options lack still reads as a filter. */
function filterOptions(all: string, items: { id: string; name: string }[], chosen: string, unknown: string): Option[] {
  const known = items.map(item => ({ value: item.id, label: item.name }));
  const missing = chosen && !items.some(item => item.id === chosen) ? [{ value: chosen, label: unknown }] : [];
  return [{ value: '', label: all }, ...known, ...missing];
}

/** One installment as the web's row: the client, which installment of what, the amount and when. */
function InstallmentRow({ row, view }: { row: HonorarioInstallment; view: HonorariosView }) {
  const colors = useColors();
  const which = row.installmentCount === 1 ? 'Parcela única' : `Parcela ${row.number} de ${row.installmentCount}`;
  const partial = view === 'pending' && row.receivedCents > 0 ? `recebido ${money(row.receivedCents)}` : '';
  const status = view === 'received' ? `recebida · venc. ${shortDate(row.dueOn)}`
    : view === 'cancelled' ? `cancelada · venc. ${shortDate(row.dueOn)}`
    : `${row.overdue ? 'venceu' : 'vence'} ${shortDate(row.dueOn)}`;
  const amount = money(view === 'cancelled' ? row.amountCents : view === 'received' ? row.receivedCents : row.pendingCents);
  const detail = [which, row.title, row.caseName, partial].filter(Boolean).join(' · ');
  return (
    <Row lead={<View style={{ width: 52, alignItems: 'center' }}><Icon name={glyphs[view]} color={colors.mutedForeground} /></View>}
      title={row.clientName} detail={detail} meta={amount} status={status} urgent={view === 'pending' && row.overdue}
      label={`${row.clientName}, ${detail}, ${amount}, ${status}`}
      onPress={() => router.push({ pathname: '/honorario/[id]', params: { id: row.agreementId } })} />
  );
}

/**
 * Honorários, as the web on a phone: the installments by situation (A receber, Recebidos, Cancelados), the proposals' tab, the search,
 * the client, the case and the due dates to filter, and the sums. A row opens its agreement; "Novo honorário" opens the form.
 */
export default function HonorariosScreen() {
  const colors = useColors();
  const params = useLocalSearchParams<{ clientId?: string; caseId?: string }>();
  const [view, setView] = useState<HonorariosView>('pending');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [clientId, setClientId] = useState(params.clientId ?? '');
  const [caseId, setCaseId] = useState(params.caseId ?? '');
  const [due, setDue] = useState<Due>({ from: '', to: '' });
  const [options, setOptions] = useState<HonorariosOptions>({ clients: [], cases: [] });
  const [list, setList] = useState<HonorariosList | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const loadingMore = useRef(false);

  // "Ver honorários deste cliente" opens this screen again with a filter; the param is consumed, so the same client
  // asked for again after the filter was cleared still counts as a change.
  useEffect(() => {
    if (params.clientId === undefined) return;
    setClientId(params.clientId); setList(null);
    router.setParams({ clientId: undefined });
  }, [params.clientId]);
  useEffect(() => {
    if (params.caseId === undefined) return;
    setCaseId(params.caseId); setList(null);
    router.setParams({ caseId: undefined });
  }, [params.caseId]);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const filters = useMemo<Omit<HonorariosQuery, 'offset'>>(() => ({
    view, limit: PAGE, ...(search ? { query: search } : {}), ...(clientId ? { clientId } : {}), ...(caseId ? { caseId } : {}),
    ...(due.from ? { dueFrom: due.from } : {}), ...(due.to ? { dueTo: due.to } : {}),
  }), [view, search, clientId, caseId, due]);

  // An answer that arrives after a newer read began belongs to an old filter and is dropped.
  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = ++request.current;
    setError('');
    honorariosOptions('filter').then(found => { if (mine === request.current) setOptions(found); }).catch(() => undefined);
    try {
      const page = await listHonorarios({ ...filters, offset: 0 });
      if (mine === request.current) setList(page);
    } catch (cause) {
      if (mine === request.current) setError(failureOf(cause, 'Não foi possível carregar os honorários. Tente novamente.'));
    }
  }, [filters]);

  // Read again each time the screen comes back, so a receipt or a new agreement is already counted.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function more() {
    if (!list || list.installments.length >= list.total || loadingMore.current) return;
    loadingMore.current = true;
    const mine = request.current;
    try {
      const page = await listHonorarios({ ...filters, offset: list.installments.length });
      if (mine !== request.current) return;
      setList(current => current && { ...page, installments: [...current.installments, ...page.installments.filter(item => !current.installments.some(old => old.id === item.id))] });
    } catch (cause) {
      if (mine === request.current) setError(failureOf(cause, 'Não foi possível carregar mais parcelas.'));
    } finally {
      loadingMore.current = false;
    }
  }

  // A new filter starts the list over, with the spinner, instead of showing the old rows under it.
  const filter = <T,>(set: (value: T) => void) => (value: T) => { set(value); setList(null); };
  const clientOptions = filterOptions('Todos os clientes', options.clients, clientId, 'Cliente escolhido');
  const caseOptions = filterOptions('Todos os casos', options.cases, caseId, 'Caso escolhido');
  const filtered = Boolean(clientId || caseId || due.from || due.to);
  const summary = list?.summary;
  const sums = summary ? [`${money(summary.pendingCents)} a receber`, ...(summary.overdueCents ? [`${money(summary.overdueCents)} em atraso`] : []), `${money(summary.receivedCents)} recebido`].join(' · ') : '';

  const header = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.foreground, fontSize: 22, fontWeight: '600' }}>Honorários</Text>
        <HonorariosActions newHonorario={() => router.push({ pathname: '/honorario-form', params: { clientId, caseId } })} />
      </View>
      {/* On a phone the web stacks the search above the section tabs. */}
      <NamedInput name="Procurar aqui" placeholder="Procurar aqui" placeholderTextColor={colors.subtleForeground} value={query} onChangeText={setQuery}
        returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false}
        style={{ minHeight: 44, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.lg, paddingHorizontal: 14, fontSize: 16, color: colors.foreground, backgroundColor: colors.card }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center' }}>
        <Choices<Tab> label="Seções de Honorários" value={view} options={tabs} onChange={tab => (tab === 'propostas' ? router.push('/propostas') : filter(setView)(tab))} />
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
        <FilterChip label="Cliente" value={clientId} options={clientOptions} onChange={filter(setClientId)} />
        <FilterChip label="Caso" value={caseId} options={caseOptions} onChange={filter(setCaseId)} />
        <DueFilter value={due} onChange={filter(setDue)} />
        {filtered ? (
          <Pressable accessibilityRole="button" onPress={() => { setClientId(''); setCaseId(''); setDue({ from: '', to: '' }); setList(null); }} hitSlop={4}
            style={({ pressed }) => ({ minHeight: 36, justifyContent: 'center', paddingHorizontal: 10, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Limpar filtros</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      {sums ? <Text style={{ color: colors.mutedForeground, fontSize: 13, fontVariant: ['tabular-nums'] }}>{sums}</Text> : null}
      {error && list ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
    </View>
  );

  if (!list) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {header}
        {error ? (
          <View style={{ padding: 16, gap: 16 }}>
            <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
            <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
          </View>
        ) : <ActivityIndicator accessibilityLabel="Carregando honorários…" color={colors.brand} style={{ flex: 1 }} />}
      </View>
    );
  }

  return (
    <FlatList {...TAB_BAR_SCROLL}
      style={{ flex: 1, backgroundColor: colors.background }}
      data={list.installments}
      keyExtractor={item => item.id}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      onEndReached={() => void more()}
      ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>{empty[view]}</Text>}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 52 }} />}
      renderItem={({ item }) => <InstallmentRow row={item} view={view} />}
    />
  );
}
