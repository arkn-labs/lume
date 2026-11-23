import { useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tokens } from '@k5/design-tokens';
import { rankItems } from '@k5/contracts/composer-trigger';
import { PrimaryButton } from '@/components/primary-button';
import { useColors } from '@/lib/theme';
import { NamedInput } from '@/components/named-input';

export type Option = { value: string; label: string };

/** A long list gets a search, as the web's pickers; a short one is read at a glance. */
const SEARCH_FROM = 8;

/**
 * The options in a sheet from the foot of the screen, with a search when the list is long. A single choice closes the
 * sheet on a tap; a multiple one ticks and unticks, and closes with "Concluído".
 */
export function OptionsSheet({ label, options, selected, multiple, open, onPick, onClose }: {
  label: string; options: Option[]; selected: (value: string) => boolean; multiple?: boolean; open: boolean; onPick: (value: string) => void; onClose: () => void;
}) {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const shown = useMemo(() => (query.trim() ? rankItems(options, query, { label: option => option.label }) : options), [options, query]);
  const close = () => { setQuery(''); onClose(); };

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
      {/* The search's keyboard would cover the sheet: the sheet rises above it. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      {/* TalkBack skips the backdrop, so it lands on the sheet's title; Android's back closes the sheet, VoiceOver keeps "Fechar". */}
      <Pressable accessibilityRole="button" accessibilityLabel="Fechar" importantForAccessibility="no" onPress={close} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} />
      <View style={{ maxHeight: '70%', backgroundColor: colors.background, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 12, paddingBottom: bottom + 8 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 16, fontWeight: '600', paddingHorizontal: 16, paddingBottom: 8 }}>{label}</Text>
        {options.length > SEARCH_FROM ? (
          <NamedInput name={`Buscar em ${label}`} placeholder="Buscar" placeholderTextColor={colors.subtleForeground} value={query} onChangeText={setQuery} autoCorrect={false}
            style={{ minHeight: 44, marginHorizontal: 16, marginBottom: 8, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.lg, paddingHorizontal: 14, fontSize: 16, color: colors.foreground, backgroundColor: colors.card }} />
        ) : null}
        <FlatList
          data={shown}
          keyExtractor={option => option.value || 'none'}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 15, padding: 16 }}>Nada com esse nome.</Text>}
          renderItem={({ item }) => {
            const chosen = selected(item.value);
            return (
              <Pressable accessibilityRole={multiple ? 'checkbox' : 'button'} accessibilityLabel={item.label} accessibilityState={multiple ? { checked: chosen } : { selected: chosen }}
                onPress={() => { onPick(item.value); if (!multiple) close(); }}
                style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, backgroundColor: pressed || (chosen && !multiple) ? colors.accent : 'transparent' })}>
                <Text numberOfLines={2} style={{ flex: 1, color: colors.foreground, fontSize: 16 }}>{item.label}</Text>
                {chosen ? <Text style={{ color: colors.brandInk, fontSize: 16 }}>✓</Text> : null}
              </Pressable>
            );
          }}
        />
        {multiple ? <View style={{ paddingHorizontal: 16, paddingTop: 8 }}><PrimaryButton label="Concluído" busyLabel="Concluído" onPress={close} /></View> : null}
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** A menu of actions in the same sheet, as the web's dropdown menus: a tap runs the action and closes it. */
export function MenuSheet({ label, open, items, onClose }: { label: string; open: boolean; items: { label: string; run: () => void }[]; onClose: () => void }) {
  const options = items.map((item, index) => ({ value: String(index), label: item.label }));
  return <OptionsSheet label={label} options={options} selected={() => false} open={open} onPick={value => items[Number(value)]?.run()} onClose={onClose} />;
}

/** The labelled box that shows the current choice and opens the sheet. */
function FieldBox({ label, summary, onPress }: { label: string; summary: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '500' }}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${summary}`} accessibilityHint="Abre as opções" onPress={onPress}
        style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.md,
          paddingHorizontal: 14, paddingVertical: 10, backgroundColor: pressed ? colors.accent : colors.card })}>
        <Text numberOfLines={2} style={{ flex: 1, color: colors.foreground, fontSize: 16 }}>{summary}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>▾</Text>
      </Pressable>
    </View>
  );
}

/**
 * A labelled field that opens its options in a sheet, the phone's stand-in for the web's selects.
 * The current choice reads in the field; a tap on an option chooses it and closes the sheet.
 */
export function ChoiceField({ label, value, options, onChange }: { label: string; value: string; options: Option[]; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const current = options.find(option => option.value === value)?.label ?? 'Vínculo anterior';
  return (
    <>
      <FieldBox label={label} summary={current} onPress={() => setOpen(true)} />
      <OptionsSheet label={label} options={options} selected={option => option === value} open={open} onPick={onChange} onClose={() => setOpen(false)} />
    </>
  );
}

/**
 * A select without a visible label, as the web's compact selects (Atividade's Pessoa and Período): the box names the
 * current choice and `label` is read aloud with it.
 */
export function SelectBox({ label, value, options, onChange }: { label: string; value: string; options: Option[]; onChange: (value: string) => void }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const current = options.find(option => option.value === value)?.label ?? '';
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${current}`} accessibilityHint="Abre as opções" onPress={() => setOpen(true)}
        style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.md,
          paddingHorizontal: 12, backgroundColor: pressed ? colors.accent : colors.card })}>
        <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 15 }}>{current}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>▾</Text>
      </Pressable>
      <OptionsSheet label={label} options={options} selected={option => option === value} open={open} onPick={onChange} onClose={() => setOpen(false)} />
    </>
  );
}

/** Several choices at once, as the web's checkbox lists: the field names them all, or `empty` when none is ticked. */
export function MultiChoiceField({ label, values, options, empty, onChange }: { label: string; values: string[]; options: Option[]; empty: string; onChange: (values: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const names = options.filter(option => values.includes(option.value)).map(option => option.label);
  const toggle = (value: string) => onChange(values.includes(value) ? values.filter(item => item !== value) : [...values, value]);
  return (
    <>
      <FieldBox label={label} summary={names.length ? names.join(', ') : empty} onPress={() => setOpen(true)} />
      <OptionsSheet label={label} options={options} selected={option => values.includes(option)} multiple open={open} onPick={toggle} onClose={() => setOpen(false)} />
    </>
  );
}

/**
 * A filter of a list as the web's chips: "Área" while unfiltered, "Área: Trabalhista" outlined in the text's colour once it filters.
 * `unfiltered` is the value that leaves the list whole: none by default, "Abertas" for Tarefas' Situação.
 * `showChoice` names only the current choice, as the web's Agenda shows "Escritório" for its origin.
 */
export function FilterChip({ label, value, options, onChange, unfiltered = '', showChoice = false }: { label: string; value: string; options: Option[]; onChange: (value: string) => void; unfiltered?: string; showChoice?: boolean }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const current = options.find(option => option.value === value)?.label ?? '';
  const active = value !== unfiltered;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${current}`} accessibilityHint="Abre as opções" onPress={() => setOpen(true)} hitSlop={{ top: 4, bottom: 4 }}
        style={({ pressed }) => ({ minHeight: 36, maxWidth: 240, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1,
          borderColor: active && !showChoice ? colors.foreground : colors.border, backgroundColor: pressed ? colors.accent : 'transparent' })}>
        <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.foreground, fontSize: 14 }}>
          {showChoice ? current : active ? <><Text style={{ color: colors.mutedForeground }}>{label}: </Text>{current}</> : label}
        </Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>▾</Text>
      </Pressable>
      <OptionsSheet label={label} options={options} selected={option => option === value} open={open} onPick={onChange} onClose={() => setOpen(false)} />
    </>
  );
}

/** A row of pills where one is chosen, as the web's section tabs: Agenda's views, Honorários' situations. */
export function Choices<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  const colors = useColors();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: 'row', gap: 6 }}>
      {options.map(option => {
        const selected = option.value === value;
        return (
          <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => onChange(option.value)} hitSlop={{ top: 4, bottom: 4 }}
            style={({ pressed }) => ({ minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 18, borderWidth: 1,
              borderColor: selected ? colors.foreground : colors.border, backgroundColor: selected ? colors.foreground : pressed ? colors.accent : 'transparent' })}>
            <Text style={{ color: selected ? colors.background : colors.foreground, fontSize: 14, fontWeight: '500' }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
