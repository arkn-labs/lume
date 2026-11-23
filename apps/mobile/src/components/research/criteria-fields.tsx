import { View } from 'react-native';
import { Text } from '@/components/text';
import { decisionTypeLabels } from '@k5/contracts/research/display';
import type { ResearchCriteria } from '@k5/contracts/research/jurisprudence';
import { ChoiceField, MultiChoiceField } from '@/components/choice-field';
import { TextField } from '@/components/text-field';
import type { researchCatalog } from '@/lib/research';
import { useColors } from '@/lib/theme';

export type Catalog = Awaited<ReturnType<typeof researchCatalog>>;
type Selectable = 'tribunals' | 'decisionTypes' | 'installations';

const periods = [
  { value: 'any', label: 'Qualquer data' }, { value: '1:month', label: 'Último mês' }, { value: '3:month', label: 'Últimos três meses' },
  { value: '1:year', label: 'Último ano' }, { value: '5:year', label: 'Últimos cinco anos' }, { value: 'range', label: 'Período personalizado' },
];
const orders = [{ value: 'relevance', label: 'Maior pertinência' }, { value: 'judgment_date', label: 'Mais recentes' }];

function periodOf(value: string): ResearchCriteria['period'] {
  const today = new Date().toISOString().slice(0, 10);
  if (value === 'any') return { kind: 'any' };
  if (value === 'range') return { kind: 'range', from: today, to: today };
  const [amount, unit] = value.split(':');
  return { kind: 'relative', amount: Number(amount) as 1 | 3 | 5, unit: unit === 'month' ? 'month' : 'year' };
}

/** "Critérios da pesquisa", as the web's: courts, kinds of decision and sources of the collection, the period and the order. */
export function CriteriaFields({ value, catalog, onChange }: { value: ResearchCriteria; catalog: Catalog | null; onChange: (value: ResearchCriteria) => void }) {
  const colors = useColors();
  const selected = (field: Selectable) => { const choice = value[field]; return choice.kind === 'selected' ? [...choice.values] as string[] : []; };
  const choose = (field: Selectable, values: string[]) => onChange({ ...value, [field]: values.length ? { kind: 'selected', values } : { kind: 'available' } });
  const period = value.period.kind === 'relative' ? `${value.period.amount}:${value.period.unit}` : value.period.kind;
  const range = value.period.kind === 'range' ? value.period : null;
  return (
    <View style={{ gap: 16 }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 15, fontWeight: '600' }}>Critérios da pesquisa</Text>
      {catalog ? <>
        <MultiChoiceField label="Tribunais" empty="Tribunais disponíveis" values={selected('tribunals')} options={catalog.tribunals.map(item => ({ value: item, label: item }))} onChange={values => choose('tribunals', values)} />
        <MultiChoiceField label="Tipo de decisão" empty="Todos os tipos" values={selected('decisionTypes')} options={catalog.decisionTypes.map(item => ({ value: item, label: decisionTypeLabels[item] }))} onChange={values => choose('decisionTypes', values)} />
        <MultiChoiceField label="Fontes do acervo" empty="Fontes disponíveis" values={selected('installations')} options={catalog.installations.map(item => ({ value: item.id, label: `${item.name} (${item.materials})` }))} onChange={values => choose('installations', values)} />
      </> : null}
      <ChoiceField label="Data do julgamento" value={period} options={periods} onChange={next => onChange({ ...value, period: periodOf(next) })} />
      {range ? (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}><TextField label="De (inclusive)" placeholder="AAAA-MM-DD" value={range.from} keyboardType="numbers-and-punctuation" maxLength={10} onChangeText={from => onChange({ ...value, period: { ...range, from } })} /></View>
          <View style={{ flex: 1 }}><TextField label="Até (inclusive)" placeholder="AAAA-MM-DD" value={range.to} keyboardType="numbers-and-punctuation" maxLength={10} onChangeText={to => onChange({ ...value, period: { ...range, to } })} /></View>
        </View>
      ) : null}
      <ChoiceField label="Ordem" value={value.order} options={orders} onChange={next => onChange({ ...value, order: next === 'judgment_date' ? 'judgment_date' : 'relevance' })} />
      {catalog ? (
        <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>
          {catalog.installations.map(item => `${item.tribunal}: última coleta ${item.lastCollectedAt ? new Date(item.lastCollectedAt).toLocaleDateString('pt-BR') : 'desconhecida'}`).join(' · ') || 'Nenhuma fonte apta disponível.'}
        </Text>
      ) : null}
    </View>
  );
}
