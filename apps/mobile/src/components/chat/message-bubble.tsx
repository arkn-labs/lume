import type { UIMessage } from 'ai';
import { Text, View } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { useColors } from '@/lib/theme';

function messageText(message: UIMessage) {
  return message.parts.flatMap(part => (part.type === 'text' ? [part.text] : [])).join('');
}

/** The person's messages sit in a bubble on the right; the Lume's answer takes the full width. */
export function MessageBubble({ message }: { message: UIMessage }) {
  const colors = useColors();
  const text = messageText(message);
  if (!text) return null;
  if (message.role === 'user') {
    return (
      <View style={{ alignSelf: 'flex-end', maxWidth: '85%', borderRadius: tokens.radii.lg, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.secondary }}>
        <Text selectable style={{ color: colors.secondaryForeground, fontSize: 16, lineHeight: 22 }}>{text}</Text>
      </View>
    );
  }
  return <Text selectable style={{ color: colors.foreground, fontSize: 16, lineHeight: 24 }}>{text}</Text>;
}
