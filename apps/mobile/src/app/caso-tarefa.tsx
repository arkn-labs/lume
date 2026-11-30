import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertText } from '@/components/alert-text';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { newIdempotencyKey } from '@/lib/agenda';
import { ApiRequestError } from '@/lib/api';
import { createCaseTask } from '@/lib/cases';
import { civilDate } from '@/lib/dates';
import { useColors } from '@/lib/theme';

const TITLE_MIN = 2;
const TITLE_MAX = 180;
const NOTES_MAX = 4000;

/**
 * "Nova tarefa" or, with `prazo`, "Novo prazo" of a case: the web's dialog behind the "+" of Tarefas and Prazos. A
 * prazo is a task with a due day, so only there the date is required. The responsible person and the state stay on
 * the web: a new task starts open and without one.
 */
export default function CaseTaskScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { caso, prazo } = useLocalSearchParams<{ caso: string; prazo?: string }>();
  const dated = prazo === '1';
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [due, setDue] = useState('');
  const [key] = useState(newIdempotencyKey);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    const clean = title.trim();
    if (clean.length < TITLE_MIN) return setFailure(`Informe um título com pelo menos ${TITLE_MIN} caracteres.`);
    const typed = due.trim();
    if (dated && !typed) return setFailure('Informe o prazo.');
    const dueOn = typed ? civilDate(typed) : null;
    if (typed && !dueOn) return setFailure('Informe a data como dd/mm/aaaa.');
    setBusy(true);
    setFailure('');
    try {
      await createCaseTask(caso, { title: clean, notes: notes.trim(), dueOn }, key);
      // The case screen reads its tasks again when it comes back to the front.
      router.back();
    } catch (cause) {
      setFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível salvar a tarefa.');
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: dated ? 'Novo prazo' : 'Nova tarefa' }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 16 + bottom, gap: 18 }} keyboardShouldPersistTaps="handled">
        <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>Todos do caso podem colaborar. Conversas com o Lume ficam particulares.</Text>
        <TextField label="Título da tarefa" value={title} onChangeText={setTitle} maxLength={TITLE_MAX} autoFocus />
        <TextField label="Descrição da tarefa" value={notes} onChangeText={setNotes} maxLength={NOTES_MAX}
          multiline style={{ minHeight: 96, textAlignVertical: 'top', paddingTop: 12 }} />
        <TextField label={dated ? 'Prazo' : 'Prazo (opcional)'} value={due} onChangeText={setDue} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" maxLength={10} />
        {failure ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{failure}</AlertText> : null}
        <PrimaryButton label="Salvar tarefa" busyLabel="Salvando…" busy={busy} onPress={() => void submit()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
