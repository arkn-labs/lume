import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tokens } from '@k5/design-tokens';
import { rankItems } from '@k5/contracts/composer-trigger';
import { useColors } from '@/lib/theme';

export type Option = { value: string; label: string };

/** A long list gets a search, as the web's pickers; a short one is read at a glance. */
const SEARCH_FROM = 8;

/**
 * A labelled field that opens its options in a sheet, the phone's stand-in for the web's selects.
 * The current choice reads in the field; a tap on an option chooses it and closes the sheet.
 */
export function ChoiceField({ label, value, options, onChange }: { label: string; value: string; options: Option[]; onChange: (value: string) => void }) {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const current = options.find(option => option.value === value)?.label ?? 'Vínculo anterior';
  const shown = useMemo(() => (query.trim() ? rankItems(options, query, { label: option => option.label }) : options), [options, query]);

  function choose(next: string) {
    onChange(next);
    setOpen(false);
    setQuery('');
  }

  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '500' }}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${current}`} accessibilityHint="Abre as opções" onPress={() => setOpen(true)}
        style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.md,
          paddingHorizontal: 14, backgroundColor: pressed ? colors.accent : colors.card })}>
        <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 16 }}>{current}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Fechar" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} />
        <View style={{ maxHeight: '70%', backgroundColor: colors.background, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 12, paddingBottom: bottom + 8 }}>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 16, fontWeight: '600', paddingHorizontal: 16, paddingBottom: 8 }}>{label}</Text>
          {options.length > SEARCH_FROM ? (
            <TextInput accessibilityLabel={`Buscar em ${label}`} placeholder="Buscar" placeholderTextColor={colors.subtleForeground} value={query} onChangeText={setQuery} autoCorrect={false}
              style={{ minHeight: 44, marginHorizontal: 16, marginBottom: 8, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.lg, paddingHorizontal: 14, fontSize: 16, color: colors.foreground, backgroundColor: colors.card }} />
          ) : null}
          <FlatList
            data={shown}
            keyExtractor={option => option.value || 'none'}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 15, padding: 16 }}>Nada com esse nome.</Text>}
            renderItem={({ item }) => {
              const selected = item.value === value;
              return (
                <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={() => choose(item.value)}
                  style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, backgroundColor: pressed || selected ? colors.accent : 'transparent' })}>
                  <Text numberOfLines={2} style={{ flex: 1, color: colors.foreground, fontSize: 16 }}>{item.label}</Text>
                  {selected ? <Text style={{ color: colors.brandInk, fontSize: 16 }}>✓</Text> : null}
                </Pressable>
              );
            }}
          />
        </View>
      </Modal>
    </View>
  );
}
