import { useState } from 'react';
import { Switch, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { APPLIES_TO_LABEL, instructionBudgetProblem, type Instruction, type InstructionScope } from '@k5/contracts/agent-instructions';
import { AlertText } from '@/components/alert-text';
import { QuietButton } from '@/components/portal/portal-kit';
import { ApiRequestError } from '@/lib/api';
import { updateInstruction } from '@/lib/instructions';
import { useColors } from '@/lib/theme';

type Props = {
  scope: InstructionScope;
  rule: Instruction;
  others: Instruction[];
  budget: number;
  onEdit: () => void;
  onSaved: (rule: Instruction) => void;
};

/** One rule: what it says and where it applies, a switch to turn it on or off, and the way into editing it. */
export function InstructionRow({ scope, rule, others, budget, onEdit, onSaved }: Props) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function toggle(enabled: boolean) {
    const overBudget = instructionBudgetProblem(others, { content: rule.content, enabled }, budget);
    if (overBudget) { setError(overBudget); return; }
    setBusy(true);
    setError('');
    try {
      onSaved(await updateInstruction(scope, rule, { title: rule.title, content: rule.content, appliesTo: rule.appliesTo, enabled }));
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível alterar a regra.');
    } finally {
      setBusy(false);
    }
  }

  const meta = `${APPLIES_TO_LABEL[rule.appliesTo]} · ${rule.content.trim().length.toLocaleString('pt-BR')} caracteres${rule.enabled ? '' : ' · Desativada'}`;
  return (
    <View style={{ gap: 4, borderRadius: tokens.radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={{ flex: 1, color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{rule.title}</Text>
        <Switch accessibilityLabel={`${rule.enabled ? 'Desativar' : 'Ativar'} ${rule.title}`} value={rule.enabled} disabled={busy} onValueChange={value => void toggle(value)} />
      </View>
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{meta}</Text>
      <Text numberOfLines={2} style={{ color: rule.enabled ? colors.mutedForeground : colors.subtleForeground, fontSize: 15, lineHeight: 21 }}>{rule.content}</Text>
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      <QuietButton bare label="Editar" accessibilityLabel={`Editar ${rule.title}`} disabled={busy} onPress={onEdit} />
    </View>
  );
}
