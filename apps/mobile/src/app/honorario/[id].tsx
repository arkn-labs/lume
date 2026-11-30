import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { localDate } from '@k5/contracts/agenda';
import { dateLabel, installmentStatusLabels, money, paymentMethodLabels, type HonorarioDetailView, type HonorarioInstallment } from '@k5/contracts/honorarios';
import { Fact } from '@/components/fact';
import { ChargeForm } from '@/components/honorarios/charge-form';
import { HonorarioActionForm, type HonorarioAction } from '@/components/honorarios/honorario-action';
import { PricingSummary } from '@/components/honorarios/pricing-summary';
import { dateTime, QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { getHonorario } from '@/lib/honorarios';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

function Section({ title, children }: { title: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: 4, paddingTop: 20 }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>{title}</Text>
      {children}
    </View>
  );
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={8} style={{ minHeight: 32, justifyContent: 'center' }}>
      <Text style={{ color: colors.brandInk, fontSize: 16, textDecorationLine: 'underline' }}>{label}</Text>
    </Pressable>
  );
}

/** What takes the screen's place: one of the agreement's forms, or an installment's charge. */
type ScreenAction = HonorarioAction | { kind: 'charge'; installment: HonorarioInstallment };

/**
 * An agreement as the web's dialog: the client and the case, the balances, the installments with "Registrar
 * recebimento" and "Cobrança", the receipts with "Desfazer registro", and the cancellation at the foot. Each action takes the
 * screen's place until it is saved or abandoned, as on the web.
 */
export default function HonorarioScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<HonorarioDetailView | null>(null);
  const [error, setError] = useState('');
  const [action, setAction] = useState<ScreenAction | null>(null);
  const [notice, setNotice] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      setDetail(await getHonorario(id));
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar o honorário.');
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function open(next: ScreenAction | null) {
    setAction(next);
    setNotice('');
    scroller.current?.scrollTo({ y: 0, animated: false });
  }

  const screen = <Stack.Screen options={{ title: detail?.agreement.title ?? 'Honorário' }} />;
  if (!detail) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {screen}
        {error ? <>
          <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
          <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
        </> : <ActivityIndicator accessibilityLabel="Carregando honorário…" color={colors.brand} />}
      </View>
    );
  }

  const { agreement, installments, receipts } = detail;
  const active = agreement.status === 'active';
  const cancelled = agreement.status === 'cancelled';
  const muted = (text: string) => <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{text}</Text>;
  const divider = { borderTopWidth: 1, borderTopColor: colors.border };
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background }}>
      {screen}
      <ScrollView contentInsetAdjustmentBehavior="automatic" ref={scroller} contentContainerStyle={{ padding: 16, paddingBottom: 24 + bottom }} keyboardShouldPersistTaps="handled"
        refreshControl={action ? undefined : <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{agreement.title}</Text>
        {muted(cancelled ? 'Honorário cancelado. O histórico permanece disponível.' : 'Parcelas e registros manuais de recebimento.')}
        {action?.kind === 'charge' ? (
          <View style={{ paddingTop: 20 }}>
            <ChargeForm key={action.installment.id} installmentId={action.installment.id} back={() => { open(null); void load(); }} />
          </View>
        ) : action ? (
          <View style={{ paddingTop: 20 }}>
            <HonorarioActionForm key={action.kind === 'receive' ? action.installment.id : action.kind === 'reverse' ? action.receipt.id : 'cancel'}
              action={action} agreementId={agreement.id} today={localDate(new Date())} back={() => open(null)}
              saved={next => { setDetail(next); open(null); setNotice('Honorário atualizado.'); }} />
          </View>
        ) : <>
          <View style={{ paddingTop: 12 }}>
            {agreement.canManage
              ? <Link label={agreement.clientName} onPress={() => router.push({ pathname: '/cliente/[id]', params: { id: agreement.clientId } })} />
              : <Text style={{ color: colors.foreground, fontSize: 16 }}>{agreement.clientName}</Text>}
            {agreement.caseId ? <Link label={agreement.caseName ?? 'Abrir caso'} onPress={() => router.push({ pathname: '/casos/[id]', params: { id: agreement.caseId! } })} /> : null}
            {agreement.notes ? <Text selectable style={{ color: colors.mutedForeground, fontSize: 15, paddingTop: 4 }}>{agreement.notes}</Text> : null}
          </View>
          {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 14, paddingTop: 12 }}>{notice}</Text> : null}
          <View style={{ paddingTop: 12 }}>
            <Fact label="Valor contratado" value={money(agreement.totalCents)} />
            <Fact label="Recebido" value={money(agreement.receivedCents)} />
            <Fact label={cancelled ? 'Valor cancelado' : 'A receber'} value={money(cancelled ? agreement.totalCents : agreement.pendingCents)} />
          </View>

          <Section title="Parcelas">
            {installments.map(row => (
              <View key={row.id} style={{ gap: 8, paddingVertical: 10 }}>
                <View style={{ gap: 2 }}>
                  <Text style={{ color: colors.foreground, fontSize: 16 }}>Parcela {row.number} de {row.installmentCount} · <Text style={{ fontVariant: ['tabular-nums'] }}>{money(row.amountCents)}</Text></Text>
                  {muted(`${dateLabel(row.dueOn)} · ${row.overdue ? 'Em atraso' : installmentStatusLabels[row.status]}${row.status === 'partial' ? ` · recebido ${money(row.receivedCents)}, saldo ${money(row.pendingCents)}` : ''}`)}
                </View>
                {row.canManage && row.pendingCents > 0 && active ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <QuietButton bare label="Cobrança" accessibilityLabel={`Preparar cobrança da parcela ${row.number}`} onPress={() => open({ kind: 'charge', installment: row })} />
                    <View style={{ flex: 1 }}><QuietButton label="Registrar recebimento" accessibilityLabel={`Registrar recebimento da parcela ${row.number}`} onPress={() => open({ kind: 'receive', installment: row })} /></View>
                  </View>
                ) : null}
              </View>
            ))}
          </Section>

          {agreement.pricing ? <PricingSummary pricing={agreement.pricing} /> : null}

          <Section title="Histórico de recebimentos">
            {receipts.length ? receipts.map(receipt => (
              <View key={receipt.id} style={{ gap: 4, paddingVertical: 10 }}>
                <Text style={{ color: colors.foreground, fontSize: 16 }}>{money(receipt.amountCents)} · {paymentMethodLabels[receipt.method]}</Text>
                {muted(`${dateLabel(receipt.receivedOn)} · Parcela ${installments.find(row => row.id === receipt.installmentId)?.number ?? '—'} · ${receipt.createdByName}`)}
                {receipt.notes ? <Text selectable style={{ color: colors.mutedForeground, fontSize: 14 }}>{receipt.notes}</Text> : null}
                {receipt.reversal ? <Text style={{ color: colors.foreground, fontSize: 14 }}>Registro desfeito por {receipt.reversal.createdByName} em {dateTime(receipt.reversal.createdAt)}. Motivo: {receipt.reversal.reason}</Text> : null}
                {agreement.canManage && !receipt.reversal && active
                  ? <QuietButton bare label="Desfazer registro" onPress={() => open({ kind: 'reverse', receipt })} /> : null}
              </View>
            )) : muted('Nenhum recebimento registrado.')}
          </Section>

          <View style={{ marginTop: 20, paddingTop: 16, gap: 6, ...divider }}>
            {cancelled ? <Text style={{ color: colors.foreground, fontSize: 15 }}>Cancelado em {agreement.cancelledAt ? dateTime(agreement.cancelledAt) : ''}. Motivo: {agreement.cancelReason}</Text>
              : agreement.canManage ? <>
                <Pressable accessibilityRole="button" accessibilityState={{ disabled: agreement.receivedCents > 0 }} disabled={agreement.receivedCents > 0} onPress={() => open({ kind: 'cancel' })}
                  hitSlop={4} style={({ pressed }) => ({ minHeight: 40, alignSelf: 'flex-start', justifyContent: 'center', opacity: agreement.receivedCents > 0 ? 0.45 : pressed ? 0.6 : 1 })}>
                  <Text style={{ color: colors.destructive, fontSize: 16 }}>Cancelar honorário</Text>
                </Pressable>
                {muted(agreement.receivedCents > 0 ? 'O cancelamento exige saldo recebido igual a zero. Se houver erro nos registros, desfaça-os primeiro.' : 'O cancelamento mantém o histórico e retira as parcelas dos valores a receber.')}
              </> : muted('Somente quem cadastrou pode alterar este honorário.')}
          </View>
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
