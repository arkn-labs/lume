import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import {
  APPLIES_TO_LABEL, INSTRUCTION_CONTENT_MAX, INSTRUCTION_TITLE_MAX, instructionBudgetProblem,
  type AppliesTo, type Instruction, type InstructionScope,
} from '@k5/contracts/agent-instructions';
import { AlertText } from '@/components/alert-text';
import { ChoiceField } from '@/components/choice-field';
import { PrimaryButton } from '@/components/primary-button';
import { QuietButton } from '@/components/portal/portal-kit';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { createInstruction, deleteInstruction, updateInstruction } from '@/lib/instructions';
import { useColors } from '@/lib/theme';

export type FormResult = Instruction | 'deleted' | null;

const appliesOptions = (Object.keys(APPLIES_TO_LABEL) as AppliesTo[]).map(value => ({ value, label: APPLIES_TO_LABEL[value] }));

type Props = {
  scope: InstructionScope;
  rule?: Instruction;
  /** The other rules of the same scope, which share the budget with this one. */
  others: Instruction[];
  budget: number;
  placeholder: string;
  onDone: (result: FormResult) => void;
};

/** Creates a rule, or edits and deletes one, as the web's rule form. */
export function InstructionForm({ scope, rule, others, budget, placeholder, onDone }: Props) {
  const colors = useColors();
  const [title, setTitle] = useState(rule?.title ?? '');
  const [content, setContent] = useState(rule?.content ?? '');
  const [appliesTo, setAppliesTo] = useState<AppliesTo>(rule?.appliesTo ?? 'all');
  const [busy, setBusy] = useState<'' | 'save' | 'delete'>('');
  const [error, setError] = useState('');
  const enabled = rule?.enabled ?? true;
  const overBudget = instructionBudgetProblem(others, { content, enabled }, budget);

  async function run(kind: 'save' | 'delete', call: () => Promise<FormResult>, fallback: string) {
    setBusy(kind);
    setError('');
    try {
      onDone(await call());
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : fallback);
      setBusy('');
    }
  }

  const save = () => run('save', () => {
    const input = { title, content, appliesTo, enabled };
    return rule ? updateInstruction(scope, rule, input) : createInstruction(scope, input);
  }, 'Não foi possível salvar a regra.');

  function confirmDelete() {
    if (!rule) return;
    Alert.alert(`Excluir “${rule.title}”?`, 'O Lume deixa de seguir esta regra nas conversas e nos documentos.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => void run('delete', async () => { await deleteInstruction(scope, rule.id); return 'deleted'; }, 'Não foi possível excluir a regra.') },
    ]);
  }

  return (
    <View accessibilityLabel={rule ? `Editar ${rule.title}` : 'Nova regra'} style={{ gap: 16, borderRadius: tokens.radii.lg, backgroundColor: colors.muted, padding: 16 }}>
      <TextField label="Título" value={title} onChangeText={setTitle} maxLength={INSTRUCTION_TITLE_MAX} autoFocus placeholder="Endereçamento" />
      <View style={{ gap: 6 }}>
        <TextField label="Regra" value={content} onChangeText={setContent} maxLength={INSTRUCTION_CONTENT_MAX} multiline placeholder={placeholder}
          style={{ minHeight: 112, paddingVertical: 12, textAlignVertical: 'top' }} />
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{content.trim().length.toLocaleString('pt-BR')} de {INSTRUCTION_CONTENT_MAX.toLocaleString('pt-BR')} caracteres</Text>
      </View>
      <ChoiceField label="Vale para" value={appliesTo} options={appliesOptions} onChange={value => setAppliesTo(value as AppliesTo)} />
      {overBudget ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{overBudget}</AlertText> : null}
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      <View style={{ gap: 8 }}>
        <PrimaryButton label="Salvar" busyLabel="Salvando…" busy={busy === 'save'} disabled={Boolean(busy) || !title.trim() || !content.trim() || Boolean(overBudget)} onPress={() => void save()} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16 }}>
          <QuietButton bare label="Cancelar" disabled={Boolean(busy)} onPress={() => onDone(null)} />
          {rule ? <QuietButton bare label={busy === 'delete' ? 'Excluindo…' : 'Excluir'} accessibilityLabel={`Excluir ${rule.title}`} disabled={Boolean(busy)} onPress={confirmDelete} /> : null}
        </View>
      </View>
    </View>
  );
}
