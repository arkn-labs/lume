import { useId } from 'react';
import { Platform, Text, TextInput, type TextInputProps } from 'react-native';

/**
 * A TextInput with no visible label that a screen reader still calls by name. VoiceOver reads accessibilityLabel.
 * TalkBack reads a placeholder in place of that label, so there the field is linked to a label nobody sees.
 */
export function NamedInput({ name, ...input }: TextInputProps & { name: string }) {
  const nameId = useId();
  return (
    <>
      <Text nativeID={nameId} accessibilityElementsHidden style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}>{name}</Text>
      <TextInput accessibilityLabel={Platform.OS === 'ios' ? name : undefined} accessibilityLabelledBy={nameId} {...input} />
    </>
  );
}
