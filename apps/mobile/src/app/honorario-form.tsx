import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createHonorarioInput, money, monthlySchedule, parseAmount, type HonorariosOptions } from '@k5/contracts/honorarios';
import { ChoiceField, type Option } from '@/components/choice-field';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { newIdempotencyKey } from '@/lib/agenda';
import { civilDate, typedDate } from '@/lib/dates';
import { createHonorario, honorariosOptions } from '@/lib/honorarios';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/** An installment as typed: the amount in reais and the due date as dd/mm/aaaa. */
type Draft = { amount: string; due: string };

/** The web's monthly split of the total from the first due date, in the form's own words. */
function schedule(total: string, count: string, first: string): Draft[] {
  const firstOn = civilDate(first);
  if (!firstOn) return [];
  return monthlySchedule(parseAmount(total) ?? 0, Number(count), firstOn).map(row => ({ amount: row.amount, due: typedDate(row.dueOn) }));
}

const multiline = { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 } as const;

/**
 * "Novo honorário", as the web's dialog: the client and the case, the description and notes, the total split month by
 * month into installments that can each be adjusted. The sum must match the total; the new agreement opens at once.
 */
export default function HonorarioFormScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const params = useLocalSearchParams<{ clientId?: string; caseId?: string }>();
  const [options, setOptions] = useState<HonorariosOptions | null>(null);
  const [loadFailure, setLoadFailure] = useState('');
  const [clientId, setClientId] = useState(params.clientId ?? '');
  const [caseId, setCaseId] = useState(params.caseId ?? '');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [total, setTotal] = useState('');
  const [count, setCount] = useState('1');
  const [first, setFirst] = useState('');
  const [installments, setInstallments] = useState<Draft[]>([]);
  const [key, setKey] = useState(newIdempotencyKey);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    honorariosOptions('create')
      .then(found => { if (live) setOptions(found); })
      .catch(cause => { if (live) setLoadFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível abrir o formulário.'); });
    return () => { live = false; };
  }, []);

  // Any change makes a new key, as the web's form: a retry of the same fields reuses it, so the server keeps one copy.
  const changed = () => { setKey(newIdempotencyKey()); setFailure(''); };
  function plan(next: { total?: string; count?: string; first?: string }) {
    const values = { total, count, first, ...next };
    setTotal(values.total); setCount(values.count); setFirst(values.first);
    setInstallments(schedule(values.total, values.count, values.first));
    changed();
  }
  function edit(index: number, field: keyof Draft, value: string) {
    setInstallments(rows => rows.map((row, number) => (number === index ? { ...row, [field]: value } : row)));
    changed();
  }

  const previewTotal = installments.reduce((sum, row) => sum + (parseAmount(row.amount) ?? 0), 0);

  async function submit() {
    if (!clientId) return setFailure('Selecione um cliente.');
    if (title.trim().length < 2) return setFailure('Informe a descrição.');
    const input = { clientId, caseId: caseId || null, title, notes, installments: installments.map(row => ({ amountCents: parseAmount(row.amount) ?? 0, dueOn: civilDate(row.due) ?? '' })) };
    const totalCents = parseAmount(total);
    if (!createHonorarioInput.safeParse({ ...input, idempotencyKey: key }).success || !totalCents || previewTotal !== totalCents) {
      return setFailure('Confira cliente, descrição, datas e valores. A soma das parcelas deve ser igual ao valor total.');
    }
    setBusy(true);
    setFailure('');
    try {
      const saved = await createHonorario(input, key);
      router.replace({ pathname: '/honorario/[id]', params: { id: saved.agreement.id } });
    } catch (cause) {
      setFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível falar com o Lume. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  const screen = <Stack.Screen options={{ title: 'Novo honorário' }} />;
  if (loadFailure) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {screen}
        <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{loadFailure}</AlertText>
      </View>
    );
  }
  if (!options) return <>{screen}<ActivityIndicator accessibilityLabel="Abrindo o formulário…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} /></>;

  const clientOptions: Option[] = [{ value: '', label: 'Selecione um cliente' }, ...options.clients.map(item => ({ value: item.id, label: item.name }))];
  const caseOptions: Option[] = [{ value: '', label: 'Nenhum caso' }, ...options.cases.map(item => ({ value: item.id, label: item.name }))];
  const hint = (text: string) => <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{text}</Text>;
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background }}>
      {screen}
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 16 + bottom, gap: 18 }} keyboardShouldPersistTaps="handled">
        {hint('Cadastre o valor combinado e confira cada parcela antes de salvar.')}
        <ChoiceField label="Cliente" value={clientId} options={clientOptions} onChange={value => { setClientId(value); changed(); }} />
        <View style={{ gap: 6 }}>
          <ChoiceField label="Caso (opcional)" value={caseId} options={caseOptions} onChange={value => { setCaseId(value); changed(); }} />
          {hint('Os participantes do caso poderão consultar estes honorários.')}
        </View>
        <TextField label="Descrição" value={title} onChangeText={value => { setTitle(value); changed(); }} maxLength={180} />
        <TextField label="Observações" value={notes} onChangeText={value => { setNotes(value); changed(); }} maxLength={4000} multiline style={multiline} />
        <TextField label="Valor total (R$)" value={total} onChangeText={value => plan({ total: value })} placeholder="0,00" keyboardType="decimal-pad" />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}><TextField label="Número de parcelas" value={count} onChangeText={value => plan({ count: value.replace(/\D/g, '') })} maxLength={3} keyboardType="number-pad" /></View>
          <View style={{ flex: 1 }}><TextField label="Primeiro vencimento" value={first} onChangeText={value => plan({ first: value })} placeholder="dd/mm/aaaa" maxLength={10} keyboardType="numbers-and-punctuation" /></View>
        </View>
        <View style={{ gap: 10 }}>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Parcelas</Text>
          {hint('Ajuste os valores e vencimentos abaixo. Alterar o total, a quantidade ou o primeiro vencimento refaz a divisão mensal.')}
          {installments.length ? (
            <>
              {installments.map((row, index) => (
                <View key={index} style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ flex: 1 }}><TextField label={`Parcela ${index + 1}: valor (R$)`} value={row.amount} onChangeText={value => edit(index, 'amount', value)} keyboardType="decimal-pad" /></View>
                  <View style={{ flex: 1 }}><TextField label={`Parcela ${index + 1}: vencimento`} value={row.due} onChangeText={value => edit(index, 'due', value)} placeholder="dd/mm/aaaa" maxLength={10} keyboardType="numbers-and-punctuation" /></View>
                </View>
              ))}
              <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 15 }}>Total das parcelas: {money(previewTotal)}</Text>
            </>
          ) : hint('Preencha valor, quantidade e primeiro vencimento para conferir as parcelas.')}
        </View>
        {failure ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{failure}</AlertText> : null}
        <PrimaryButton label="Cadastrar honorário" busyLabel="Cadastrando…" busy={busy} disabled={!installments.length} onPress={() => void submit()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
