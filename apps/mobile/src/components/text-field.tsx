import { Text, TextInput, View, type TextInputProps } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { useColors } from '@/lib/theme';

/** A labelled input; a style passed in adds to the field's own instead of replacing its border. */
export function TextField({ label, style, ...input }: TextInputProps & { label: string }) {
  const colors = useColors();
  return (
    <View style={{ gap: 6 }}>
      {/* The field itself carries the label, so a screen reader names it once. */}
      <Text importantForAccessibility="no" accessibilityElementsHidden style={{ color: colors.foreground, fontSize: 14, fontWeight: '500' }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.subtleForeground}
        style={[{
          minHeight: 48,
          borderWidth: 1,
          borderColor: colors.input,
          borderRadius: tokens.radii.md,
          paddingHorizontal: 14,
          fontSize: 16,
          color: colors.foreground,
          backgroundColor: colors.card,
        }, style]}
        {...input}
      />
    </View>
  );
}
