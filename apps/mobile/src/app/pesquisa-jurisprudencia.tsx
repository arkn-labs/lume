import { Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { defaultResearchCriteria, type ResearchCriteria } from '@k5/contracts/research/jurisprudence';
import { AlertText } from '@/components/alert-text';
import { ChoiceField, Choices } from '@/components/choice-field';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { CriteriaFields, type Catalog } from '@/components/research/criteria-fields';
import { JudgmentResult } from '@/components/research/judgment-result';
import { ResearchUnreleased } from '@/components/research/research-unreleased';
import { TextField } from '@/components/text-field';
import { requestError } from '@/lib/checked-request';
import { SERVER_URL } from '@/lib/config';
import {
  getResearchSearch, newResearchKey, requestResearchPage, researchCatalog, startResearchSearch, useResearchRelease,
  type JurisprudenceQuery, type ResearchSearch,
} from '@/lib/research';
import { useColors } from '@/lib/theme';
import { useOnView } from '@/lib/use-on-view';

/** The web polls a running search every 3 s while it is on view. */
const POLL_MS = 3000;
type Kind = 'topic' | 'identifier' | 'document';
const kinds: { value: Kind; label: string }[] = [{ value: 'topic', label: 'Por tema' }, { value: 'identifier', label: 'Por número' }, { value: 'document', label: 'Por documento' }];
const numberKinds = [{ value: 'cnj', label: 'Número CNJ' }, { value: 'native', label: 'Identificador nativo da fonte' }];
const documentStates: Record<string, string> = {
  preparing: 'Aguardando a extração da peça no Cofre…', planning: 'Preparando questões para sua revisão…', review: 'Confira as questões e os trechos da peça antes de buscar.',
  retrieving: 'Recuperando julgados por questão…', assessing: 'Comparando os candidatos com a peça…', ready: 'Pesquisa concluída no acervo local.',
  partial: 'Resultados recuperados com análise parcial.', cancelled: 'Pesquisa cancelada.', restricted: 'Pesquisa indisponível. O acesso à fonte mudou.',
  interrupted: 'Pesquisa interrompida. Confira as fontes antes de gerar novamente.', failed: 'Não foi possível preparar esta pesquisa.',
};

function isPending(search: ResearchSearch | null) {
  if (!search) return false;
  if (search.document) return ['preparing', 'planning', 'retrieving', 'assessing'].includes(search.document.state.kind);
  return search.pages.some(page => ['queued', 'running'].includes(page.status) || page.progress.pending > 0);
}

/** The form's criteria from a search reopened from the history, as the web restores them. */
function criteriaOf(search: ResearchSearch): ResearchCriteria {
  if (search.document?.plan) return { ...search.document.plan.criteria, period: search.document.plan.requestedPeriod };
  const { filters } = search;
  const courts = filters.courts ?? (filters.court ? [filters.court] : null);
  return {
    ...defaultResearchCriteria,
    tribunals: courts ? { kind: 'selected', values: courts } : { kind: 'available' },
    decisionTypes: filters.decisionTypes ? { kind: 'selected', values: filters.decisionTypes } : { kind: 'available' },
    installations: filters.installations ? { kind: 'selected', values: filters.installations } : { kind: 'available' },
    order: filters.order ?? 'relevance',
    period: search.requestedPeriod ?? (filters.fromDate && filters.toDate ? { kind: 'range', from: filters.fromDate, to: filters.toDate } : { kind: 'any' }),
  };
}

/**
 * A jurisprudence search, as the web's: by theme or by exact number in the local collection (a theme can also ask the
 * official sources), with the criteria, then the results; a result opens the reader. With `busca` it reopens a search
 * of the history. A search by document is prepared on the web, and its results read here.
 */
export default function JurisprudenceScreen() {
  const released = useResearchRelease();
  const colors = useColors();
  if (released === null) return <ActivityIndicator accessibilityLabel="Abrindo a Pesquisa…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} />;
  return released ? <JurisprudenceSearch /> : <ResearchUnreleased />;
}

function JurisprudenceSearch() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const onView = useOnView();
  const { busca } = useLocalSearchParams<{ busca?: string }>();
  const [kind, setKind] = useState<Kind>('topic');
  const [query, setQuery] = useState('');
  const [numberKind, setNumberKind] = useState<'cnj' | 'native'>('cnj');
  const [official, setOfficial] = useState(false);
  const [criteria, setCriteria] = useState<ResearchCriteria>(defaultResearchCriteria);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [search, setSearch] = useState<ResearchSearch | null>(null);
  const [loading, setLoading] = useState(Boolean(busca));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // One key per attempt: a retry after a lost answer reaches the same search; any change to the form starts a new one.
  const key = useRef<string | null>(null);
  const changed = () => { key.current = null; };

  useEffect(() => { researchCatalog().then(setCatalog).catch(() => setCatalog(null)); }, []);
  useEffect(() => {
    if (!busca) return;
    let live = true;
    getResearchSearch(busca).then(found => {
      if (!live) return;
      setSearch(found);
      setKind(found.kind ?? 'topic');
      setQuery(found.theme);
      setNumberKind(found.filters.identifier?.kind ?? 'cnj');
      setOfficial(found.includeSources);
      setCriteria(criteriaOf(found));
    }).catch(cause => { if (live) setError(requestError(cause)); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [busca]);

  const pending = isPending(search);
  // A read that comes back after the search was replaced or cleared belongs to the old one and is dropped.
  const reload = useCallback(async (id: string, live: () => boolean = () => true) => {
    try {
      const found = await getResearchSearch(id);
      if (live()) setSearch(current => (current?.id === id ? found : current));
    } catch (cause) { if (live()) setError(requestError(cause)); }
  }, []);
  const searchId = search?.id;
  useEffect(() => {
    if (!pending || !searchId || !onView) return;
    let live = true;
    const timer = setInterval(() => void reload(searchId, () => live), POLL_MS);
    return () => { live = false; clearInterval(timer); };
  }, [pending, searchId, onView, reload]);

  async function submit() {
    if (busy || kind === 'document') return;
    setBusy(true);
    setError('');
    key.current ??= newResearchKey();
    try {
      let input: JurisprudenceQuery;
      if (kind === 'topic') {
        const installations = catalog?.installations.filter(item => item.externalSearch).map(item => item.id) ?? [];
        if (official && !installations.length) throw new Error('Nenhuma fonte externa apta está disponível. Use o acervo local.');
        input = { kind, query, sources: official ? { kind: 'official', installations } : { kind: 'corpus' } };
      } else {
        input = { kind, identifier: { kind: numberKind, value: query, tribunal: null }, sources: { kind: 'corpus' } };
      }
      setSearch(await startResearchSearch(input, criteria, key.current));
      key.current = null;
    } catch (cause) {
      setError(requestError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function loadMore() {
    if (!search || busy) return;
    setBusy(true);
    setError('');
    try {
      await requestResearchPage(search.id, search.pages.at(-1)?.nextCursor ?? undefined);
      await reload(search.id);
    } catch (cause) {
      setError(requestError(cause));
    } finally {
      setBusy(false);
    }
  }

  const results = search?.pages.flatMap(page => page.results) ?? [];
  const document = search?.document;
  const tooShort = query.trim().length < 2;
  const small = { color: colors.mutedForeground, fontSize: 12, lineHeight: 17 } as const;
  const title = <Stack.Screen options={{ title: search?.theme ?? 'Jurisprudência' }} />;
  if (loading) return <>{title}<ActivityIndicator accessibilityLabel="Carregando pesquisa…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} /></>;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.background }}>
      {title}
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: bottom + 24 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 16 }}>
          <View style={{ gap: 2 }}>
            <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Jurisprudência</Text>
            <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{search?.theme ?? 'Nova pesquisa'}</Text>
          </View>
          {document ? null : <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <Choices label="Pesquisar jurisprudência por" value={kind} options={kinds} onChange={next => { setKind(next); setSearch(null); changed(); }} />
            </ScrollView>
            {kind === 'document' ? (
              <View style={{ gap: 8 }}>
                <Text style={{ color: colors.foreground, fontSize: 15, lineHeight: 22 }}>A pesquisa por documento escolhe uma peça do Cofre ou do editor e prepara questões para revisão. Ela é feita no site; os resultados aparecem aqui no histórico.</Text>
                <QuietButton label="Abrir no site" accessibilityLabel="Abrir a pesquisa por documento no site" onPress={() => void WebBrowser.openBrowserAsync(`${SERVER_URL}/app/research?mode=jurisprudence`)} />
              </View>
            ) : <>
              <TextField label={kind === 'topic' ? 'Tema ou questão jurídica' : 'Número completo do processo ou registro'} value={query} maxLength={300}
                autoCapitalize={kind === 'topic' ? 'sentences' : 'none'} keyboardType={kind === 'identifier' && numberKind === 'cnj' ? 'numbers-and-punctuation' : 'default'}
                returnKeyType="search" onSubmitEditing={() => { if (!tooShort) void submit(); }} onChangeText={text => { setQuery(text); changed(); }} />
              {kind === 'identifier' ? <View style={{ gap: 6 }}>
                <ChoiceField label="Formato do número" value={numberKind} options={numberKinds} onChange={next => { setNumberKind(next === 'native' ? 'native' : 'cnj'); changed(); }} />
                <Text style={small}>Um processo pode ter várias decisões. A busca corresponde ao número exato no acervo disponível.</Text>
              </View> : null}
              <CriteriaFields value={criteria} catalog={catalog} onChange={next => { setCriteria(next); changed(); }} />
              {kind === 'topic' ? (
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: official }} onPress={() => { setOfficial(value => !value); changed(); }}
                  style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: pressed ? colors.accent : 'transparent' })}>
                  <Text style={{ color: official ? colors.brandInk : colors.mutedForeground, fontSize: 20 }}>{official ? '☑' : '☐'}</Text>
                  <Text style={{ flex: 1, color: colors.foreground, fontSize: 15 }}>Consultar também fontes oficiais habilitadas</Text>
                </Pressable>
              ) : null}
              <PrimaryButton label="Pesquisar jurisprudência" busyLabel="Pesquisando…" busy={busy && !search} disabled={tooShort || busy} onPress={() => void submit()} />
              <Text style={small}>Acervo local admitido. A cobertura nacional e a atualização dos tribunais podem ser incompletas.</Text>
            </>}
          </>}
          {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
          {document ? (
            <View style={{ gap: 6 }}>
              <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 15, fontWeight: '600' }}>Pesquisa por documento</Text>
              <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedForeground, fontSize: 14 }}>{documentStates[document.state.kind]}</Text>
              {document.sourceTitle ? <Text style={{ color: colors.foreground, fontSize: 14 }}>{document.sourceTitle} · versão {document.sourceVersion} · revisão {document.revision}</Text> : null}
              {document.state.kind === 'review' ? <QuietButton label="Revisar as questões no site" onPress={() => void WebBrowser.openBrowserAsync(`${SERVER_URL}/app/research?mode=jurisprudence&search=${encodeURIComponent(search!.id)}`)} /> : null}
            </View>
          ) : null}
        </View>
        {search ? (
          <View style={{ paddingTop: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }}>
              <Text accessibilityRole="header" style={{ flex: 1, color: colors.foreground, fontSize: 15, fontWeight: '600' }}>Resultados</Text>
              <Text accessibilityLiveRegion="polite" style={small}>{pending ? 'Pesquisa em andamento…' : results.length === 1 ? '1 julgado' : `${results.length} julgados`}</Text>
            </View>
            {search.pages.map(page => (page.sourceError ? <Text key={page.id} style={{ color: colors.mutedForeground, fontSize: 14, paddingHorizontal: 16, paddingTop: 8 }}>{page.sourceError}</Text> : null))}
            {!results.length && !pending && document?.state.kind !== 'review'
              ? <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingHorizontal: 16, paddingVertical: 12 }}>Nenhum julgado encontrado para estes critérios no acervo disponível.</Text>
              : results.map((result, index) => (
                <View key={result.resultId}>
                  {index ? <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 16 }} /> : null}
                  <JudgmentResult result={result} searchId={search.id} questions={document?.plan?.questions ?? []} />
                </View>
              ))}
            {pending && !results.length ? <ActivityIndicator accessibilityLabel="Pesquisando…" color={colors.brand} style={{ padding: 16 }} /> : null}
            {search.pages.at(-1)?.nextCursor ? (
              <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
                <QuietButton label="Carregar mais resultados salvos" disabled={busy || pending} onPress={() => void loadMore()} />
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
