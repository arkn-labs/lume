import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { brazilianStates, clientData, legalAreaLabels, legalAreas, stageLabels, type ClientStage, type CrmClient } from '@k5/contracts/crm-client';
import type { VaultCase } from '@k5/contracts/vault-case';
import { ChoiceField, MultiChoiceField, type Option } from '@/components/choice-field';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { newIdempotencyKey } from '@/lib/agenda';
import { listCases } from '@/lib/cases';
import { createClient, getClient, updateClient, type ClientInput } from '@/lib/clients';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

const NAME_MAX = 180;
const stages: Option[] = (Object.keys(stageLabels) as ClientStage[]).map(value => ({ value, label: stageLabels[value] }));
const areaOptions: Option[] = legalAreas.map(area => ({ value: area, label: legalAreaLabels[area] }));
const stateOptions: Option[] = [{ value: '', label: '—' }, ...brazilianStates.map(uf => ({ value: uf, label: uf }))];

type Form = {
  name: string; email: string; phone: string; stage: ClientStage; legalAreas: string[];
  addressLine: string; city: string; state: string; postalCode: string; caseIds: string[]; notes: string;
};

const formOf = (client?: CrmClient): Form => ({
  name: client?.name ?? '', email: client?.email ?? '', phone: client?.phone ?? '', stage: client?.stage ?? 'prospect', legalAreas: client?.legalAreas ?? [],
  addressLine: client?.addressLine ?? '', city: client?.city ?? '', state: client?.state ?? '', postalCode: client?.postalCode ?? '',
  caseIds: client?.caseIds ?? [], notes: client?.notes ?? '',
});

/** What each field must be, in the words of the web's form, for the first one the shared schema refuses. */
const fieldProblems: Partial<Record<keyof Form, string>> = {
  name: 'Informe um nome com pelo menos 2 caracteres.',
  email: 'Informe um e-mail válido.',
  postalCode: 'Informe o CEP com 8 dígitos.',
};

/** Blank fields go as null, as the web's form sends them, so clearing a field clears it on the server. */
function payloadOf(form: Form): ClientInput | string {
  const text = (value: string) => value.trim() || null;
  const parsed = clientData.safeParse({
    name: form.name.trim(), email: text(form.email), phone: text(form.phone), notes: form.notes.trim(), stage: form.stage,
    caseIds: form.caseIds, legalAreas: form.legalAreas, addressLine: text(form.addressLine), city: text(form.city),
    state: form.state || null, postalCode: text(form.postalCode),
  });
  if (parsed.success) return parsed.data;
  const field = parsed.error.issues[0]?.path[0] as keyof Form | undefined;
  return (field && fieldProblems[field]) || 'Confira os campos e tente novamente.';
}

/** The cases the form offers, with a linked one kept when the Cofre list no longer has it, as the web's checkboxes. */
function caseOptions(cases: VaultCase[], linked: string[]): Option[] {
  const kept = linked.filter(id => !cases.some(item => item.id === id)).map(id => ({ value: id, label: 'Caso vinculado' }));
  return [...kept, ...cases.map(item => ({ value: item.id, label: item.name }))];
}

/**
 * "Novo cliente" without an id, "Editar cliente" with one: the web's form, with the areas, the state and the cases
 * of the Cofre chosen in sheets. A new client opens at once; an edited one goes back to its screen, which reloads.
 */
export default function ClientFormScreen() {
  const colors = useColors();
  // The modal reaches the foot of the screen on Android: the button stays above the phone's navigation bar.
  const { bottom } = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [client, setClient] = useState<CrmClient | null>(null);
  const [cases, setCases] = useState<VaultCase[] | null>(null);
  const [form, setForm] = useState<Form>(formOf);
  const [key, setKey] = useState(newIdempotencyKey);
  const [loadFailure, setLoadFailure] = useState('');
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([listCases(), id ? getClient(id) : Promise.resolve(null)])
      .then(([found, record]) => {
        if (!live) return;
        setCases(found);
        if (record) { setClient(record); setForm(formOf(record)); }
      })
      .catch(cause => { if (live) setLoadFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível abrir o formulário.'); });
    return () => { live = false; };
  }, [id]);

  // Any change makes a new key, as the web's form: a retry of the same fields reuses it, so the server keeps one copy.
  function set<K extends keyof Form>(field: K, value: Form[K]) {
    setForm(current => ({ ...current, [field]: value }));
    setKey(newIdempotencyKey());
  }

  async function submit() {
    const payload = payloadOf(form);
    if (typeof payload === 'string') return setFailure(payload);
    setBusy(true);
    setFailure('');
    try {
      if (client) {
        await updateClient(client, payload, key);
        router.back();
      } else {
        const saved = await createClient(payload, key);
        router.replace({ pathname: '/cliente/[id]', params: { id: saved.id } });
      }
    } catch (cause) {
      setFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível salvar. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  const title = <Stack.Screen options={{ title: id ? 'Editar cliente' : 'Novo cliente' }} />;
  if (loadFailure) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {title}
        <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{loadFailure}</AlertText>
      </View>
    );
  }
  if (!cases || (id && !client)) return <>{title}<ActivityIndicator accessibilityLabel="Abrindo o formulário…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} /></>;
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background }}>
      {title}
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 16 + bottom, gap: 18 }} keyboardShouldPersistTaps="handled">
        <TextField label="Nome" value={form.name} onChangeText={value => set('name', value)} maxLength={NAME_MAX} autoFocus={!id} />
        <TextField label="E-mail" value={form.email} onChangeText={value => set('email', value)} maxLength={200} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
        <TextField label="Telefone" value={form.phone} onChangeText={value => set('phone', value)} maxLength={40} keyboardType="phone-pad" autoComplete="tel" />
        <ChoiceField label="Relacionamento" value={form.stage} options={stages} onChange={value => set('stage', value as ClientStage)} />
        <MultiChoiceField label="Áreas jurídicas" values={form.legalAreas} options={areaOptions} empty="Selecione as áreas" onChange={value => set('legalAreas', value)} />
        <TextField label="Endereço (opcional)" value={form.addressLine} onChangeText={value => set('addressLine', value)} maxLength={240} placeholder="Rua, número, complemento e bairro" autoComplete="street-address" />
        <TextField label="Cidade" value={form.city} onChangeText={value => set('city', value)} maxLength={120} />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}><ChoiceField label="UF" value={form.state} options={stateOptions} onChange={value => set('state', value)} /></View>
          <View style={{ flex: 1 }}><TextField label="CEP" value={form.postalCode} onChangeText={value => set('postalCode', value)} maxLength={9} placeholder="00000-000" keyboardType="number-pad" autoComplete="postal-code" /></View>
        </View>
        {cases.length || form.caseIds.length
          ? <MultiChoiceField label="Casos do Cofre" values={form.caseIds} options={caseOptions(cases, form.caseIds)} empty="Nenhum caso" onChange={value => set('caseIds', value)} />
          : <View style={{ gap: 6 }}>
            <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '500' }}>Casos do Cofre</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Nenhum caso cadastrado no Cofre.</Text>
          </View>}
        <TextField label="Observações" value={form.notes} onChangeText={value => set('notes', value)} maxLength={8000}
          multiline style={{ minHeight: 96, textAlignVertical: 'top', paddingTop: 12 }} />
        {failure ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{failure}</AlertText> : null}
        <PrimaryButton label="Salvar" busyLabel="Salvando…" busy={busy} onPress={() => void submit()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
