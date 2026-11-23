import { ActivityIndicator, Pressable } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { useColors } from '@/lib/theme';

/** `disabled` greys the button out without the spinner, as the web's buttons that wait for a change. */
export function PrimaryButton({ label, busyLabel, busy = false, disabled = false, onPress }: { label: string; busyLabel: string; busy?: boolean; disabled?: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy || disabled }}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 48,
        borderRadius: tokens.radii.md,
        backgroundColor: colors.primary,
        opacity: disabled ? 0.45 : pressed || busy ? 0.8 : 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
      })}
    >
      {busy && <ActivityIndicator color={colors.primaryForeground} />}
      <Text style={{ color: colors.primaryForeground, fontSize: 16, fontWeight: '600' }}>{busy ? busyLabel : label}</Text>
    </Pressable>
  );
}
