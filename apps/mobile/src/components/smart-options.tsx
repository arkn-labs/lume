import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/icon';
import { useColors } from '@/lib/theme';

export type SmartOption = { id: string; label: string; description?: string; disabled?: boolean };

/** The Lume's mark in the app, as the agenda's suggestions draw it. */
export const lumeMark = { ios: 'sparkles', android: 'auto_awesome' } as const;

/** The web's working line: a spinner and what the Lume is doing. */
export function SmartWorking({ children }: { children: ReactNode }) {
  const colors = useColors();
  return (
    <View accessibilityRole="progressbar" accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 24 }}>
      <ActivityIndicator color={colors.brandInk} />
      <Text style={{ flex: 1, color: colors.mutedForeground, fontSize: 15 }}>{children}</Text>
    </View>
  );
}

/**
 * The web's "Opções inteligentes": the Lume's actions for the current area behind its mark. A tap opens them in a
 * sheet from the foot of the screen, each with what it does; a dot on the mark says the Lume is working.
 */
export function SmartOptions({ options, onSelect, busy = false, label = 'Opções inteligentes' }: {
  options: SmartOption[]; onSelect: (id: string) => void; busy?: boolean; label?: string;
}) {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const pick = (id: string) => { setOpen(false); onSelect(id); };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={busy ? `${label}, o Lume está trabalhando` : label} onPress={() => setOpen(true)} hitSlop={4}
        style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.accent : colors.brandSoft })}>
        <Icon name={lumeMark} color={colors.brandInk} size={20} />
        {busy ? <View style={{ position: 'absolute', top: 6, right: 6, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand }} /> : null}
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar" importantForAccessibility="no" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} />
        <View style={{ backgroundColor: colors.background, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 12, paddingBottom: bottom + 8 }}>
          <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 14, paddingHorizontal: 16, paddingBottom: 6 }}>Lume</Text>
          {options.map(option => (
            <Pressable key={option.id} accessibilityRole="button" accessibilityLabel={option.label} accessibilityHint={option.description}
              accessibilityState={{ disabled: Boolean(option.disabled) }} disabled={option.disabled} onPress={() => pick(option.id)}
              style={({ pressed }) => ({ minHeight: 56, justifyContent: 'center', gap: 2, paddingHorizontal: 16, paddingVertical: 10,
                backgroundColor: pressed ? colors.accent : 'transparent', opacity: option.disabled ? 0.45 : 1 })}>
              <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{option.label}</Text>
              {option.description ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{option.description}</Text> : null}
            </Pressable>
          ))}
        </View>
      </Modal>
    </>
  );
}
