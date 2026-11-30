import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tokens } from '@k5/design-tokens';
import { money } from '@k5/contracts/honorarios';
import type { FeeQuote } from '@k5/contracts/honorarios-quotes';
import { Row } from '@/components/agenda/agenda-rows';
import { QuoteEditor } from '@/components/honorarios/quote-editor';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { listQuotes } from '@/lib/honorarios-quotes';
import { useColors } from '@/lib/theme';
import { NamedInput } from '@/components/named-input';
import { AlertText } from '@/components/alert-text';

/** Case- and accent-insensitive text for the title search, as the web's. */
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
const glyph = { ios: 'doc.text', android: 'description' } as const;

function QuoteRow({ quote }: { quote: FeeQuote }) {
  const colors = useColors();
  const billed = quote.billed.length;
  const detail = `${quote.pricing.terms.uf} · versão ${quote.version} · ${billed} ${billed === 1 ? 'componente com parcelas' : 'componentes com parcelas'}`;
  const amount = money(quote.pricing.totalCents);
  return (
    <Row lead={<View style={{ width: 52, alignItems: 'center' }}><Icon name={glyph} color={colors.mutedForeground} /></View>}
      title={quote.title} detail={detail} meta={amount} status="estimados" label={`${quote.title}, ${detail}, ${amount} estimados`}
      onPress={() => router.push({ pathname: '/proposta/[id]', params: { id: quote.id } })} />
  );
}

/**
 * Honorários' "Propostas", as the web's page on a phone: the member's own proposals with the title search, and
 * "Nova proposta", whose editor takes the screen's place. A row opens the proposal.
 */
export default function PropostasScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const [quotes, setQuotes] = useState<FeeQuote[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);
  // Honorários' "Nova proposta" arrives with `nova`; taken once, so coming back later shows the list.
  const { nova } = useLocalSearchParams<{ nova?: string }>();
  useEffect(() => {
    if (!nova) return;
    setEditing(true);
    router.setParams({ nova: undefined });
  }, [nova]);

  const load = useCallback(async () => {
    const mine = ++request.current;
    setError('');
    try {
      const found = await listQuotes();
      if (mine === request.current) setQuotes(found.items);
    } catch (cause) {
      if (mine === request.current) setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar.');
    }
  }, []);
  // Read again each time the screen comes back, so a revision or new installments already show.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const screen = <Stack.Screen options={{ title: 'Propostas' }} />;
  if (editing) {
    return (
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background }}>
        {screen}
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 24 + bottom }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <QuoteEditor seed={null} back={() => setEditing(false)}
            saved={quote => { setEditing(false); void load(); router.push({ pathname: '/proposta/[id]', params: { id: quote.id } }); }} />
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  const needle = fold(query.trim());
  const shown = quotes && needle ? quotes.filter(quote => fold(quote.title).includes(needle)) : quotes;
  const header = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.foreground, fontSize: 22, fontWeight: '600' }}>Propostas</Text>
        <Pressable accessibilityRole="button" onPress={() => setEditing(true)} hitSlop={8}
          style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: colors.brandInk, fontSize: 15, fontWeight: '500' }}>Nova proposta</Text>
        </Pressable>
      </View>
      <NamedInput name="Procurar aqui" placeholder="Procurar aqui" placeholderTextColor={colors.subtleForeground} value={query} onChangeText={setQuery}
        returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false}
        style={{ minHeight: 44, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.lg, paddingHorizontal: 14, fontSize: 16, color: colors.foreground, backgroundColor: colors.card }} />
      {error && quotes ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
    </View>
  );
  // Who can see the amounts is not a footnote to drop: say it once, quietly.
  const footer = <Text style={{ color: colors.mutedForeground, fontSize: 13, padding: 16 }}>Propostas são só suas. Gerar parcelas num caso deixa os valores visíveis para quem participa dele.</Text>;

  if (!shown) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {screen}
        {header}
        {error ? (
          <View style={{ padding: 16, gap: 16 }}>
            <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
            <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
          </View>
        ) : <ActivityIndicator accessibilityLabel="Carregando propostas" color={colors.brand} style={{ flex: 1 }} />}
      </View>
    );
  }

  return (
    <>
      {screen}
      <FlatList contentInsetAdjustmentBehavior="automatic"
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ paddingBottom: bottom }}
        data={shown}
        keyExtractor={item => item.id}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
        ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>
          {quotes?.length === 0 ? 'Nenhuma proposta cadastrada. Consulte as referências de PE e RS e defina a contratação.' : 'Nenhuma proposta com esse título.'}
        </Text>}
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 52 }} />}
        renderItem={({ item }) => <QuoteRow quote={item} />}
      />
    </>
  );
}
