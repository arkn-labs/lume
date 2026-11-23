import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { MEMORY_ENTRY_MAX, memoryEntryProblem, type MemoryEntry, type WorkingMemoryView } from '@k5/contracts/memory-entries';
import { AlertText } from '@/components/alert-text';
import { NamedInput } from '@/components/named-input';
import { QuietButton } from '@/components/portal/portal-kit';
import { ApiRequestError } from '@/lib/api';
import { deleteNote, saveNote } from '@/lib/memory';
import { useColors } from '@/lib/theme';

type Props = {
  entry: MemoryEntry;
  version: string;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onChanged: (view: WorkingMemoryView, message: string) => void;
};

/** One note of the Lume's memory: read it, correct it in place, or erase it after a confirmation, as on the web. */
export function MemoryNote({ entry, version, editing, onEdit, onCancel, onChanged }: Props) {
  const colors = useColors();
  const [text, setText] = useState(entry.text);
  const [busy, setBusy] = useState<'' | 'save' | 'delete'>('');
  const [error, setError] = useState('');
  const problem = memoryEntryProblem(text);

  async function run(kind: 'save' | 'delete', call: () => Promise<WorkingMemoryView>, fallback: string, message: string) {
    setBusy(kind);
    setError('');
    try {
      onChanged(await call(), message);
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : fallback);
    } finally {
      setBusy('');
    }
  }

  const save = () => run('save', () => saveNote(entry.id, version, text), 'Não foi possível salvar a anotação.', 'Anotação salva.');

  function confirmDelete() {
    Alert.alert('Apagar esta anotação?', `“${entry.text}” deixa de valer nas próximas conversas. O que o Lume já concluiu sobre você não muda; para isso, apague toda a memória.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar anotação', style: 'destructive', onPress: () => void run('delete', () => deleteNote(entry.id, version), 'Não foi possível apagar a anotação.', 'Anotação apagada.') },
    ]);
  }

  if (editing) {
    return (
      <View style={{ gap: 8, padding: 12, borderRadius: tokens.radii.md, backgroundColor: colors.muted }}>
        <NamedInput name="Anotação" value={text} onChangeText={setText} maxLength={MEMORY_ENTRY_MAX} multiline autoFocus
          style={{ minHeight: 88, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.md, padding: 12, fontSize: 16, color: colors.foreground, backgroundColor: colors.card, textAlignVertical: 'top' }} />
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{text.trim().length.toLocaleString('pt-BR')} de {MEMORY_ENTRY_MAX.toLocaleString('pt-BR')} caracteres</Text>
        {text.trim() && problem ? <AlertText style={{ color: colors.destructive, fontSize: 13 }}>{problem}</AlertText> : null}
        {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <QuietButton bare label={busy === 'save' ? 'Salvando…' : 'Salvar'} disabled={Boolean(busy) || Boolean(problem) || text.trim() === entry.text} onPress={() => void save()} />
          <QuietButton bare label="Cancelar" disabled={Boolean(busy)} onPress={() => { setText(entry.text); setError(''); onCancel(); }} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 2, paddingHorizontal: 12, paddingVertical: 8 }}>
      <Text style={{ color: colors.foreground, fontSize: 16, lineHeight: 22 }}>{entry.text}</Text>
      <View style={{ flexDirection: 'row', gap: 16 }}>
        <QuietButton bare label="Editar" accessibilityLabel={`Editar anotação: ${entry.text}`} disabled={Boolean(busy)} onPress={() => { setText(entry.text); onEdit(); }} />
        <QuietButton bare label={busy === 'delete' ? 'Apagando…' : 'Apagar'} accessibilityLabel={`Apagar anotação: ${entry.text}`} disabled={Boolean(busy)} onPress={confirmDelete} />
      </View>
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
    </View>
  );
}
