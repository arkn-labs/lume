import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { researchDayMonth, researchHistoryEntries, researchWhen, type ResearchHistoryEntry } from '@k5/contracts/research/display';
import { Row } from '@/components/agenda/agenda-rows';
import { AlertText } from '@/components/alert-text';
import { Icon } from '@/components/icon';
import { NewMenu } from '@/components/new-menu';
import { PrimaryButton } from '@/components/primary-button';
import { ResearchUnreleased } from '@/components/research/research-unreleased';
import { requestError } from '@/lib/checked-request';
import { SERVER_URL } from '@/lib/config';
import { researchHistory, useResearchRelease } from '@/lib/research';
import { useColors } from '@/lib/theme';

const icons = { jurisprudence: { ios: 'scalemass', android: 'balance' }, trademarks: { ios: 'magnifyingglass', android: 'search' } } as const;

/**
 * Pesquisa, as the web's /app/research: the person's jurisprudence and trademark searches, newest first, and "Novo"
 * for a jurisprudence search. A jurisprudence search reopens with its results; a trademark search opens on the web. The screen only opens where the server has released the module, as the web.
 */
export default function ResearchScreen() {
  const released = useResearchRelease();
  if (released === null) return <Waiting />;
  return released ? <ResearchHistory /> : <ResearchUnreleased />;
}

function Waiting() {
  const colors = useColors();
  return <ActivityIndicator accessibilityLabel="Abrindo a Pesquisa…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} />;
}

function ResearchHistory() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const [rows, setRows] = useState<ResearchHistoryEntry[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const { judgments, trademarks } = await researchHistory();
      setRows(researchHistoryEntries(judgments, trademarks));
      setError('');
    } catch (cause) {
      setError(requestError(cause));
    }
  }, []);
  // Read again on coming back from a search, so the new one is already on top.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  // The trademark reader comes with the Marcas story; until then a trademark search opens on the web, as there.
  const open = (row: ResearchHistoryEntry) => (row.kind === 'trademarks'
    ? void WebBrowser.openBrowserAsync(`${SERVER_URL}/app/research?mode=trademarks&search=${encodeURIComponent(row.id)}`)
    : router.push({ pathname: '/pesquisa-jurisprudencia', params: { busca: row.id } }));
  const header = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 4 }}>
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Jurisprudência e marcas</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.foreground, fontSize: 22, fontWeight: '600' }}>Pesquisa <Text style={{ color: colors.mutedForeground, fontSize: 13, fontWeight: '500' }}>Beta</Text></Text>
        <NewMenu items={[{ label: 'Jurisprudência', run: () => router.push('/pesquisa-jurisprudencia') }]} />
      </View>
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
    </View>
  );

  if (!rows) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {header}
        {error
          ? <View style={{ padding: 16 }}><PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} /></View>
          : <ActivityIndicator accessibilityLabel="Carregando pesquisas…" color={colors.brand} style={{ flex: 1 }} />}
      </View>
    );
  }

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: bottom + 16 }}
      data={rows}
      keyExtractor={row => `${row.kind}:${row.id}`}
      ListHeaderComponent={header}
      ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 15, paddingHorizontal: 16, paddingVertical: 8 }}>Nenhuma pesquisa ainda. Peça ao Lume ou comece por Novo.</Text>}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 52 }} />}
      renderItem={({ item }) => {
        const detail = item.kind === 'trademarks' ? `Marca · ${item.detail} · abre na web` : item.detail;
        const when = researchWhen(item.date);
        return (
          <Row lead={<View style={{ width: 52, alignItems: 'center' }}><Icon name={icons[item.kind]} color={colors.mutedForeground} /></View>}
            title={item.title} detail={detail} meta={researchDayMonth.format(item.date)} status={when}
            label={`${item.title}, ${detail}, ${researchDayMonth.format(item.date)}, ${when}`}
            onPress={() => open(item)} />
        );
      }}
    />
  );
}
