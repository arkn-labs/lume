import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AiNotice } from '@/components/chat/ai-notice';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { useAiNotice } from '@/lib/ai-notice';
import { ApiRequestError } from '@/lib/api';
import { interpretAgenda, newIdempotencyKey } from '@/lib/agenda';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

const MESSAGE_MIN = 2;
const MESSAGE_MAX = 4000;

/**
 * "Descrever ao Lume": the Lume prepares the task or the meeting, and the review opens in its place; nothing is saved before it.
 * The description goes to the AI providers, so the AI notice takes the form's place until accepted, as on the Lume tab.
 */
export default function DescribeScreen() {
  const { notice, check, accepted } = useAiNotice();
  return (
    <>
      <Stack.Screen options={{ title: 'Descrever ao Lume' }} />
      {notice.state === 'accepted' ? <DescribeForm /> : <AiNotice notice={notice} onRetry={check} onAccepted={accepted} />}
    </>
  );
}

function DescribeForm() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const [message, setMessage] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (message.trim().length < MESSAGE_MIN) return setFailure('Descreva o que você deseja organizar.');
    setBusy(true);
    setFailure('');
    try {
      const proposal = await interpretAgenda(message.trim(), key);
      router.replace({ pathname: '/agenda-form', params: { sugestao: proposal.id } });
    } catch (cause) {
      setFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível preparar a sugestão.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 16 + bottom, gap: 18 }} keyboardShouldPersistTaps="handled">
        <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>O Lume prepara a tarefa ou a reunião, e nada é salvo antes da sua revisão.</Text>
        <TextField label="O que você deseja organizar?" value={message} onChangeText={value => { setMessage(value); setKey(newIdempotencyKey()); }}
          maxLength={MESSAGE_MAX} autoFocus multiline placeholder="Ex.: reunião amanhã das 9h às 10h para revisar o contrato."
          style={{ minHeight: 112, textAlignVertical: 'top', paddingTop: 12 }} />
        {failure ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{failure}</AlertText> : null}
        <PrimaryButton label="Preparar sugestão" busyLabel="Preparando…" busy={busy} onPress={() => void submit()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
