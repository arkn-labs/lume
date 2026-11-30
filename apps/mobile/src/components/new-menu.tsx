import { useState } from 'react';
import { Pressable } from 'react-native';
import { MenuSheet } from '@/components/choice-field';
import { Glass, LIQUID_GLASS } from '@/components/glass';
import { Icon } from '@/components/icon';
import { useColors } from '@/lib/theme';

/** The web's round ink "+" of a page header on a phone; `label` is what a screen reader calls it. */
export function NewButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ borderRadius: 22, opacity: disabled ? 0.45 : pressed && !LIQUID_GLASS ? 0.8 : 1 })}>
      <Glass interactive tint={colors.primary} flat={{ backgroundColor: colors.primary }} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={{ ios: 'plus', android: 'add' }} color={colors.primaryForeground} size={18} />
      </Glass>
    </Pressable>
  );
}

/** The round "+" with the web's "Novo" menu in the options sheet: Honorários, Processos, Agenda, Escritório. */
export function NewMenu({ items, disabled = false }: { items: { label: string; run: () => void }[]; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <NewButton label="Novo" disabled={disabled} onPress={() => setOpen(true)} />
      <MenuSheet label="Novo" open={open} onClose={() => setOpen(false)} items={items} />
    </>
  );
}
