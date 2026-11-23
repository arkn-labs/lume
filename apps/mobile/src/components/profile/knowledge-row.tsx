import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import {
  KNOWLEDGE_MODE_HELP, KNOWLEDGE_MODE_LABEL, knowledgeMeta,
  type Knowledge, type KnowledgeEntry, type KnowledgeMode, type KnowledgeScope,
} from '@k5/contracts/agent-knowledge';
import { AlertText } from '@/components/alert-text';
import { Choices } from '@/components/choice-field';
import { QuietButton } from '@/components/portal/portal-kit';
import { ApiRequestError } from '@/lib/api';
import { changeKnowledgeMode, removeKnowledge } from '@/lib/knowledge';
import { useColors } from '@/lib/theme';

const modeOptions = (Object.keys(KNOWLEDGE_MODE_LABEL) as KnowledgeMode[]).map(value => ({ value, label: KNOWLEDGE_MODE_LABEL[value] }));

type Props = {
  entry: KnowledgeEntry;
  onSaved: (scope: KnowledgeScope, item: Knowledge) => void;
  onRemoved: (scope: KnowledgeScope, id: string) => void;
};

/** One document: its name and size, how the Lume reads it, and the way to take it out. A change applies to every copy of it. */
export function KnowledgeRow({ entry: { item, copies }, onSaved, onRemoved }: Props) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(call: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError('');
    try {
      await call();
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  const changeMode = (mode: KnowledgeMode) => {
    if (mode === item.mode) return;
    void run(async () => {
      for (const copy of copies) onSaved(copy.scope, await changeKnowledgeMode(copy.scope, copy.item, mode));
    }, 'Não foi possível salvar.');
  };

  const remove = () => void run(async () => {
    for (const copy of copies) {
      await removeKnowledge(copy.scope, copy.item.id);
      onRemoved(copy.scope, copy.item.id);
    }
  }, 'Não foi possível remover.');

  return (
    <View style={{ gap: 10, borderRadius: tokens.radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 16 }}>
      <View style={{ gap: 2 }}>
        <Text numberOfLines={2} style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{item.name}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{knowledgeMeta(item)}</Text>
      </View>
      <View pointerEvents={busy ? 'none' : 'auto'} style={{ gap: 6, opacity: busy ? 0.6 : 1 }}>
        <Choices label={`Como o Lume usa ${item.name}`} value={item.mode} options={modeOptions} onChange={changeMode} />
        <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>{KNOWLEDGE_MODE_HELP[item.mode]}</Text>
      </View>
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      <QuietButton bare label={busy ? 'Aguarde…' : 'Remover'} accessibilityLabel={`Remover ${item.name}`} disabled={busy} onPress={remove} />
    </View>
  );
}
