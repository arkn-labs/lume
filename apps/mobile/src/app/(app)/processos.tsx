import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, SectionList, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { localDate } from '@k5/contracts/agenda';
import type { OabState, OabWatch } from '@k5/contracts/judicial/oab-publications';
import { publicationsByDay } from '@k5/contracts/judicial/publication-display';
import { Choices } from '@/components/choice-field';
import { PrimaryButton } from '@/components/primary-button';
import { OabForm, type OabFormMode } from '@/components/publications/oab-form';
import { dayLabel, JobStatus, ProcessBlock, registration, waiting, WatchRow } from '@/components/publications/publication-blocks';
import { ApiRequestError } from '@/lib/api';
import { changeWatch, listPublications, oabState, type PublicationResults, type PublicationSource } from '@/lib/publications';
import { useColors } from '@/lib/theme';

const STATE_POLL_MS = 30_000;
const PENDING_POLL_MS = 5_000;
const FOLLOWING = 'acompanhamento';
const sourceLabels: Record<Extract<OabState['source'], { kind: 'unavailable' }>['reason'], string> = {
  missing: 'O DJEN ainda não foi configurado neste ambiente.', disabled: 'O DJEN está desativado neste ambiente.',
  live_disabled: 'O acesso ao DJEN está desativado neste ambiente.', permission_required: 'A configuração de uso do DJEN precisa ser concluída pela administração.',
};
const failureOf = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);
const keyOf = (source: PublicationSource) => `${source.kind}:${source.id}`;

type Selection = PublicationSource & { label: string };

/** True while the screen is on view and the app in front, so the polling stops when nobody reads it. */
function useOnView() {
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  return focused && active;
}

/**
 * Processos, as the web's page on a phone: the publications of each watched OAB and of the search just run, by day
 * and by proceeding, with each act's text a tap away; "Acompanhamento" pauses, resumes or ends a watch; "Consultar"
 * and "Acompanhar" open the OAB form in the screen's place. The watches are read every 30 s while the screen is on
 * view, a watch's publications too, and a running collection every 5 s.
 */
export default function ProcessosScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const onView = useOnView();
  const [state, setState] = useState<OabState | null>(null);
  const [stateError, setStateError] = useState('');
  const [search, setSearch] = useState<Selection | null>(null);
  const [chosen, setChosen] = useState('');
  const [results, setResults] = useState<PublicationResults | null>(null);
  const [resultError, setResultError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [revision, setRevision] = useState(0);
  const [form, setForm] = useState<OabFormMode | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const today = localDate(new Date());

  const loadState = useCallback(async () => {
    try {
      setState(await oabState());
      setStateError('');
    } catch (cause) {
      setStateError(failureOf(cause, 'Não foi possível carregar os acompanhamentos. Tente novamente.'));
    }
  }, []);
  useEffect(() => {
    if (!onView) return;
    void loadState();
    const timer = setInterval(() => void loadState(), STATE_POLL_MS);
    return () => clearInterval(timer);
  }, [onView, loadState]);

  const watches = useMemo(() => state?.watches.filter(watch => watch.status !== 'cancelled') ?? [], [state]);
  // The office's first OAB opens on its own; a search the person just ran sits beside it as a choice.
  const choices = useMemo<Selection[]>(() => [
    ...watches.map(watch => ({ kind: 'watch' as const, id: watch.id, label: registration(watch) })),
    ...(search ? [search] : []),
  ], [watches, search]);
  const following = chosen === FOLLOWING && watches.length > 0;
  const current = choices.find(choice => keyOf(choice) === chosen) ?? choices[0] ?? null;
  const selectionKey = current ? keyOf(current) : null;
  // Rebuilt from its key, so the 30 s refresh of the watches does not restart the list's loading.
  const selection = useMemo<PublicationSource | null>(() => {
    if (!selectionKey) return null;
    const split = selectionKey.indexOf(':');
    return { kind: selectionKey.slice(0, split) as PublicationSource['kind'], id: selectionKey.slice(split + 1) };
  }, [selectionKey]);
  const selectedWatch = selection?.kind === 'watch' ? watches.find(watch => watch.id === selection.id) : undefined;
  const currentJob = selection?.kind === 'search' ? results?.job : selectedWatch?.latestJob;
  const pending = waiting(currentJob);

  // An answer that arrives after the person chose another OAB belongs to the old one and is dropped.
  const request = useRef(0);
  useEffect(() => {
    if (!onView || !selection || expanded) return;
    let live = true;
    const load = () => {
      const mine = ++request.current;
      listPublications(selection)
        .then(page => { if (live && mine === request.current) { setResults(page); setResultError(''); } })
        .catch(cause => { if (live && mine === request.current) setResultError(failureOf(cause, 'Não foi possível consultar as publicações. Tente novamente.')); });
    };
    load();
    const timer = selection.kind === 'watch' || pending ? setInterval(load, pending ? PENDING_POLL_MS : STATE_POLL_MS) : undefined;
    return () => { live = false; clearInterval(timer); };
  }, [onView, selection, pending, expanded, revision]);

  function choose(key: string) {
    setError('');
    if (key === FOLLOWING || key === selectionKey) { setChosen(key); return; }
    setChosen(key); setExpanded(false); setResults(null); setResultError('');
  }
  async function change(watch: OabWatch, status: 'active' | 'paused' | 'cancelled') {
    setBusy(true); setError('');
    try {
      await changeWatch(watch.id, { status, version: watch.version });
      await loadState(); setRevision(value => value + 1);
    } catch (cause) {
      setError(failureOf(cause, 'Não foi possível alterar o acompanhamento.'));
      await loadState();
    } finally {
      setBusy(false);
    }
  }
  async function more() {
    if (!selection || !results?.nextCursor || busy) return;
    const mine = request.current;
    setBusy(true); setExpanded(true); setResultError('');
    try {
      const page = await listPublications(selection, results.nextCursor);
      if (mine === request.current) setResults(previous => (previous ? { ...page, job: previous.job, publications: [...previous.publications, ...page.publications] } : page));
    } catch (cause) {
      setResultError(failureOf(cause, 'Não foi possível carregar mais publicações.'));
    } finally {
      setBusy(false);
    }
  }
  async function refresh() {
    setRefreshing(true);
    setExpanded(false);
    await loadState();
    setRevision(value => value + 1);
    setRefreshing(false);
  }

  const available = state?.source.kind === 'available';
  const days = useMemo(() => publicationsByDay(results?.publications ?? []).map(({ day, groups }) => ({ day, data: groups })), [results]);

  if (form) {
    return (
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background }}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 + bottom }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <OabForm mode={form} available={available} defaultUf={watches[0]?.uf ?? 'SP'} back={() => setForm(null)}
            searched={(job, label) => {
              const next: Selection = { kind: 'search', id: job.id, label };
              setSearch(next); setChosen(keyOf(next)); setExpanded(false); setResultError('');
              setResults({ publications: [], nextCursor: null, job });
              setForm(null);
            }}
            watched={watch => { setForm(null); setChosen(keyOf({ kind: 'watch', id: watch.id })); setResults(null); void loadState(); }} />
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  const tabs = [
    ...choices.map(choice => ({ value: keyOf(choice), label: choice.kind === 'search' ? `Consulta ${choice.label}` : choice.label })),
    ...(watches.length ? [{ value: FOLLOWING, label: 'Acompanhamento' }] : []),
  ];
  const action = (label: string, mode: OabFormMode) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !state }} disabled={!state} onPress={() => setForm(mode)} hitSlop={8}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, opacity: !state ? 0.45 : pressed ? 0.6 : 1 })}>
      <Text style={{ color: colors.brandInk, fontSize: 15, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );
  const notice = (text: string, alert = false) => <Text accessibilityRole={alert ? 'alert' : 'text'} style={{ color: alert ? colors.destructive : colors.mutedForeground, fontSize: 14 }}>{text}</Text>;

  const header = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.foreground, fontSize: 22, fontWeight: '600' }}>Processos</Text>
        {action('Consultar', 'search')}
        {action('Acompanhar', 'watch')}
      </View>
      {tabs.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center' }}>
          <Choices label="Seções de Processos" value={following ? FOLLOWING : selectionKey ?? ''} options={tabs} onChange={choose} />
        </ScrollView>
      ) : null}
      {error || stateError ? notice(error || stateError, true) : null}
      {state?.source.kind === 'unavailable' ? notice(`${sourceLabels[state.source.reason]} Os resultados já coletados continuam disponíveis.`) : null}
      {state && !selection ? <Text style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 22 }}>Nenhuma OAB acompanhada. Em Consultar, busque as publicações de uma inscrição, ou em Acompanhar receba as novas todos os dias.</Text> : null}
      {selection && !following ? (
        <>
          <JobStatus job={currentJob} />
          {resultError ? notice(resultError, true) : null}
          {results?.publications.length === 0 ? notice(pending ? 'Aguarde a conclusão da coleta para conferir os resultados.' : currentJob?.coverage.complete ? 'Nenhuma publicação encontrada neste período.' : 'Nenhuma publicação coletada ainda para esta OAB.') : null}
        </>
      ) : null}
    </View>
  );

  if (!state) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {header}
        {stateError
          ? <View style={{ padding: 16 }}><PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void loadState()} /></View>
          : <ActivityIndicator accessibilityLabel="Carregando acompanhamentos…" color={colors.brand} style={{ flex: 1 }} />}
      </View>
    );
  }

  const refreshControl = <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />;
  if (following) {
    return (
      <FlatList style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: bottom }}
        data={watches} keyExtractor={watch => watch.id} ListHeaderComponent={header} refreshControl={refreshControl}
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 16 }} />}
        renderItem={({ item }) => <WatchRow watch={item} available={available} busy={busy} onChange={(watch, status) => void change(watch, status)} />} />
    );
  }

  const footer = results?.publications.length ? (
    <View style={{ padding: 16, gap: 12 }}>
      {results.nextCursor ? <PrimaryButton label="Carregar mais publicações" busyLabel="Carregando…" busy={busy} onPress={() => void more()} /> : null}
      {/* The one note that stays: the DJEN is not the official service of process. */}
      <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Publicação no DJEN não substitui a intimação oficial. Confira os prazos no sistema do tribunal.</Text>
    </View>
  ) : undefined;

  return (
    <SectionList
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: bottom }}
      sections={selection && results ? days : []}
      keyExtractor={group => group.key}
      ListHeaderComponent={header}
      ListFooterComponent={footer}
      ListEmptyComponent={selection && !results && !resultError ? <ActivityIndicator accessibilityLabel="Carregando publicações…" color={colors.brand} style={{ padding: 24 }} /> : undefined}
      refreshControl={refreshControl}
      stickySectionHeadersEnabled={false}
      renderSectionHeader={({ section }) => (
        <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>{dayLabel(section.day, today)}</Text>
      )}
      renderItem={({ item, section }) => <ProcessBlock group={item} recent={section.day === today} />}
    />
  );
}
