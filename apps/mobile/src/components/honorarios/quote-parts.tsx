import { View } from 'react-native';
import { Text } from '@/components/text';
import { feeComponentKind, feeComponentKindLabels, feeDueLabels } from '@k5/contracts/honorarios-quotes';
import { ChoiceField } from '@/components/choice-field';
import { QuietButton } from '@/components/portal/portal-kit';
import { TextField } from '@/components/text-field';
import type { AllocationDraft, ComponentDraft } from '@/lib/quote-draft';
import { useColors } from '@/lib/theme';

const kindOptions = feeComponentKind.options.map(value => ({ value, label: feeComponentKindLabels[value] }));
const dueOptions = (['contract', 'success'] as const).map(value => ({ value, label: feeDueLabels[value] }));
const multiline = { minHeight: 80, textAlignVertical: 'top', paddingTop: 12 } as const;
const half = { flex: 1 } as const;

function amountLabel(kind: ComponentDraft['kind']) {
  return kind === 'hours' ? 'Valor por hora (R$)' : kind === 'monthly' ? 'Valor mensal (R$)' : 'Valor fixo (R$)';
}

/** One component of "Composição dos honorários": what it is, how it is priced, and when it is due. */
export function ComponentFields({ index, item, removable, editable, onChange, onRemove }: {
  index: number; item: ComponentDraft; removable: boolean; editable: boolean; onChange: (patch: Partial<ComponentDraft>) => void; onRemove: () => void;
}) {
  const colors = useColors();
  const n = index + 1;
  return (
    <View style={{ gap: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 15, fontWeight: '600' }}>Componente {n}</Text>
      <TextField label="Descrição" accessibilityLabel={`Componente ${n}: descrição`} value={item.label} onChangeText={label => onChange({ label })} maxLength={180} editable={editable} />
      <ChoiceField label="Modalidade" value={item.kind} options={kindOptions} onChange={value => { const kind = feeComponentKind.safeParse(value); if (kind.success) onChange({ kind: kind.data }); }} />
      {item.kind === 'percentage' ? (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={half}><TextField label="Base (R$)" accessibilityLabel={`Componente ${n}: base em reais`} value={item.base} onChangeText={base => onChange({ base })} placeholder="0,00" keyboardType="decimal-pad" editable={editable} /></View>
          <View style={half}><TextField label="Percentual (%)" accessibilityLabel={`Componente ${n}: percentual`} value={item.percent} onChangeText={percent => onChange({ percent })} keyboardType="decimal-pad" editable={editable} /></View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={half}><TextField label={amountLabel(item.kind)} accessibilityLabel={`Componente ${n}: ${amountLabel(item.kind)}`} value={item.amount} onChangeText={amount => onChange({ amount })} placeholder="0,00" keyboardType="decimal-pad" editable={editable} /></View>
          {item.kind !== 'fixed' ? (
            <View style={half}><TextField label={item.kind === 'hours' ? 'Horas' : 'Meses'} accessibilityLabel={`Componente ${n}: ${item.kind === 'hours' ? 'horas' : 'meses'}`} value={item.quantity}
              onChangeText={quantity => onChange({ quantity: item.kind === 'monthly' ? quantity.replace(/\D/g, '') : quantity })} keyboardType={item.kind === 'monthly' ? 'number-pad' : 'decimal-pad'} editable={editable} /></View>
          ) : null}
        </View>
      )}
      <ChoiceField label="Exigibilidade" value={item.due} options={dueOptions} onChange={value => onChange({ due: value === 'success' ? 'success' : 'contract' })} />
      <TextField label={item.due === 'success' ? 'Condição ou evento de êxito' : 'Condição ou evento de êxito (opcional)'} accessibilityLabel={`Componente ${n}: condição ou evento de êxito`}
        value={item.condition} onChangeText={condition => onChange({ condition })} maxLength={2000} multiline style={multiline} editable={editable} />
      <QuietButton bare label={`Remover componente ${n}`} disabled={!removable || !editable} onPress={onRemove} />
    </View>
  );
}

/** "Rateio previsto": who shares the fee and how much, only as planning. */
export function AllocationFields({ allocations, editable, onChange }: { allocations: AllocationDraft[]; editable: boolean; onChange: (next: AllocationDraft[]) => void }) {
  const colors = useColors();
  const set = (index: number, patch: Partial<AllocationDraft>) => onChange(allocations.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Rateio previsto</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Planejamento entre profissionais. Não transfere valores nem concede acesso à proposta.</Text>
      </View>
      {allocations.map((row, index) => (
        <View key={index} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 2 }}><TextField label={`Rateio ${index + 1}: profissional`} value={row.name} onChangeText={name => set(index, { name })} maxLength={180} editable={editable} /></View>
            <View style={half}><TextField label="Percentual" accessibilityLabel={`Rateio ${index + 1}: percentual`} value={row.percent} onChangeText={percent => set(index, { percent })} keyboardType="decimal-pad" editable={editable} /></View>
          </View>
          <QuietButton bare label={`Remover rateio ${index + 1}`} disabled={!editable} onPress={() => onChange(allocations.filter((_, at) => at !== index))} />
        </View>
      ))}
      <QuietButton label="Adicionar profissional" disabled={!editable || allocations.length >= 20} onPress={() => onChange([...allocations, { name: '', percent: '' }])} />
    </View>
  );
}
