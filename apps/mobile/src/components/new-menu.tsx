import { useState } from 'react';
import { Pressable } from 'react-native';
import { MenuSheet } from '@/components/choice-field';
import { Icon } from '@/components/icon';
import { useColors } from '@/lib/theme';

/** The web's round "+" of a page header on a phone, its "Novo" menu in the options sheet: Honorários, Processos. */
export function NewMenu({ items, disabled = false }: { items: { label: string; run: () => void }[]; disabled?: boolean }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Novo" accessibilityState={{ disabled }} disabled={disabled} onPress={() => setOpen(true)}
        style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 })}>
        <Icon name={{ ios: 'plus', android: 'add' }} color={colors.primaryForeground} size={18} />
      </Pressable>
      <MenuSheet label="Novo" open={open} onClose={() => setOpen(false)} items={items} />
    </>
  );
}
