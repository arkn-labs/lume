import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, RefreshControl, ScrollView, SectionList, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { localDate } from '@k5/contracts/agenda';
import type { OabState, OabWatch } from '@k5/contracts/judicial/oab-publications';
import { publicationsByDay } from '@k5/contracts/judicial/publication-display';
import { Choices } from '@/components/choice-field';
import { NewMenu } from '@/components/new-menu';
import { PrimaryButton } from '@/components/primary-button';
import { OabForm, type OabFormMode } from '@/components/publications/oab-form';
import { dayLabel, JobStatus, ProcessBlock, registration, waiting, WatchRow } from '@/components/publications/publication-blocks';
import { ApiRequestError } from '@/lib/api';
import { changeWatch, listPublications, oabState, type PublicationResults, type PublicationSource } from '@/lib/publications';
import { usePhoneBarHeight } from '@/components/shell/phone-bar';
import { useColors } from '@/lib/theme';
import { useOnView } from '@/lib/use-on-view';
import { TAB_BAR_SCROLL } from '@/components/shell/glass-tabs';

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

/**
 * Processos, as the web's page on a phone: the publications of each watched OAB and of the search just run, by day
 * and by proceeding, with each act's text a tap away; "Acompanhamento" pauses, resumes or ends a watch; "Consultar"
 * and "Acompanhar" (under "Novo") open the OAB form in the screen's place. The watches are read every 30 s while the screen is on
 * view, a watch's publications too, and a running collection every 5 s.
 */
export default function ProcessosScreen() {
  const colors = useColors();
  const barHeight = usePhoneBarHeight();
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
  // The results belong to one source: when it changes, by a tap or by falling back after a watch ends, they start over.
  const [shownKey, setShownKey] = useState(selectionKey);
  if (shownKey !== selectionKey) { setShownKey(selectionKey); setExpanded(false); setResults(null); setResultError(''); }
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
  useEffect(() => () => { request.current += 1; }, [selectionKey]);
  useEffect(() => {
    if (!onView || !selection || expanded) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    request.current += 1;
    const delay = selection.kind === 'watch' || pending ? (pending ? PENDING_POLL_MS : STATE_POLL_MS) : 0;
    // The next read waits for the last one, so a slow answer is not dropped by the read that follows it.
    const load = () => {
      listPublications(selection)
        .then(page => { if (live) { setResults(page); setResultError(''); } })
        .catch(cause => { if (live) setResultError(failureOf(cause, 'Não foi possível consultar as publicações. Tente novamente.')); })
        .finally(() => { if (live && delay) timer = setTimeout(load, delay); });
    };
    load();
    return () => { live = false; clearTimeout(timer); };
  }, [onView, selection, pending, expanded, revision]);

  function choose(key: string) {
    setError('');
    setChosen(key);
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
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={barHeight} style={{ flex: 1, backgroundColor: colors.background }}>
        <ScrollView {...TAB_BAR_SCROLL} contentContainerStyle={{ padding: 16, paddingBottom: 24 + bottom }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <OabForm mode={form} available={available} defaultUf={watches[0]?.uf ?? 'SP'} back={() => setForm(null)}
            searched={(job, label) => {
              const next: Selection = { kind: 'search', id: job.id, label };
              setSearch(next); setChosen(keyOf(next)); setShownKey(keyOf(next)); setExpanded(false); setResultError('');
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
  const notice = (text: string, alert = false) => <Text accessibilityRole={alert ? 'alert' : 'text'} style={{ color: alert ? colors.destructive : colors.mutedForeground, fontSize: 14 }}>{text}</Text>;

  const header = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.foreground, fontSize: 22, fontWeight: '600' }}>Processos</Text>
        <NewMenu disabled={!state} items={[{ label: 'Consultar OAB', run: () => setForm('search') }, { label: 'Acompanhar OAB', run: () => setForm('watch') }]} />
      </View>
      {tabs.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center' }}>
          <Choices label="Seções de Processos" value={following ? FOLLOWING : selectionKey ?? ''} options={tabs} onChange={choose} />
        </ScrollView>
      ) : null}
      {error || stateError ? notice(error || stateError, true) : null}
      {state?.source.kind === 'unavailable' ? notice(`${sourceLabels[state.source.reason]} Os resultados já coletados continuam disponíveis.`) : null}
      {state && !selection ? <Text style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 22 }}>Nenhuma OAB acompanhada. Em Novo, consulte as publicações de uma inscrição ou acompanhe-a para receber as novas todos os dias.</Text> : null}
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
      <FlatList {...TAB_BAR_SCROLL} style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: bottom }}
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
    <SectionList {...TAB_BAR_SCROLL}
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
