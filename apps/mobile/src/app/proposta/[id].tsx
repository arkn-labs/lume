import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { money } from '@k5/contracts/honorarios';
import { feeUfLabels, type FeeQuote } from '@k5/contracts/honorarios-quotes';
import { Choices } from '@/components/choice-field';
import { PricingSummary } from '@/components/honorarios/pricing-summary';
import { QuoteBillForm } from '@/components/honorarios/quote-bill';
import { QuoteEditor } from '@/components/honorarios/quote-editor';
import { ActionResult, QuietButton, useAction } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { openWithAnotherApp } from '@/lib/case-files';
import { downloadProposal, getQuote, proposalMimeType, type ProposalFormat } from '@/lib/honorarios-quotes';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/** What takes the screen's place: the editor for a revision, or one component's installments. */
type ScreenAction = { kind: 'edit' } | { kind: 'bill'; index: number };
const busyLabels: Record<ProposalFormat, string> = { pdf: 'Gerando o PDF…', json: 'Baixando os dados…' };

/**
 * A proposal as the web's page: the state and version, the versions to read the older ones, the PDF and the data,
 * the pricing, and each component with its installments or the way to make them. "Revisar proposta" and the
 * installments take the screen's place until saved or abandoned, as on the web.
 */
export default function PropostaScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [quote, setQuote] = useState<FeeQuote | null>(null);
  const [error, setError] = useState('');
  const [action, setAction] = useState<ScreenAction | null>(null);
  const [notice, setNotice] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingVersion, setLoadingVersion] = useState(false);
  const [downloading, setDownloading] = useState<ProposalFormat | null>(null);
  const download = useAction();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);

  const load = useCallback(async (version?: number) => {
    setError('');
    try {
      setQuote(await getQuote(id, version));
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível abrir a proposta.');
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  async function refresh() {
    setRefreshing(true);
    await load(quote?.version);
    setRefreshing(false);
  }

  async function openVersion(version: number) {
    setNotice('');
    setLoadingVersion(true);
    await load(version);
    setLoadingVersion(false);
  }

  function open(next: ScreenAction | null) {
    setAction(next);
    setNotice('');
    scroller.current?.scrollTo({ y: 0, animated: false });
  }

  function saved(next: FeeQuote, message: string) {
    setQuote(next);
    open(null);
    setNotice(message);
  }

  const fetchProposal = (current: FeeQuote, format: ProposalFormat) => {
    setDownloading(format);
    void download.run(async () => {
      try { await openWithAnotherApp(await downloadProposal(current, format), proposalMimeType(format)); }
      finally { setDownloading(null); }
    });
  };

  const screen = <Stack.Screen options={{ title: 'Proposta' }} />;
  if (!quote) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {screen}
        {error ? <>
          <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
          <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
        </> : <ActivityIndicator accessibilityLabel="Carregando proposta…" color={colors.brand} />}
      </View>
    );
  }

  const latest = quote.version === quote.latestVersion;
  const versions = Array.from({ length: quote.latestVersion }, (_, index) => quote.latestVersion - index).map(version => ({ value: String(version), label: `Versão ${version}` }));
  const muted = (text: string) => <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{text}</Text>;
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background }}>
      {screen}
      <ScrollView contentInsetAdjustmentBehavior="automatic" ref={scroller} contentContainerStyle={{ padding: 16, paddingBottom: 24 + bottom, gap: 12 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        refreshControl={action ? undefined : <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
        {action?.kind === 'edit' ? (
          <QuoteEditor seed={quote} back={() => open(null)} saved={next => saved(next, `Proposta salva na versão ${next.version}.`)} />
        ) : action?.kind === 'bill' ? (
          <QuoteBillForm key={action.index} quote={quote} index={action.index} back={() => open(null)} saved={next => saved(next, 'Parcelas geradas.')} />
        ) : <>
          <View style={{ gap: 4 }}>
            {muted(`${feeUfLabels[quote.pricing.terms.uf]} · versão ${quote.version} de ${quote.latestVersion}`)}
            <Text accessibilityRole="header" selectable style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{quote.title}</Text>
          </View>
          {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
          {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 14 }}>{notice}</Text> : null}
          <QuietButton label="Revisar proposta" disabled={loadingVersion || quote.billed.length > 0 || !latest} onPress={() => open({ kind: 'edit' })} />
          {quote.latestVersion > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center' }}>
              <Choices label="Versões da proposta" value={String(quote.version)} options={versions} onChange={value => { if (Number(value) !== quote.version) void openVersion(Number(value)); }} />
            </ScrollView>
          ) : null}
          {loadingVersion ? <ActivityIndicator accessibilityLabel="Abrindo a versão…" color={colors.brand} /> : null}
          <View style={{ gap: 8 }}>
            <QuietButton label={downloading === 'pdf' ? busyLabels.pdf : 'Baixar proposta PDF'} disabled={download.pending} onPress={() => fetchProposal(quote, 'pdf')} />
            <QuietButton label={downloading === 'json' ? busyLabels.json : 'Baixar dados da proposta'} disabled={download.pending} onPress={() => fetchProposal(quote, 'json')} />
            <ActionResult error={download.error} notice="" />
          </View>
          {!latest ? muted('Versão histórica. Abra a versão atual para registrar contratação ou êxito.') : null}
          <PricingSummary pricing={quote.pricing} folded={false} />

          <View style={{ gap: 4, paddingTop: 20 }}>
            <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Componentes</Text>
            {quote.pricing.components.map((component, index) => {
              const billed = quote.billed.find(item => item.component === index);
              const due = quote.pricing.terms.components[index]?.due;
              return (
                <View key={index} style={{ gap: 6, paddingVertical: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
                    <Text style={{ flex: 1, color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{component.label}</Text>
                    <Text style={{ color: colors.foreground, fontSize: 15, fontVariant: ['tabular-nums'] }}>
                      {money(component.totalCents)}{component.due === 'success' ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}> estimados</Text> : null}
                    </Text>
                  </View>
                  {billed ? <>
                    {muted(`Parcelas geradas: ${money(billed.amountCents)}.`)}
                    <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/honorario/[id]', params: { id: billed.agreementId } })} hitSlop={8} style={{ minHeight: 32, justifyContent: 'center', alignSelf: 'flex-start' }}>
                      <Text style={{ color: colors.brandInk, fontSize: 16, textDecorationLine: 'underline' }}>Abrir recebimentos</Text>
                    </Pressable>
                  </> : latest ? (
                    <QuietButton bare label={due === 'success' ? 'Confirmar êxito e gerar parcelas' : 'Registrar contratação e gerar parcelas'} onPress={() => open({ kind: 'bill', index })} />
                  ) : null}
                </View>
              );
            })}
          </View>
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
