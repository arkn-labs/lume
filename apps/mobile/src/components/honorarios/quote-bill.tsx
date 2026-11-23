import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/text';
import { parseAmount } from '@k5/contracts/honorarios';
import { billFeeQuoteInput, type FeeQuote } from '@k5/contracts/honorarios-quotes';
import { ActionResult, QuietButton, useAction } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { civilDate } from '@/lib/dates';
import { billQuote, type QuoteBilling } from '@/lib/honorarios-quotes';
import { newPortalKey } from '@/lib/portal';
import { useColors } from '@/lib/theme';

const multiline = { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 } as const;

/**
 * The web's "Registrar contratação" or "Confirmar êxito" of one component: the first due date, how many installments,
 * the benefit actually obtained when a success fee is a percentage, and the evidence. The same fields retried keep their
 * idempotency key, so the server makes the installments once.
 */
export function QuoteBillForm({ quote, index, back, saved }: { quote: FeeQuote; index: number; back: () => void; saved: (quote: FeeQuote) => void }) {
  const colors = useColors();
  const component = quote.pricing.terms.components[index];
  const realized = component.kind === 'percentage' && component.due === 'success';
  const { pending, error, run, setError } = useAction();
  const [first, setFirst] = useState('');
  const [count, setCount] = useState(String(component.kind === 'monthly' ? component.months : 1));
  const [base, setBase] = useState('');
  const [evidence, setEvidence] = useState('');
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const change = (set: (value: string) => void) => (value: string) => { set(value); setError(''); };

  async function submit() {
    const firstDueOn = civilDate(first);
    if (!firstDueOn) return setError('Informe o primeiro vencimento (dd/mm/aaaa).');
    const billing: QuoteBilling = { id: quote.id, version: quote.version, component: index, firstDueOn, count: Number(count), evidence: evidence.trim(), ...(realized ? { realizedBaseCents: parseAmount(base) ?? 0 } : {}) };
    if (!Number.isInteger(billing.count) || billing.count < 1 || billing.count > 120) return setError('Informe de 1 a 120 parcelas.');
    if (realized && !billing.realizedBaseCents) return setError('Informe o benefício efetivamente obtido.');
    if (billing.evidence.length < 5) return setError('Descreva a evidência da contratação ou do êxito, com pelo menos 5 caracteres.');
    const fingerprint = JSON.stringify(billing);
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: newPortalKey() };
    const key = attempt.current.key;
    if (!billFeeQuoteInput.safeParse({ ...billing, idempotencyKey: key }).success) return setError('Confira o vencimento, as parcelas e a evidência.');
    await run(async () => saved(await billQuote(billing, key)));
  }

  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>
          {component.due === 'success' ? 'Confirmar êxito e gerar parcelas' : 'Registrar contratação e gerar parcelas'}
        </Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{component.label}</Text>
        <Text selectable style={{ color: colors.foreground, fontSize: 15 }}>{component.condition || 'Registre a contratação aprovada antes de gerar valores a receber.'}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}><TextField label="Primeiro vencimento" value={first} onChangeText={change(setFirst)} placeholder="dd/mm/aaaa" maxLength={10} keyboardType="numbers-and-punctuation" editable={!pending} /></View>
        <View style={{ flex: 1 }}><TextField label="Parcelas" value={count} onChangeText={change(value => setCount(value.replace(/\D/g, '')))} maxLength={3} keyboardType="number-pad" editable={!pending} /></View>
      </View>
      {realized ? <TextField label="Benefício efetivamente obtido (R$)" value={base} onChangeText={change(setBase)} placeholder="0,00" keyboardType="decimal-pad" editable={!pending} /> : null}
      <TextField label="Evidência da contratação ou êxito" value={evidence} onChangeText={change(setEvidence)} maxLength={2000} multiline style={multiline} editable={!pending} />
      <ActionResult error={error} notice="" />
      <PrimaryButton label="Gerar parcelas deste componente" busyLabel="Gerando…" busy={pending} onPress={() => void submit()} />
      <QuietButton label="Voltar" disabled={pending} onPress={back} />
    </View>
  );
}
