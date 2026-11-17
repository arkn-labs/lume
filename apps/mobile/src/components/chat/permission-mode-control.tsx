import type { ComponentProps } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';
import { permissionModes, type PermissionMode } from '@k5/contracts/permission-mode';
import { Icon } from '@/components/icon';
import { PERMISSION_MODE_OPTIONS, usePermissionMode, writePermissionMode } from '@/lib/permission-mode';
import { useColors } from '@/lib/theme';

/** The web's glyphs: a shield for Manual, a lightning bolt for Completo. */
const MODE_GLYPHS: Record<PermissionMode, ComponentProps<typeof Icon>['name']> = {
  manual: { ios: 'checkmark.shield', android: 'verified_user' },
  complete: { ios: 'bolt', android: 'bolt' },
};

/**
 * "Modo de permissão", in the message field's row beside the send button: Manual asks before each action,
 * Completo acts alone. As on the web's phone layout, it shows only the mode's glyph; the name is in its label.
 */
export function PermissionModeControl({ disabled = false }: { disabled?: boolean }) {
  const colors = useColors();
  const mode = usePermissionMode();
  const current = PERMISSION_MODE_OPTIONS[mode];
  const tint = disabled ? colors.subtleForeground : colors.mutedForeground;

  function choose() {
    const detail = permissionModes.map(value => `${PERMISSION_MODE_OPTIONS[value].label}: ${PERMISSION_MODE_OPTIONS[value].detail}`).join('\n\n');
    const buttons = [
      ...permissionModes.map(value => ({ text: `${PERMISSION_MODE_OPTIONS[value].label}${value === mode ? ' ✓' : ''}`, onPress: () => writePermissionMode(value) })),
      // Android shows at most three buttons; a tap outside closes it there.
      ...(Platform.OS === 'ios' ? [{ text: 'Cancelar', style: 'cancel' as const }] : []),
    ];
    Alert.alert('Modo de permissão', detail, buttons, { cancelable: true });
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Modo de permissão: ${current.label}`}
      accessibilityHint="Escolhe se o Lume pede confirmação antes de agir."
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={choose}
      style={({ pressed }) => ({ minHeight: 44, minWidth: 44, borderRadius: 22, paddingHorizontal: 8, justifyContent: 'center', backgroundColor: pressed ? colors.accent : 'transparent' })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        <Icon name={MODE_GLYPHS[mode]} color={tint} size={16} />
        <Icon name={{ ios: 'chevron.down', android: 'expand_more' }} color={tint} size={14} />
      </View>
    </Pressable>
  );
}
