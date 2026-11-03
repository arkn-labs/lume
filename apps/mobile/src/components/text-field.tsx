import { Text, TextInput, View, type TextInputProps } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { useColors } from '@/lib/theme';

export function TextField({ label, ...input }: TextInputProps & { label: string }) {
  const colors = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '500' }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.subtleForeground}
        style={{
          minHeight: 48,
          borderWidth: 1,
          borderColor: colors.input,
          borderRadius: tokens.radii.md,
          paddingHorizontal: 14,
          fontSize: 16,
          color: colors.foreground,
          backgroundColor: colors.card,
        }}
        {...input}
      />
    </View>
  );
}
