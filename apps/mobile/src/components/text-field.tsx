import { useId } from 'react';
import { Platform, TextInput, View, type TextInputProps } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { useColors } from '@/lib/theme';
import { SANS } from '@/lib/typography';

/** A labelled input; a style passed in adds to the field's own instead of replacing its border. */
export function TextField({ label, style, ...input }: TextInputProps & { label: string }) {
  const colors = useColors();
  const labelId = useId();
  return (
    <View style={{ gap: 6 }}>
      {/*
        A screen reader says the label once. VoiceOver reads the field's accessibilityLabel, with the visible label
        hidden from it; TalkBack would read a placeholder in place of that label, so there the field is linked to the
        visible label instead ("…, Edit box for E-mail").
      */}
      <Text nativeID={labelId} accessibilityElementsHidden style={{ color: colors.foreground, fontSize: 14, fontWeight: '500' }}>{label}</Text>
      <TextInput
        accessibilityLabel={Platform.OS === 'ios' ? label : undefined}
        accessibilityLabelledBy={labelId}
        placeholderTextColor={colors.subtleForeground}
        style={[{
          minHeight: 48,
          borderWidth: 1,
          borderColor: colors.input,
          borderRadius: tokens.radii.md,
          paddingHorizontal: 14,
          fontSize: 16,
          fontFamily: SANS['400'],
          color: colors.foreground,
          backgroundColor: colors.card,
        }, style]}
        {...input}
      />
    </View>
  );
}
