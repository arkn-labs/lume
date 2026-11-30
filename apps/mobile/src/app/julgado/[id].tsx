import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { copyResearchEmenta, judgmentDateLabel, materialStatusText, researchSourceMessage } from '@k5/contracts/research/display';
import { AlertText } from '@/components/alert-text';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { ResearchUnreleased } from '@/components/research/research-unreleased';
import { requestError } from '@/lib/checked-request';
import { getJudgment, requestMaterial, useResearchRelease, type Judgment } from '@/lib/research';
import { useColors } from '@/lib/theme';
import { useOnView } from '@/lib/use-on-view';

/** The web reads a material being fetched again every 3.5 s. */
const POLL_MS = 3500;
type MaterialKind = 'ementa' | 'full_text';

const httpsOnly = (value: string | null) => (value?.startsWith('https://') ? value : null);

/**
 * The reader of a judgment, as the web's: court, unit and date over the title, the case number, the ementa and the
 * inteiro teor, where they came from, and "Adicionar ao caso". Opened from a search, it reads the version that search pinned.
 */
export default function JudgmentScreen() {
  const released = useResearchRelease();
  const colors = useColors();
  if (released === null) return <ActivityIndicator accessibilityLabel="Abrindo o julgado…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} />;
  return released ? <JudgmentReader /> : <ResearchUnreleased />;
}

function JudgmentReader() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const onView = useOnView();
  const { id, busca } = useLocalSearchParams<{ id: string; busca?: string }>();
  const [judgment, setJudgment] = useState<Judgment | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [asked, setAsked] = useState<MaterialKind | null>(null);
  const [blocked, setBlocked] = useState(false);

  const load = useCallback(async () => {
    try {
      setJudgment(await getJudgment(id, busca));
      setError('');
      setBlocked(false);
    } catch (cause) {
      setError(requestError(cause));
      setBlocked(true);
    }
  }, [id, busca]);
  useEffect(() => { void load(); }, [load]);

  const fetching = judgment?.materials.some(item => ['fetching', 'processing'].includes(item.status) || (item.kind === asked && item.status === 'pending'));
  useEffect(() => {
    if (!fetching || blocked || !onView) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [fetching, blocked, onView, load]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function obtain(kind: MaterialKind) {
    setBusy(true);
    setError('');
    try {
      const result = await requestMaterial(id, kind, busca);
      setAsked(result.jobId ? kind : null);
      await load();
    } catch (cause) {
      setError(requestError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function copyEmenta() {
    if (!judgment?.snapshot) return;
    try {
      await Clipboard.setStringAsync(copyResearchEmenta(judgment.snapshot));
      setNotice('Ementa e citação da mesma versão copiadas.');
    } catch {
      setError('Não foi possível copiar. Selecione o texto no leitor.');
    }
  }

  const title = <Stack.Screen options={{ title: judgment?.title || 'Julgado' }} />;
  if (!judgment && !error) return <>{title}<ActivityIndicator accessibilityLabel="Carregando julgado…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} /></>;
  if (!judgment) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {title}
        <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
        <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
      </View>
    );
  }

  const source = httpsOnly(judgment.sourceUrl);
  const linkable = Boolean(judgment.ementaVersionId || judgment.fullTextVersionId);
  const small = { color: colors.mutedForeground, fontSize: 12, lineHeight: 17 } as const;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, paddingBottom: bottom + 32, gap: 20 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
      {title}
      <View style={{ gap: 6 }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{[judgment.tribunal, judgment.courtUnit, judgmentDateLabel(judgment.decisionDate)].filter(Boolean).join(' · ')}</Text>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{judgment.title || 'Julgado'}</Text>
        {judgment.caseNumber ? <Text selectable style={{ color: colors.mutedForeground, fontSize: 13, fontFamily: 'monospace' }}>Processo {judgment.caseNumber}</Text> : null}
        {busca ? <Text style={small}>{judgment.snapshot ? 'Leitura da versão fixada na pesquisa.' : 'Histórico legado sem snapshot completo; esta leitura usa o acervo atual.'}</Text> : null}
        {judgment.snapshot?.identity !== 'consistent' ? <Text style={small}>Identidade pendente de conferência.</Text> : null}
      </View>
      <View style={{ gap: 8 }}>
        {linkable ? <PrimaryButton label="Adicionar ao caso" busyLabel="Abrindo…" onPress={() => router.push({ pathname: '/pesquisa-vincular', params: { julgado: judgment.id, ...(busca ? { busca } : {}) } })} /> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          {judgment.snapshot?.ementa ? <QuietButton bare label="Copiar ementa com citação" onPress={() => void copyEmenta()} /> : null}
          {source ? <QuietButton bare label="Fonte oficial" accessibilityLabel="Fonte oficial, abre no navegador" onPress={() => void WebBrowser.openBrowserAsync(source)} /> : null}
        </View>
        {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 14 }}>{notice}</Text> : null}
      </View>
      <Material kind="ementa" judgment={judgment} busy={busy} onRequest={() => void obtain('ementa')} />
      <Material kind="full_text" judgment={judgment} busy={busy} onRequest={() => void obtain('full_text')} />
      <View style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
        <Text style={small}>Origem: {judgment.tribunal}. Consultado em {judgmentDateLabel(judgment.collectedAt)}.</Text>
        {judgment.sourceStatus === 'restricted' ? <Text style={small}>A fonte restringiu o acesso ao conteúdo.</Text> : null}
        {judgment.sourceStatus === 'unavailable' ? <Text style={small}>A fonte está indisponível neste momento.</Text> : null}
      </View>
    </ScrollView>
  );
}

/** One material, as the web's section: its state on the right, its text, and "Tentar obter" when it can be fetched again. */
function Material({ kind, judgment, busy, onRequest }: { kind: MaterialKind; judgment: Judgment; busy: boolean; onRequest: () => void }) {
  const colors = useColors();
  const material = judgment.materials.find(item => item.kind === kind);
  const fallback = kind === 'ementa' ? judgment.ementa : null;
  const text = material?.version?.textContent || material?.chunks.map(chunk => chunk.textContent).join('\n\n') || fallback;
  const status = material?.status ?? (fallback ? 'ready' : 'unavailable');
  const retry = !text && ['pending', 'failed'].includes(status);
  const name = kind === 'ementa' ? 'Ementa' : 'Inteiro teor';
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.foreground, fontSize: 17, fontWeight: '600' }}>{name}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{materialStatusText(status, kind)}</Text>
      </View>
      {text
        ? <Text selectable style={{ color: colors.foreground, fontSize: 16, lineHeight: 26, fontFamily: 'serif' }}>{text}</Text>
        : <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{materialStatusText(status, kind)}.</Text>}
      {material?.unavailableReason && !text ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{researchSourceMessage(material.unavailableReason)}</Text> : null}
      {retry ? <QuietButton label="Tentar obter" disabled={busy} onPress={onRequest} /> : null}
    </View>
  );
}
