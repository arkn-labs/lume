import { useId, type ComponentRef, type Ref } from 'react';
import { Platform, TextInput, type TextInputProps } from 'react-native';
import { Text } from '@/components/text';
import { SANS } from '@/lib/typography';

/**
 * A TextInput with no visible label that a screen reader still calls by name. VoiceOver reads accessibilityLabel.
 * TalkBack reads a placeholder in place of that label, so there the field is linked to a label nobody sees.
 */
export function NamedInput({ name, inputRef, style, ...input }: TextInputProps & { name: string; inputRef?: Ref<ComponentRef<typeof TextInput>> }) {
  const nameId = useId();
  return (
    <>
      <Text nativeID={nameId} accessibilityElementsHidden style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}>{name}</Text>
      <TextInput ref={inputRef} accessibilityLabel={Platform.OS === 'ios' ? name : undefined} accessibilityLabelledBy={nameId} style={[{ fontFamily: SANS['400'] }, style]} {...input} />
    </>
  );
}
