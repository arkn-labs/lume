import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tokens } from '@k5/design-tokens';
import { artifactKindLabels, type ArtifactSummary } from '@k5/contracts/documents/artifacts';
import { Row } from '@/components/agenda/agenda-rows';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { listDocuments } from '@/lib/documents';
import { useColors } from '@/lib/theme';
import { NamedInput } from '@/components/named-input';
import { AlertText } from '@/components/alert-text';

/** How long the search waits after the last keystroke before asking the server. */
const SEARCH_DELAY_MS = 300;
const glyph = { ios: 'doc.richtext', android: 'article' } as const;

type Loaded = { items: ArtifactSummary[]; nextOffset: number | null };

function DocumentRow({ item }: { item: ArtifactSummary }) {
  const colors = useColors();
  const detail = `${artifactKindLabels[item.kind]} · versão ${item.version}`;
  const updated = new Date(item.updatedAt).toLocaleDateString('pt-BR');
  return (
    <Row lead={<View style={{ width: 52, alignItems: 'center' }}><Icon name={glyph} color={colors.mutedForeground} /></View>}
      title={item.title} detail={detail} meta={updated} label={`${item.title}, ${detail}, alterado em ${updated}`}
      onPress={() => router.push({ pathname: '/documento/[id]', params: { id: item.id } })} />
  );
}

/**
 * The person's Lume documents (minutas, cronologias and their own), as the web's Início lists them, with the
 * title search. They are private: publishing one to a case shares a copy, from the document's screen.
 */
export default function DocumentosScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState('');
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(false);
  const request = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setSearched(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    const mine = ++request.current;
    setError('');
    try {
      const page = await listDocuments(searched);
      if (mine === request.current) setLoaded({ items: page.artifacts, nextOffset: page.nextOffset ?? null });
    } catch (cause) {
      if (mine === request.current) setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar os documentos.');
    }
  }, [searched]);
  // Read again each time the screen comes back, so a restored version or a new title already shows.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function loadMore() {
    if (!loaded?.nextOffset || more) return;
    const mine = request.current;
    setMore(true);
    try {
      const page = await listDocuments(searched, loaded.nextOffset);
      if (mine === request.current) setLoaded(current => current && { items: [...current.items, ...page.artifacts], nextOffset: page.nextOffset ?? null });
    } catch (cause) {
      if (mine === request.current) setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar mais documentos.');
    } finally {
      setMore(false);
    }
  }

  const screen = <Stack.Screen options={{ title: 'Documentos do Lume' }} />;
  const header = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 12 }}>
      <NamedInput name="Procurar pelo título" placeholder="Procurar pelo título" placeholderTextColor={colors.subtleForeground} value={query} onChangeText={setQuery}
        returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false}
        style={{ minHeight: 44, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.lg, paddingHorizontal: 14, fontSize: 16, color: colors.foreground, backgroundColor: colors.card }} />
      {error && loaded ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
    </View>
  );

  if (!loaded) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {screen}
        {header}
        {error ? (
          <View style={{ padding: 16, gap: 16 }}>
            <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
            <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
          </View>
        ) : <ActivityIndicator accessibilityLabel="Carregando documentos" color={colors.brand} style={{ flex: 1 }} />}
      </View>
    );
  }

  return (
    <>
      {screen}
      <FlatList contentInsetAdjustmentBehavior="automatic"
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ paddingBottom: bottom }}
        data={loaded.items}
        keyExtractor={item => item.id}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.5}
        ListFooterComponent={more ? <ActivityIndicator accessibilityLabel="Carregando mais documentos" color={colors.brand} style={{ padding: 16 }} /> : undefined}
        ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>
          {searched ? 'Nenhum documento com esse título.' : 'Nenhum documento ainda. As minutas e cronologias que o Lume escrever aparecem aqui.'}
        </Text>}
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 52 }} />}
        renderItem={({ item }) => <DocumentRow item={item} />}
      />
    </>
  );
}
