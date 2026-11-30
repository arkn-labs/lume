import { Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { safeSourceUrl, trademarkFieldLabel, trademarkSituationLabel } from '@k5/contracts/research/trademarks';
import { AlertText } from '@/components/alert-text';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { ResearchUnreleased } from '@/components/research/research-unreleased';
import { TrademarkImage } from '@/components/research/trademark-image';
import { requestError } from '@/lib/checked-request';
import { useResearchRelease } from '@/lib/research';
import { getTrademark, type Trademark } from '@/lib/research-trademarks';
import { useColors } from '@/lib/theme';
import { useOnView } from '@/lib/use-on-view';

/** The web reads a record still being fetched every 3 s. */
const POLL_MS = 3000;
const IMAGE_SIZE = 88;
const timestamp = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

/**
 * A found trademark, as the web's /app/research/trademarks/[id]: its image, situation and office over the name, the
 * owner and the application, "Ver na WIPO" and the office of origin, then the WIPO record field by field.
 */
export default function TrademarkDetailScreen() {
  const released = useResearchRelease();
  const colors = useColors();
  if (released === null) return <ActivityIndicator accessibilityLabel="Abrindo a marca…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} />;
  return released ? <TrademarkReader /> : <ResearchUnreleased />;
}

function TrademarkReader() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const onView = useOnView();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<Trademark | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (retry = false) => {
    try {
      setDetail(await getTrademark(id, retry));
      setError('');
    } catch (cause) {
      setError(requestError(cause));
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  const pending = detail?.detailState === 'pending';
  useEffect(() => {
    if (!pending || !onView) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [pending, onView, load]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function retry() {
    setBusy(true);
    try { await load(true); } finally { setBusy(false); }
  }

  const name = detail ? detail.name || 'Marca sem nome informado' : 'Marca';
  const title = <Stack.Screen options={{ title: name }} />;
  if (!detail && !error) return <>{title}<ActivityIndicator accessibilityLabel="Carregando marca…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} /></>;
  if (!detail) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {title}
        <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
        <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
      </View>
    );
  }

  const wipo = safeSourceUrl(detail.source.url);
  const origin = safeSourceUrl(detail.source.originUrl);
  const small = { color: colors.mutedForeground, fontSize: 12, lineHeight: 17 } as const;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, paddingBottom: bottom + 32, gap: 20 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
      {title}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 16 }}>
        <TrademarkImage url={detail.representationUrl} label={`Representação da marca ${name}`} size={IMAGE_SIZE} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{[trademarkSituationLabel(detail.situation), detail.office].filter(Boolean).join(' · ')}</Text>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{name}</Text>
          {detail.owner ? <Text selectable style={{ color: colors.foreground, fontSize: 15 }}>{detail.owner}</Text> : null}
          {detail.applicationNumber ? <Text selectable style={{ color: colors.mutedForeground, fontSize: 13, fontFamily: 'monospace' }}>Pedido {detail.applicationNumber}</Text> : null}
        </View>
      </View>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          {wipo ? <QuietButton bare label="Ver na WIPO" accessibilityLabel="Ver na WIPO, abre no navegador" onPress={() => void WebBrowser.openBrowserAsync(wipo)} /> : null}
          {origin ? <QuietButton bare label="Escritório de origem" accessibilityLabel="Escritório de origem, abre no navegador" onPress={() => void WebBrowser.openBrowserAsync(origin)} /> : null}
        </View>
        <Text style={small}>Coletado em {timestamp.format(new Date(detail.source.capturedAt))}</Text>
      </View>
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      {pending ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <ActivityIndicator color={colors.brand} />
          <Text accessibilityLiveRegion="polite" style={{ flex: 1, color: colors.mutedForeground, fontSize: 14 }}>Obtendo detalhes na WIPO… Você pode sair e voltar a esta tela.</Text>
        </View>
      ) : null}
      {detail.detailError ? (
        <View style={{ gap: 8 }}>
          <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{detail.detailError}</AlertText>
          <QuietButton label="Tentar novamente" disabled={busy} onPress={() => void retry()} />
        </View>
      ) : null}
      {detail.fields.length ? (
        <View style={{ gap: 4 }}>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Registro</Text>
          {detail.fields.map((field, index) => (
            <View key={`${field.label}-${index}`} style={{ gap: 2, paddingVertical: 10, borderTopWidth: index ? 1 : 0, borderTopColor: colors.border }}>
              <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{trademarkFieldLabel(field.label)}</Text>
              <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 22 }}>{field.value}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <Text style={small}>Os dados refletem a coleta na WIPO. O status oficial pode ser diferente da categoria geral da base; confirme os campos e o registro no escritório de origem.</Text>
    </ScrollView>
  );
}
