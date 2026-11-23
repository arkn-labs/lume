import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Share, View } from 'react-native';
import { Text } from '@/components/text';
import { asaasPaymentLabel, type AsaasCharge, type AsaasPayment } from '@k5/contracts/asaas-charges';
import { dateLabel, money } from '@k5/contracts/honorarios';
import { Fact } from '@/components/fact';
import { ActionResult, QuietButton, useAction } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { newIdempotencyKey } from '@/lib/agenda';
import { ApiRequestError } from '@/lib/api';
import { civilDate, typedDate } from '@/lib/dates';
import { createAsaasCharge, getAsaasCharge, moveAsaasCharge } from '@/lib/honorarios-charges';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/**
 * The web's AsaasChargeSection: the installment's charge in the office's Asaas account, to issue, follow, confirm
 * after a lost answer or cancel. Connecting the account stays on the site; without one the section is not shown.
 */
export function AsaasChargeSection({ installmentId, changed }: { installmentId: string; changed: () => void }) {
  const colors = useColors();
  const action = useAction();
  const [charge, setCharge] = useState<AsaasCharge | null>(null);
  const [loadError, setLoadError] = useState('');
  const [dueOn, setDueOn] = useState('');
  const [taxId, setTaxId] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const attempt = useRef<{ input: string; key: string } | null>(null);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const value = await getAsaasCharge(installmentId);
      setCharge(value);
      setDueOn(current => current || typedDate(value.suggestedDueOn));
    } catch (cause) {
      setLoadError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar a cobrança do Asaas.');
    }
  }, [installmentId]);
  useEffect(() => { void load(); }, [load]);

  // A failure reloads the charge, as on the web: the answer may have changed it on Asaas anyway.
  const perform = (work: () => Promise<string>) => void action.run(work).then(done => { if (done) changed(); else void load(); });

  function create() {
    if (!charge) return;
    const day = civilDate(dueOn);
    if (!day || day < charge.today) return action.setError('Informe um vencimento válido, a partir de hoje.');
    perform(async () => {
      const input = { day, document: charge.needsDocument ? taxId : null };
      const fingerprint = JSON.stringify(input);
      if (attempt.current?.input !== fingerprint) attempt.current = { input: fingerprint, key: newIdempotencyKey() };
      const next = await createAsaasCharge(installmentId, day, input.document, attempt.current.key);
      setCharge(next); setTaxId('');
      return next.active?.state === 'open' ? 'Cobrança emitida no Asaas. Envie o link ao cliente.' : 'O Asaas ainda não confirmou a cobrança.';
    });
  }
  function move(operation: 'cancel' | 'confirm', payment: AsaasPayment) {
    perform(async () => {
      const next = await moveAsaasCharge(operation, installmentId, payment.id);
      setCharge(next); setConfirmCancel(false);
      if (operation === 'cancel') return 'Cobrança cancelada no Asaas.';
      return next.active?.state === 'open' ? 'Cobrança confirmada no Asaas.' : 'O Asaas não registrou a cobrança. Emita uma nova, se quiser.';
    });
  }

  if (charge && !charge.connection) return null;
  const muted = (text: string) => <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{text}</Text>;
  const heading = <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Cobrança pelo Asaas</Text>;
  const frame = { gap: 12, paddingVertical: 16, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border } as const;
  if (!charge) {
    return (
      <View style={frame}>
        {heading}
        {loadError ? <>
          <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{loadError}</AlertText>
          <QuietButton label="Tentar novamente" onPress={() => void load()} />
        </> : <ActivityIndicator accessibilityLabel="Carregando cobrança do Asaas…" color={colors.brand} />}
      </View>
    );
  }

  const active = charge.active;
  const past = charge.history.filter(payment => payment.id !== active?.id);
  const link = active?.state === 'open' ? active.invoiceUrl : null;
  return (
    <View style={frame}>
      {heading}
      {charge.connection?.environment === 'sandbox' ? muted('Conta de sandbox: as cobranças são de teste e não movimentam dinheiro.') : null}
      {active ? <>
        <View>
          <Fact label="Situação" value={asaasPaymentLabel(active)} />
          <Fact label="Valor" value={money(active.amountCents)} />
          <Fact label="Vencimento" value={dateLabel(active.dueOn)} />
        </View>
        {link ? <>
          <QuietButton label="Abrir fatura no Asaas" disabled={action.pending} onPress={() => void Linking.openURL(link).catch(() => action.setError('Não foi possível abrir a fatura.'))} />
          <QuietButton label="Compartilhar link de pagamento" disabled={action.pending}
            onPress={() => void Share.share({ message: link }).catch(() => action.setError('Não foi possível abrir o compartilhamento.'))} />
          <QuietButton bare label="Cancelar cobrança" disabled={action.pending} onPress={() => setConfirmCancel(value => !value)} />
          {confirmCancel ? (
            <View style={{ gap: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border }}>
              <Text style={{ color: colors.foreground, fontSize: 15 }}>A cobrança será removida do Asaas e o link deixará de aceitar pagamentos.</Text>
              <PrimaryButton label="Confirmar cancelamento" busyLabel="Cancelando…" busy={action.pending} onPress={() => move('cancel', active)} />
              <QuietButton label="Manter cobrança" disabled={action.pending} onPress={() => setConfirmCancel(false)} />
            </View>
          ) : null}
        </> : null}
        {active.state === 'creating' ? active.unconfirmed ? <>
          <Text style={{ color: colors.foreground, fontSize: 15 }}>O Asaas não respondeu quando a cobrança foi enviada. Confira antes de emitir outra.</Text>
          <PrimaryButton label="Conferir no Asaas" busyLabel="Conferindo…" busy={action.pending} onPress={() => move('confirm', active)} />
        </> : <QuietButton label="Atualizar situação" disabled={action.pending} onPress={() => void load()} /> : null}
      </> : charge.chargeable ? (
        <View style={{ gap: 12 }}>
          {muted(`O Asaas gera um link em que o cliente paga ${money(charge.pendingCents)} com PIX, boleto ou cartão. As tarifas seguem o plano da sua conta no Asaas.`)}
          <TextField label="Vencimento" value={dueOn} onChangeText={value => { setDueOn(value); action.setError(''); }} placeholder="dd/mm/aaaa" maxLength={10}
            keyboardType="numbers-and-punctuation" editable={!action.pending} />
          {charge.needsDocument ? <>
            <TextField label="CPF ou CNPJ do cliente" value={taxId} onChangeText={setTaxId} keyboardType="number-pad" autoComplete="off" maxLength={18} editable={!action.pending} />
            <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Usado só para cadastrar o cliente no Asaas. O Lume não guarda o número.</Text>
          </> : null}
          <PrimaryButton label="Emitir cobrança no Asaas" busyLabel="Emitindo…" busy={action.pending} disabled={charge.needsDocument && !taxId.trim()} onPress={create} />
        </View>
      ) : muted('Esta parcela foi quitada ou cancelada.')}
      {past.length ? (
        <View style={{ gap: 4 }}>
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Cobranças anteriores no Asaas</Text>
          {past.map(payment => (
            <Text key={payment.id} style={{ color: colors.foreground, fontSize: 14, paddingVertical: 6 }}>
              {asaasPaymentLabel(payment)} · {money(payment.amountCents)} · vencimento {dateLabel(payment.dueOn)}{payment.failure ? ` — ${payment.failure}` : ''}
            </Text>
          ))}
        </View>
      ) : null}
      <ActionResult error={action.error} notice={action.notice} />
    </View>
  );
}
