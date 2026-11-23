import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dateLabel } from '@k5/contracts/honorarios';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { civilDate, typedDate } from '@/lib/dates';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/** The due date range, as `yyyy-mm-dd` days; an empty end is open. */
export type Due = { from: string; to: string };

/** "Vencimento: 01/11/2026 a 30/11/2026", "desde …", "até …", as the web's quiet filter names its range. */
function summary({ from, to }: Due) {
  if (from && to) return `${dateLabel(from)} a ${dateLabel(to)}`;
  if (from) return `desde ${dateLabel(from)}`;
  return to ? `até ${dateLabel(to)}` : 'Todos';
}

/**
 * The web's "Vencimento" filter: a chip that opens two dates (dd/mm/aaaa) with Limpar and Aplicar, in a panel at the
 * top of the screen. Either date may stay empty; the end must not come before the start.
 */
export function DueFilter({ value, onChange }: { value: Due; onChange: (value: Due) => void }) {
  const colors = useColors();
  const { top } = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');
  const active = Boolean(value.from || value.to);

  function show() {
    setFrom(typedDate(value.from)); setTo(typedDate(value.to)); setError(''); setOpen(true);
  }
  function apply(next: { from: string; to: string }) {
    const range = { from: next.from.trim() ? civilDate(next.from) : '', to: next.to.trim() ? civilDate(next.to) : '' };
    if (range.from === null || range.to === null) return setError('Informe as datas como dd/mm/aaaa.');
    if (range.from && range.to && range.from > range.to) return setError('O vencimento final deve ser igual ou posterior ao inicial.');
    onChange({ from: range.from, to: range.to });
    setOpen(false);
  }

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`Vencimento: ${summary(value)}`} accessibilityHint="Abre as datas" onPress={show} hitSlop={{ top: 4, bottom: 4 }}
        style={({ pressed }) => ({ minHeight: 36, maxWidth: 280, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1,
          borderColor: active ? colors.foreground : colors.border, backgroundColor: pressed ? colors.accent : 'transparent' })}>
        <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.foreground, fontSize: 14 }}>
          <Text style={{ color: colors.mutedForeground }}>Vencimento: </Text>{summary(value)}
        </Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>▾</Text>
      </Pressable>
      {/* At the top of the screen, so the keyboard closing never moves Aplicar out from under the finger; the keyboard's ✓ applies too. */}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }}>
          <View style={{ backgroundColor: colors.background, borderBottomLeftRadius: 16, borderBottomRightRadius: 16, padding: 16, paddingTop: top + 16, gap: 14 }}>
            <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 16, fontWeight: '600' }}>Filtrar por vencimento</Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}><TextField label="Vencimento de" value={from} onChangeText={text => { setFrom(text); setError(''); }} placeholder="dd/mm/aaaa" maxLength={10} keyboardType="numbers-and-punctuation" returnKeyType="done" onSubmitEditing={() => apply({ from, to })} /></View>
              <View style={{ flex: 1 }}><TextField label="Vencimento até" value={to} onChangeText={text => { setTo(text); setError(''); }} placeholder="dd/mm/aaaa" maxLength={10} keyboardType="numbers-and-punctuation" returnKeyType="done" onSubmitEditing={() => apply({ from, to })} /></View>
            </View>
            {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
            <PrimaryButton label="Aplicar" busyLabel="Aplicar" onPress={() => apply({ from, to })} />
            <QuietButton label="Limpar" onPress={() => apply({ from: '', to: '' })} />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={() => setOpen(false)} style={{ flex: 1 }} />
        </View>
      </Modal>
    </>
  );
}
