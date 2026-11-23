import { View } from 'react-native';
import { Text } from '@/components/text';
import { useColors } from '@/lib/theme';

/** Where Pesquisa is not released the web answers "not found"; a link that still reaches the app says so instead. */
export function ResearchUnreleased() {
  const colors = useColors();
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 8, backgroundColor: colors.background }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 20, fontWeight: '600' }}>Pesquisa indisponível</Text>
      <Text style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 22 }}>A Pesquisa ainda não foi liberada para o escritório.</Text>
    </View>
  );
}
