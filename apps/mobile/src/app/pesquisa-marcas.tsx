import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  activeTrademarkRun, MAX_TRADEMARK_LOGO_BYTES, trademarkCountries, trademarkFacts, trademarkLabels, trademarkSituation,
  type TrademarkSummary,
} from '@k5/contracts/research/trademarks';
import { AlertText } from '@/components/alert-text';
import { ChoiceField, Choices } from '@/components/choice-field';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { ResearchUnreleased } from '@/components/research/research-unreleased';
import { TrademarkImage } from '@/components/research/trademark-image';
import { TextField } from '@/components/text-field';
import type { PickedFile } from '@/lib/attachments';
import { requestError } from '@/lib/checked-request';
import { pickLogo } from '@/lib/pick-file';
import { newResearchKey, useResearchRelease } from '@/lib/research';
import {
  cancelTrademarkSearch, getTrademarkSearch, nextTrademarkPage, startTrademarkSearch, trademarkUploadPath, uploadTrademarkLogo,
  type TrademarkFilters, type TrademarkQuery, type TrademarkSearch,
} from '@/lib/research-trademarks';
import { useColors } from '@/lib/theme';
import { useOnView } from '@/lib/use-on-view';

/** The web reads a running search again every 3 s. */
const POLL_MS = 3000;
type Kind = TrademarkQuery['kind'];
type Strategy = Extract<TrademarkQuery, { kind: 'name' }>['strategy'];
const kinds: { value: Kind; label: string }[] = [{ value: 'name', label: 'Nome' }, { value: 'logo', label: 'Logotipo' }];
const countries = trademarkCountries.map(country => ({ value: country.code, label: country.name }));
const situations = Object.entries(trademarkLabels).map(([value, label]) => ({ value, label }));
const niceClasses = [{ value: '', label: 'Todas as classes' }, ...Array.from({ length: 45 }, (_, index) => ({ value: String(index + 1), label: `Classe ${index + 1}` }))];
const strategies: { value: Strategy; label: string }[] = [
  { value: 'contains', label: 'Contém o nome' }, { value: 'exact', label: 'Nome exato' }, { value: 'fuzzy', label: 'Nomes semelhantes' }, { value: 'phonetic', label: 'Semelhança fonética' },
];
const isStrategy = (value: string): value is Strategy => strategies.some(item => item.value === value);

/**
 * A trademark search, as the web's: by name or by a logo from the camera, the photos or the files, in the WIPO Global
 * Brand Database, with territory, situation, Nice class and how the name matches; a result opens the trademark.
 * With `busca` it reopens a search of the history.
 */
export default function TrademarkScreen() {
  const released = useResearchRelease();
  const colors = useColors();
  if (released === null) return <ActivityIndicator accessibilityLabel="Abrindo a Pesquisa…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} />;
  return released ? <TrademarkSearchScreen /> : <ResearchUnreleased />;
}

function TrademarkSearchScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const onView = useOnView();
  const { busca } = useLocalSearchParams<{ busca?: string }>();
  const [kind, setKind] = useState<Kind>('name');
  const [name, setName] = useState('');
  const [strategy, setStrategy] = useState<Strategy>('contains');
  const [file, setFile] = useState<PickedFile | null>(null);
  const [uploadId, setUploadId] = useState<string | null>(null);
  const [filters, setFilters] = useState<TrademarkFilters>({ country: 'BR', situation: 'all', niceClass: null });
  const [search, setSearch] = useState<TrademarkSearch | null>(null);
  const [loading, setLoading] = useState(Boolean(busca));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // One key per attempt: a retry after a lost answer reaches the same search; any change to the form starts a new one.
  const key = useRef<string | null>(null);
  const changed = () => { key.current = null; };

  const show = useCallback((found: TrademarkSearch) => {
    setSearch(found);
    setKind(found.input.query.kind);
    setFilters({ country: found.input.country, situation: found.input.situation, niceClass: found.input.niceClass });
    if (found.input.query.kind === 'name') { setName(found.input.query.name); setStrategy(found.input.query.strategy); }
    else { setUploadId(found.input.query.uploadId); setFile(null); }
  }, []);

  useEffect(() => {
    if (!busca) return;
    let live = true;
    getTrademarkSearch(busca).then(found => { if (live) show(found); })
      .catch(cause => { if (live) setError(requestError(cause)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [busca, show]);

  const running = search ? activeTrademarkRun(search.state) : false;
  const searchId = search?.id;
  useEffect(() => {
    if (!searchId || !running || !onView) return;
    // A read still on its way when the search is cancelled or replaced must not bring the old one back.
    let live = true;
    const timer = setInterval(() => {
      getTrademarkSearch(searchId).then(found => { if (live) { setSearch(found); setError(''); } }, cause => { if (live) setError(requestError(cause)); });
    }, POLL_MS);
    return () => { live = false; clearInterval(timer); };
  }, [searchId, running, onView]);

  async function chooseLogo() {
    const picked = await pickLogo();
    if (!picked) return;
    if (typeof picked === 'string') { setError(picked); return; }
    if (picked.size && picked.size > MAX_TRADEMARK_LOGO_BYTES) { setError('O logotipo deve ter até 5 MB.'); return; }
    setFile(picked);
    setUploadId(null);
    setError('');
    changed();
  }

  async function submit() {
    if (busy || running) return;
    setBusy(true);
    setError('');
    try {
      let imageId = uploadId;
      if (kind === 'logo' && file) {
        imageId = (await uploadTrademarkLogo(file)).id;
        setUploadId(imageId);
      }
      if (kind === 'logo' && !imageId) throw new Error('Selecione um logotipo.');
      const query: TrademarkQuery = kind === 'name' ? { kind, name: name.trim(), strategy } : { kind: 'logo', uploadId: imageId ?? '', strategy: 'concept' };
      key.current ??= newResearchKey();
      show(await startTrademarkSearch(query, filters, key.current));
      key.current = null;
    } catch (cause) {
      setError(requestError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function act(run: (id: string) => Promise<TrademarkSearch>) {
    if (!search || busy) return;
    setBusy(true);
    setError('');
    try { show(await run(search.id)); } catch (cause) { setError(requestError(cause)); } finally { setBusy(false); }
  }

  const small = { color: colors.mutedForeground, fontSize: 12, lineHeight: 17 } as const;
  const locked = busy || running;
  const preview = file?.uri ?? (uploadId ? trademarkUploadPath(uploadId) : null);
  const ready = kind === 'name' ? name.trim().length >= 2 : Boolean(file || uploadId);
  const title = <Stack.Screen options={{ title: search?.title ?? 'Marcas' }} />;
  if (loading) return <>{title}<ActivityIndicator accessibilityLabel="Carregando pesquisa…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} /></>;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.background }}>
      {title}
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: bottom + 24 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 16 }}>
          <View style={{ gap: 2 }}>
            <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Marcas · WIPO Global Brand Database</Text>
            <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{search?.title ?? 'Nova pesquisa'}</Text>
          </View>
          <View pointerEvents={locked ? 'none' : 'auto'} accessibilityState={{ disabled: locked }} style={{ gap: 16, opacity: locked ? 0.6 : 1 }}>
            <Choices label="Pesquisar por" value={kind} options={kinds} onChange={next => { setKind(next); changed(); }} />
            {kind === 'name' ? (
              <TextField label="Nome da marca" placeholder="Ex.: Lume" value={name} maxLength={200} autoCapitalize="characters" autoCorrect={false}
                returnKeyType="search" onSubmitEditing={() => { if (ready) void submit(); }} onChangeText={text => { setName(text); changed(); }} />
            ) : (
              <View style={{ gap: 6 }}>
                <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '500' }}>Imagem da marca</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, backgroundColor: colors.card }}>
                  {preview ? <TrademarkImage url={preview} label="Logotipo selecionado para a pesquisa" size={64} /> : null}
                  <View style={{ flex: 1, gap: 4 }}>
                    <QuietButton bare label={preview ? 'Trocar imagem' : 'Escolher imagem'} accessibilityLabel={preview ? 'Trocar a imagem da marca' : 'Escolher a imagem da marca: câmera, fotos ou arquivo'} onPress={() => void chooseLogo()} />
                    {preview ? <QuietButton bare label="Remover logotipo" onPress={() => { setFile(null); setUploadId(null); changed(); }} /> : null}
                  </View>
                </View>
                <Text style={small}>PNG, JPG ou WebP, até 5 MB. A WIPO compara o conteúdo visual por similaridade conceitual.</Text>
              </View>
            )}
            <ChoiceField label="Território de proteção" value={filters.country} options={countries} onChange={country => { setFilters(value => ({ ...value, country })); changed(); }} />
            <ChoiceField label="Situação" value={filters.situation} options={situations} onChange={next => { setFilters(value => ({ ...value, situation: trademarkSituation.parse(next) })); changed(); }} />
            <ChoiceField label="Classe Nice" value={filters.niceClass ? String(filters.niceClass) : ''} options={niceClasses} onChange={next => { setFilters(value => ({ ...value, niceClass: next ? Number(next) : null })); changed(); }} />
            {kind === 'name' ? <ChoiceField label="Correspondência" value={strategy} options={strategies} onChange={next => { if (isStrategy(next)) setStrategy(next); changed(); }} /> : null}
          </View>
          <PrimaryButton label="Pesquisar marcas" busyLabel={kind === 'logo' && file ? 'Enviando a imagem…' : 'Pesquisando…'} busy={busy} disabled={!ready || locked} onPress={() => void submit()} />
          {running ? <QuietButton label="Cancelar pesquisa" disabled={busy} onPress={() => void act(cancelTrademarkSearch)} /> : null}
          {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
          {search ? null : <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Pesquise pelo nome ou logotipo. Brasil e todos os status estão selecionados por padrão.</Text>}
        </View>
        {search ? <Results search={search} running={running} busy={busy} onMore={() => void act(nextTrademarkPage)} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** "Resultados", as the web's section: the count or the step, the rows, more pages, and the base's limits. */
function Results({ search, running, busy, onMore }: { search: TrademarkSearch; running: boolean; busy: boolean; onMore: () => void }) {
  const colors = useColors();
  const small = { color: colors.mutedForeground, fontSize: 12, lineHeight: 17 } as const;
  const count = `${search.results.length} obtidos${search.totalReported !== null ? ` de ${search.totalReported}` : ''}`;
  return (
    <View style={{ paddingTop: 20, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 8 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.foreground, fontSize: 15, fontWeight: '600' }}>Resultados</Text>
        <Text accessibilityLiveRegion="polite" style={small}>{running ? search.step : count}</Text>
      </View>
      {search.error ? (
        <View style={{ paddingHorizontal: 16, gap: 8 }}>
          <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{search.error}</AlertText>
          <QuietButton label="Tentar novamente" disabled={busy} onPress={onMore} />
        </View>
      ) : null}
      {!search.results.length && search.state === 'completed'
        ? <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingHorizontal: 16 }}>Nenhuma marca encontrada para estes critérios. Tente outro nome, imagem ou filtro.</Text>
        : running && !search.results.length
          ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 }}>
            <ActivityIndicator color={colors.brand} />
            <Text style={{ flex: 1, color: colors.mutedForeground, fontSize: 14 }}>{search.step}… Você pode sair e acompanhar pela Pesquisa.</Text>
          </View>
          : null}
      {search.results.map((result, index) => (
        <View key={result.id}>
          {index ? <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 68 }} /> : null}
          <TrademarkRow result={result} />
        </View>
      ))}
      {search.hasMore ? <View style={{ paddingHorizontal: 16 }}><QuietButton label={busy || running ? 'Consultando…' : 'Carregar mais resultados'} disabled={busy || running} onPress={onMore} /></View> : null}
      {search.state === 'cancelled' ? <Text style={{ color: colors.mutedForeground, fontSize: 14, paddingHorizontal: 16 }}>Pesquisa cancelada. Os resultados já obtidos foram preservados.</Text> : null}
      <Text style={{ ...small, paddingHorizontal: 16, paddingTop: 4 }}>A base pode ter lacunas e atrasos de atualização. Nenhum resultado não significa que a marca está disponível. Confira o registro no escritório de origem.</Text>
    </View>
  );
}

/** A found trademark, as the web's row: its image, the name, situation and owner; a tap opens the trademark. */
function TrademarkRow({ result }: { result: TrademarkSummary }) {
  const colors = useColors();
  const name = result.name || 'Marca sem nome informado';
  const facts = trademarkFacts(result);
  const vienna = result.viennaCodes.length ? `Viena ${result.viennaCodes.join(', ')}` : '';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[name, facts, vienna, result.owner].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/marca/[id]', params: { id: result.id } })}
      style={({ pressed }) => ({ minHeight: 64, flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <TrademarkImage url={result.representationUrl} label={`Representação da marca ${name}`} size={40} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={2} style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{name}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{facts}</Text>
        {vienna ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{vienna}</Text> : null}
        {result.owner ? <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{result.owner}</Text> : null}
      </View>
    </Pressable>
  );
}
