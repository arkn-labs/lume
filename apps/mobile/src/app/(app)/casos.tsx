import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { rankItems } from '@k5/contracts/composer-trigger';
import type { VaultCase } from '@k5/contracts/vault-case';
import { CaseRow } from '@/components/cases/case-row';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { listCases } from '@/lib/cases';
import { useColors } from '@/lib/theme';
import { NamedInput } from '@/components/named-input';
import { AlertText } from '@/components/alert-text';

/** The office's cases, with a search that ignores accents and case, by name, client or description. */
export default function CasosTab() {
  const colors = useColors();
  const [cases, setCases] = useState<VaultCase[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');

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
      <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: 16, paddingHorizontal: 16 }}>
        <ActivityIndicator accessibilityLabel="Carregando casos…" color={colors.brand} style={{ flex: 1 }} />
      </View>
    );
  }
  if (!cases) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: 16, paddingHorizontal: 16, gap: 16 }}>
        <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
        <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
      </View>
    );
  }
  const empty = cases.length === 0 ? 'Nenhum caso no Cofre ainda.' : 'Nenhum caso com esse nome.';
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: 16 }}>
      <View style={{ paddingHorizontal: 16, paddingBottom: 8, gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="button" onPress={() => router.push('/documentos')} hitSlop={8}
            style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ color: colors.brandInk, fontSize: 15, fontWeight: '500' }}>Documentos do Lume</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => router.push('/caso-form')} hitSlop={8}
            style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ color: colors.brandInk, fontSize: 15, fontWeight: '500' }}>Novo caso</Text>
          </Pressable>
        </View>
        <NamedInput
          name="Buscar casos"
          placeholder="Buscar por caso ou cliente"
          placeholderTextColor={colors.subtleForeground}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          clearButtonMode="while-editing"
          autoCorrect={false}
          style={{ minHeight: 44, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.lg, paddingHorizontal: 14, fontSize: 16, color: colors.foreground, backgroundColor: colors.card }}
        />
      </View>
      <FlatList
        data={shown}
        keyExtractor={item => item.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
        ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>{empty}</Text>}
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 16 }} />}
        renderItem={({ item }) => <CaseRow item={item} />}
      />
    </View>
  );
}
