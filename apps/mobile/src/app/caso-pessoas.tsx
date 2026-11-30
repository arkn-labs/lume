import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CollaborationOverview, CollaborationPerson } from '@k5/contracts/office/display';
import { PersonAvatar } from '@/components/person-avatar';
import { ActionResult, QuietButton } from '@/components/portal/portal-kit';
import { ApiRequestError } from '@/lib/api';
import { caseCandidates, casePersonRows, type CasePersonRow } from '@/lib/case-people';
import { casePeople, setCaseParticipant } from '@/lib/cases';
import { useColors } from '@/lib/theme';

const failureOf = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);

/**
 * The web's "Compartilhar caso": who works on the case, chosen by its owner among their associates. An associate
 * can only leave. The client's portal is managed from the client's own screen.
 */
export default function CasePeopleScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { caso, nome } = useLocalSearchParams<{ caso: string; nome?: string }>();
  const [data, setData] = useState<CollaborationOverview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await casePeople(caso));
      setError('');
    } catch (cause) {
      setError(failureOf(cause, 'Não foi possível carregar quem participa do caso.'));
    }
  }, [caso]);
  useEffect(() => { void load(); }, [load]);

  /**
   * Runs one change; true when it went through. With `reload`, the list is read again before the notice shows, so a
   * row never offers the change that was just made.
   */
  async function change(person: CollaborationPerson, add: boolean, done: string, reload = true) {
    setBusy(person.id);
    setError('');
    setNotice('');
    try {
      await setCaseParticipant(caso, person.id, add);
    } catch (cause) {
      setError(failureOf(cause, 'Não foi possível concluir.'));
      setBusy(null);
      return false;
    }
    if (reload) await load();
    setNotice(done);
    setBusy(null);
    return true;
  }

  function confirmRemoval(person: CasePersonRow) {
    Alert.alert(`Remover ${person.name} do caso?`, 'O acesso a este caso será revogado. As pastas privadas dessa pessoa no caso continuam guardadas e fora do alcance dos demais.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Remover', style: 'destructive', onPress: () => void change(person, false, `${person.name} saiu do caso.`) },
    ]);
  }

  function confirmLeaving(person: CasePersonRow) {
    Alert.alert('Sair deste caso?', 'Você deixa de ver o caso. Para voltar, o responsável precisa incluir você de novo.', [
      { text: 'Cancelar', style: 'cancel' },
      // The case is no longer the person's to see, so the app goes back to the list of cases instead of reading it again.
      { text: 'Sair do caso', style: 'destructive', onPress: () => void change(person, false, 'Você saiu do caso.', false).then(left => (left ? router.dismissTo('/casos') : undefined)) },
    ]);
  }

  function rowAction(person: CasePersonRow) {
    if (!data) return null;
    if (person.owner) return <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Responsável</Text>;
    if (data.isOwner) return <QuietButton bare label="Remover" accessibilityLabel={`Remover ${person.name} do caso`} disabled={busy !== null} onPress={() => confirmRemoval(person)} />;
    if (person.id === data.viewerId) return <QuietButton bare label="Sair do caso" disabled={busy !== null} onPress={() => confirmLeaving(person)} />;
    return null;
  }

  const person = (item: CollaborationPerson, suffix: string, action: React.ReactNode) => (
    <View key={item.id} style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <PersonAvatar name={item.name} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16 }}>{item.name}{suffix}</Text>
        <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 13 }}>{item.email}</Text>
      </View>
      {action}
    </View>
  );
  const heading = (text: string) => <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, fontWeight: '600' }}>{text}</Text>;
  const candidates = data ? caseCandidates(data) : [];
  const noCandidates = data?.associates.length ? 'Todos os seus associados já participam.' : 'Você ainda não tem associados. Convide em Escritório → Associados.';

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, paddingBottom: 16 + bottom, gap: 16 }}>
      <Stack.Screen options={{ title: 'Compartilhar caso' }} />
      {nome ? <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>{nome}</Text> : null}
      {!data && !error ? <ActivityIndicator accessibilityLabel="Carregando quem participa do caso…" color={colors.brand} style={{ alignSelf: 'flex-start' }} /> : null}
      <ActionResult error={error} notice={notice} />
      {!data && error ? <QuietButton label="Tentar novamente" onPress={() => void load()} /> : null}
      {data ? (
        <>
          <View style={{ gap: 4 }}>
            {heading('Participantes')}
            {casePersonRows(data).map(item => person(item, item.id === data.viewerId ? ' (você)' : '', rowAction(item)))}
          </View>
          {data.isOwner ? (
            <View style={{ gap: 4 }}>
              {heading('Adicionar entre seus associados')}
              {candidates.length
                ? candidates.map(item => person(item, '', <QuietButton bare label={busy === item.id ? 'Adicionando…' : 'Adicionar'} accessibilityLabel={`Adicionar ${item.name} ao caso`} disabled={busy !== null}
                  onPress={() => void change(item, true, 'Participante incluído no caso.')} />))
                : <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingVertical: 8 }}>{noCandidates}</Text>}
            </View>
          ) : null}
          <Text style={{ color: colors.mutedForeground, fontSize: 13, lineHeight: 19 }}>Conversas com o Lume, as páginas que você escreve com ele e a memória de cada pessoa continuam pessoais.</Text>
        </>
      ) : null}
    </ScrollView>
  );
}
