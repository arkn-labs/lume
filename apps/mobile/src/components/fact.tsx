import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { useColors } from '@/lib/theme';

/** A label over its value, as the web's facts; with `onPress` the value is a link (an e-mail, a phone). */
export function Fact({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const colors = useColors();
  const text = <Text selectable={!onPress} style={{ color: onPress ? colors.brandInk : colors.foreground, fontSize: 16, textDecorationLine: onPress ? 'underline' : 'none' }}>{value}</Text>;
  return (
    <View style={{ gap: 2, paddingVertical: 6 }}>
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{label}</Text>
      {onPress ? <Pressable accessibilityRole="link" accessibilityLabel={`${label}: ${value}`} onPress={onPress} hitSlop={8} style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}>{text}</Pressable> : text}
    </View>
  );
}
