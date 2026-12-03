import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { Text } from '@/components/text';
import { rankItems } from '@k5/contracts/composer-trigger';
import type { VaultCase } from '@k5/contracts/vault-case';
import { CaseRow } from '@/components/cases/case-row';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { listCases } from '@/lib/cases';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';
import type { ItemView } from '@/lib/view-preference';
import { TAB_BAR_SCROLL } from '@/components/shell/glass-tabs';

/**
 * The Cofre's Casos tab: the office's cases. `query` is the page's "Procurar aqui", which ignores accents and case and
 * looks at the name, the client and the description. `view` draws them as the web's gray cards or as rows.
 */
export function CasesList({ query, view }: { query: string; view: ItemView }) {
  const colors = useColors();
  const [cases, setCases] = useState<VaultCase[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      setCases(await listCases());
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar os casos.');
    }
  }, []);
  // Read again each time the Cofre comes back, so a case just created or renamed is already in the list.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const shown = useMemo(() => rankItems(cases ?? [], query, {
    label: item => item.name,
    description: item => [item.client.name, item.description].filter(Boolean).join(' '),
  }), [cases, query]);

  if (!cases && !error) {
    return (
      <View style={{ flex: 1, paddingHorizontal: 16 }}>
        <ActivityIndicator accessibilityLabel="Carregando casos…" color={colors.brand} style={{ flex: 1 }} />
      </View>
    );
  }
  if (!cases) {
    return (
      <View style={{ flex: 1, paddingHorizontal: 16, gap: 16 }}>
        <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
        <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
      </View>
    );
  }
  const empty = cases.length === 0 ? 'Nenhum caso no Cofre ainda.' : 'Nenhum caso com esse nome.';
  return (
    <View style={{ flex: 1 }}>
      <FlatList {...TAB_BAR_SCROLL}
        data={shown}
        keyExtractor={item => item.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
        ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>{empty}</Text>}
        contentContainerStyle={view === 'grid' ? { paddingTop: 16, paddingBottom: 32 } : undefined}
        ItemSeparatorComponent={() => (view === 'grid' ? <View style={{ height: 12 }} /> : <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 16 }} />)}
        renderItem={({ item }) => <CaseRow item={item} tile={view === 'grid'} />}
      />
    </View>
  );
}
