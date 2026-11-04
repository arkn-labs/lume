import { Alert, Platform, Pressable, Text } from 'react-native';
import { permissionModes } from '@k5/contracts/permission-mode';
import { PERMISSION_MODE_OPTIONS, usePermissionMode, writePermissionMode } from '@/lib/permission-mode';
import { useColors } from '@/lib/theme';

/** "Modo de permissão", above the message field: Manual asks before each action, Completo acts alone. */
export function PermissionModeControl({ disabled = false }: { disabled?: boolean }) {
  const colors = useColors();
  const mode = usePermissionMode();
  const current = PERMISSION_MODE_OPTIONS[mode];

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
      style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}
    >
      <Text style={{ color: disabled ? colors.subtleForeground : colors.mutedForeground, fontSize: 14 }}>Modo {current.label} ▾</Text>
    </Pressable>
  );
}
