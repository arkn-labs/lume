import { router } from 'expo-router';
import { View } from 'react-native';
import { Text } from '@/components/text';
import { QuietButton } from '@/components/portal/portal-kit';
import { useColors } from '@/lib/theme';

/** The web's Perfil → Lume: Personalizar Lume (writing rules, knowledge and the Word template) and the memory. */
export function LumeSection() {
  const colors = useColors();
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Lume</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>Suas regras, conhecimentos e modelo de Word para o assistente, e o que ele guardou na memória sobre você.</Text>
      </View>
      <QuietButton label="Personalizar Lume" onPress={() => router.push('/personalizar-lume')} />
      <QuietButton label="Memória do Lume" onPress={() => router.push('/memoria')} />
    </View>
  );
}
