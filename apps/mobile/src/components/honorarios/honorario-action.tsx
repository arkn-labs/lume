import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/text';
import { amountInput, money, parseAmount, paymentMethod, paymentMethodLabels, receiveHonorarioInput, type HonorarioDetailView, type HonorarioInstallment, type HonorarioReceipt, type PaymentMethod } from '@k5/contracts/honorarios';
import { ChoiceField } from '@/components/choice-field';
import { ActionResult, QuietButton, useAction } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { newIdempotencyKey } from '@/lib/agenda';
import { civilDate, typedDate } from '@/lib/dates';
import { cancelHonorario, receiveHonorario, reverseReceipt } from '@/lib/honorarios';
import { useColors } from '@/lib/theme';

/** What the agreement's screen is doing instead of showing it: recording a receipt, undoing one, or cancelling. */
export type HonorarioAction = { kind: 'receive'; installment: HonorarioInstallment } | { kind: 'reverse'; receipt: HonorarioReceipt } | { kind: 'cancel' };

const methodOptions = paymentMethod.options.map(value => ({ value, label: paymentMethodLabels[value] }));
const multiline = { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 } as const;
const REASON_MIN = 3;

function copy(action: HonorarioAction) {
  switch (action.kind) {
    case 'receive': return { heading: `Recebimento da parcela ${action.installment.number}`, text: `Saldo da parcela: ${money(action.installment.pendingCents)}. Este registro é interno e não realiza uma cobrança.`, submit: 'Salvar recebimento' };
    case 'reverse': return { heading: 'Desfazer recebimento', text: `Corrija o registro de ${money(action.receipt.amountCents)}. O histórico será mantido. Esta ação não devolve dinheiro ao cliente.`, submit: 'Desfazer registro' };
    case 'cancel': return { heading: 'Cancelar honorário', text: 'Todas as parcelas deste honorário serão canceladas. O histórico será mantido.', submit: 'Confirmar cancelamento' };
  }
}

/**
 * The web's MutationForm: a receipt (amount within the balance, a date up to today, the method and a note), or the
 * reason to undo a receipt or cancel the agreement. The idempotency key follows the fields, so a retry of the same
 * fields reuses it.
 */
export function HonorarioActionForm({ action, agreementId, today, back, saved }: {
  action: HonorarioAction; agreementId: string; today: string; back: () => void; saved: (detail: HonorarioDetailView) => void;
}) {
  const colors = useColors();
  const { pending, error, run, setError } = useAction();
  const [amount, setAmount] = useState(action.kind === 'receive' ? amountInput(action.installment.pendingCents) : '');
  const [receivedOn, setReceivedOn] = useState(typedDate(today));
  const [method, setMethod] = useState<PaymentMethod>('pix');
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const text = copy(action);
  const change = <T,>(set: (value: T) => void) => (value: T) => { set(value); setKey(newIdempotencyKey()); setError(''); };

  async function submit() {
    if (action.kind === 'receive') {
      const day = civilDate(receivedOn);
      const input = { installmentId: action.installment.id, amountCents: parseAmount(amount) ?? 0, receivedOn: day ?? '', method, notes };
      if (!day || day > today || !receiveHonorarioInput.safeParse({ ...input, idempotencyKey: key }).success || input.amountCents > action.installment.pendingCents) {
        return setError('Informe um valor dentro do saldo e uma data válida até hoje.');
      }
      return void run(async () => saved(await receiveHonorario(input, key)));
    }
    if (reason.trim().length < REASON_MIN) return setError('Informe o motivo com pelo menos 3 caracteres.');
    await run(async () => saved(action.kind === 'reverse' ? await reverseReceipt(action.receipt.id, reason, key) : await cancelHonorario(agreementId, reason, key)));
  }

  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>{text.heading}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{text.text}</Text>
      </View>
      {action.kind === 'receive' ? (
        <>
          <TextField label="Valor recebido (R$)" value={amount} onChangeText={change(setAmount)} keyboardType="decimal-pad" editable={!pending} />
          <TextField label="Data do recebimento" value={receivedOn} onChangeText={change(setReceivedOn)} placeholder="dd/mm/aaaa" maxLength={10} keyboardType="numbers-and-punctuation" editable={!pending} />
          <ChoiceField label="Meio de recebimento" value={method} options={methodOptions} onChange={value => change(setMethod)(value as PaymentMethod)} />
          <TextField label="Observação do recebimento" value={notes} onChangeText={change(setNotes)} maxLength={2000} multiline style={multiline} editable={!pending} />
        </>
      ) : (
        <TextField label={action.kind === 'reverse' ? 'Motivo da correção' : 'Motivo do cancelamento'} value={reason} onChangeText={change(setReason)}
          maxLength={1000} multiline style={multiline} editable={!pending} autoFocus />
      )}
      <ActionResult error={error} notice="" />
      <PrimaryButton label={text.submit} busyLabel="Salvando…" busy={pending} onPress={() => void submit()} />
      <QuietButton label="Voltar" disabled={pending} onPress={back} />
    </View>
  );
}
