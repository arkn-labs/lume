import { Pressable } from 'react-native';
import { Text } from '@/components/text';
import { useColors } from '@/lib/theme';

/** The outlined "+ …" button of the web's page headers: "+ Nova reunião", "+ Nova mensagem". */
export function OutlineAction({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => ({ alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1,
        borderColor: colors.input, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <Text style={{ color: colors.foreground, fontSize: 18 }}>+</Text>
      <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );
}
