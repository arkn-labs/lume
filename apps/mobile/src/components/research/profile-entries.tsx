import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { ChoiceField } from '@/components/choice-field';
import { Icon } from '@/components/icon';
import { NamedInput } from '@/components/named-input';
import { QuietButton } from '@/components/portal/portal-kit';
import type { DocumentedFact, PlainEntry } from '@/lib/research-profile';
import { useColors } from '@/lib/theme';

/** The web caps each list of the profile at 40 entries. */
const MAX_ENTRIES = 40;
const ENTRY_LENGTH = 1200;

function useEntryStyle() {
  const colors = useColors();
  return { minHeight: 48, flex: 1, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.md, paddingHorizontal: 14, fontSize: 16, color: colors.foreground, backgroundColor: colors.card } as const;
}

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <Icon name={{ ios: 'xmark', android: 'close' }} color={colors.mutedForeground} size={18} />
    </Pressable>
  );
}

/** A list of short texts of the profile (Fatos alegados, Lacunas), each with its remove button, and "Adicionar". */
export function TextRows({ title, values, onChange }: { title: string; values: PlainEntry[]; onChange: (values: PlainEntry[]) => void }) {
  const colors = useColors();
  const input = useEntryStyle();
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '500' }}>{title}</Text>
      {values.map((value, index) => (
        <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <NamedInput name={`${title} ${index + 1}`} value={value.text} maxLength={ENTRY_LENGTH} style={input} placeholderTextColor={colors.subtleForeground}
            onChangeText={text => onChange(values.map((item, i) => (i === index ? { ...item, text } : item)))} />
          <RemoveButton label={`Remover ${title.toLowerCase()} ${index + 1}`} onPress={() => onChange(values.filter((_, i) => i !== index))} />
        </View>
      ))}
      <QuietButton bare label="Adicionar" accessibilityLabel={`Adicionar em ${title}`} disabled={values.length >= MAX_ENTRIES} onPress={() => onChange([...values, { id: null, text: '' }])} />
    </View>
  );
}

/** "Fatos documentados": each fact with the case file that backs it. */
export function FactRows({ values, documents, onChange }: { values: DocumentedFact[]; documents: { id: string; name: string }[]; onChange: (values: DocumentedFact[]) => void }) {
  const colors = useColors();
  const input = useEntryStyle();
  const options = [{ value: '', label: 'Escolha um arquivo' }, ...documents.map(document => ({ value: document.id, label: document.name }))];
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '500' }}>Fatos documentados</Text>
      {values.map((fact, index) => (
        <View key={index} style={{ gap: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <NamedInput name={`Fato documentado ${index + 1}`} value={fact.text} maxLength={ENTRY_LENGTH} style={input}
              onChangeText={text => onChange(values.map((item, i) => (i === index ? { ...item, text } : item)))} />
            <RemoveButton label={`Remover fato documentado ${index + 1}`} onPress={() => onChange(values.filter((_, i) => i !== index))} />
          </View>
          <ChoiceField label={`Arquivo do fato ${index + 1}`} value={fact.documentIds[0] ?? ''} options={options}
            onChange={id => onChange(values.map((item, i) => (i === index ? { ...item, documentIds: id ? [id] : [], chunkIds: [] } : item)))} />
        </View>
      ))}
      {documents.length === 0 ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Nenhum arquivo pronto neste caso. Registre os fatos ainda sem documento como alegados.</Text> : null}
      <QuietButton bare label="Adicionar fato" disabled={values.length >= MAX_ENTRIES || documents.length === 0}
        onPress={() => onChange([...values, { id: null, text: '', documentIds: [], chunkIds: [] }])} />
    </View>
  );
}
