import { useEffect, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, type TextProps } from 'react-native';
import { Text } from '@/components/text';

function spokenText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  return Array.isArray(node) ? node.map(spokenText).join('') : '';
}

/**
 * A message a screen reader says when it appears or changes. TalkBack announces a live region. iOS has no live
 * regions, so there the text is announced, queued behind what VoiceOver is already saying.
 */
export function AlertText({ children, ...text }: TextProps) {
  const spoken = spokenText(children);
  useEffect(() => {
    if (Platform.OS === 'ios' && spoken) AccessibilityInfo.announceForAccessibilityWithOptions(spoken, { queue: true });
  }, [spoken]);
  return <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" {...text}>{children}</Text>;
}
