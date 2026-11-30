import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CASE_NAME_MAX, CASE_NAME_MIN, type VaultCase } from '@k5/contracts/vault-case';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { listCases, saveCase } from '@/lib/cases';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

type Client = Record<keyof VaultCase['client'], string>;

const clientOf = (record?: VaultCase): Client => ({
  name: record?.client.name ?? '', document: record?.client.document ?? '', email: record?.client.email ?? '',
  phone: record?.client.phone ?? '', notes: record?.client.notes ?? '',
});

/** Blank fields go as null, as the web's form sends them, so clearing a field clears it on the server. */
const cleaned = (client: Client): VaultCase['client'] => ({
  name: client.name.trim() || null, document: client.document.trim() || null, email: client.email.trim() || null,
  phone: client.phone.trim() || null, notes: client.notes.trim() || null,
});

/**
 * "Novo caso" without an id, "Editar caso" with one: the name, what it is about and, folded, the client's
 * details, as the web's form.
 */
export default function CaseFormScreen() {
  const colors = useColors();
  // The modal reaches the foot of the screen on Android: the button stays above the phone's navigation bar.
  const { bottom } = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [record, setRecord] = useState<VaultCase | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [client, setClient] = useState<Client>(clientOf());
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);

  // Editing reads the case from the list, as the case screen does: there is no route for one case.
  useEffect(() => {
    if (!id) return;
    let live = true;
    listCases()
      .then(cases => {
        if (!live) return;
        const found = cases.find(item => item.id === id);
        if (!found) return setFailure('Este caso não existe mais ou você perdeu o acesso.');
        setRecord(found);
        setName(found.name);
        setDescription(found.description ?? '');
        setClient(clientOf(found));
        setAdvanced(Object.values(clientOf(found)).some(Boolean));
      })
      .catch(cause => { if (live) setFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível abrir o caso.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id, attempt]);

  async function submit() {
    if (id && !record) return;
    const clean = name.trim();
    if (clean.length < CASE_NAME_MIN) return setFailure(`Informe um nome de caso com pelo menos ${CASE_NAME_MIN} caracteres.`);
    setBusy(true);
    setFailure('');
    try {
      const fields = { name: clean, description: description.trim() || null, client: cleaned(client) };
      const saved = await saveCase(fields, record?.id);
      // A new case opens at once; an edited one goes back to its screen, which reloads.
      if (record) router.back();
      else router.replace({ pathname: '/casos/[id]', params: { id: saved.id } });
    } catch (cause) {
      setFailure(cause instanceof ApiRequestError ? cause.message : record ? 'Não foi possível salvar o caso.' : 'Não foi possível criar o caso.');
    } finally {
      setBusy(false);
    }
  }

  const title = <Stack.Screen options={{ title: id ? 'Editar caso' : 'Novo caso' }} />;
  if (loading) return <>{title}<ActivityIndicator accessibilityLabel="Abrindo o caso…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} /></>;
  // Without the case, saving would create a new one instead of editing it.
  if (id && !record) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {title}
        <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{failure || 'Não foi possível abrir o caso.'}</AlertText>
        <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => { setFailure(''); setLoading(true); setAttempt(value => value + 1); }} />
      </View>
    );
  }
  const field = (key: keyof Client, label: string, max: number, extra: object = {}) => (
    <TextField label={label} value={client[key]} maxLength={max} onChangeText={value => setClient(current => ({ ...current, [key]: value }))} {...extra} />
  );
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background }}>
      {title}
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 16 + bottom, gap: 18 }} keyboardShouldPersistTaps="handled">
        {!id ? <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>Um espaço para os arquivos, as páginas e o trabalho de um processo.</Text> : null}
        <TextField label="Título" value={name} onChangeText={setName} placeholder="Silva vs. Construtora Horizonte" maxLength={CASE_NAME_MAX} autoFocus={!id} />
        <TextField label="Descrição" value={description} onChangeText={setDescription} placeholder="Do que trata este caso." maxLength={4000}
          multiline style={{ minHeight: 96, textAlignVertical: 'top', paddingTop: 12 }} />
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: advanced }} onPress={() => setAdvanced(value => !value)}
          style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{advanced ? '▾' : '▸'} Dados do cliente (opcional)</Text>
        </Pressable>
        {advanced ? (
          <View style={{ gap: 14 }}>
            {field('name', 'Nome', 180)}
            {field('document', 'CPF ou CNPJ', 40, { keyboardType: 'numbers-and-punctuation' })}
            {field('email', 'E-mail', 200, { keyboardType: 'email-address', autoCapitalize: 'none', autoCorrect: false })}
            {field('phone', 'Telefone', 40, { keyboardType: 'phone-pad' })}
            {field('notes', 'Observações', 4000, { multiline: true, style: { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 } })}
          </View>
        ) : null}
        {failure ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{failure}</AlertText> : null}
        <PrimaryButton label={id ? 'Salvar caso' : 'Criar caso'} busyLabel={id ? 'Salvando…' : 'Criando…'} busy={busy} onPress={() => void submit()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
