import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertText } from '@/components/alert-text';
import { Markdown } from '@/components/markdown';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { getCasePage, type CasePage } from '@/lib/documents';
import { useColors } from '@/lib/theme';

/** A whole HTML page, which the web shows in an isolated frame; the app does not render HTML. */
const HTML_DOCUMENT = /^\s*<(!doctype|html)\b/i;

/**
 * A Lume document published to a case, to read: the web opens it at /app/vault/cases/<caso>/pages/<id>. Editing it,
 * its versions and its export stay on the web.
 */
export default function CasePageScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { id, caso } = useLocalSearchParams<{ id: string; caso: string }>();
  const [page, setPage] = useState<CasePage | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      setPage(await getCasePage(caso, id));
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível abrir o documento.');
    }
  }, [caso, id]);
  useEffect(() => { void load(); }, [load]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const screen = <Stack.Screen options={{ title: 'Documento' }} />;
  if (!page) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {screen}
        {error ? <>
          <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
          <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
        </> : <ActivityIndicator accessibilityLabel="Abrindo o documento…" color={colors.brand} />}
      </View>
    );
  }

  const muted = (text: string) => <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>{text}</Text>;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, paddingBottom: 24 + bottom, gap: 12 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
      {screen}
      <View style={{ gap: 4 }}>
        {muted(`Publicado no caso · versão ${page.version} · ${new Date(page.updatedAt).toLocaleDateString('pt-BR')}`)}
        <Text accessibilityRole="header" selectable style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{page.title}</Text>
        {muted('Quem tem acesso ao caso pode ler este documento. Para editar, abra o Lume na web.')}
      </View>
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      {HTML_DOCUMENT.test(page.content) ? muted('Esta página do Lume abre só na web, onde é mostrada em um quadro próprio.')
        : page.content.trim() ? <Markdown text={page.content} /> : muted('Este documento está vazio.')}
    </ScrollView>
  );
}
