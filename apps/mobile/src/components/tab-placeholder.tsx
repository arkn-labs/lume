import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/lib/theme';

export function TabPlaceholder({ title }: { title: string }) {
  const { top } = useSafeAreaInsets();
  const colors = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: top + 16, paddingHorizontal: 16 }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 28, fontWeight: '600' }}>{title}</Text>
    </View>
  );
}
