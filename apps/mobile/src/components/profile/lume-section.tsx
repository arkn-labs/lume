import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { QuietButton } from '@/components/portal/portal-kit';
import { useColors } from '@/lib/theme';

/** The web's Perfil → Lume. Only the memory comes to the app for now; rules, knowledge and the Word model stay on the site. */
export function LumeSection() {
  const colors = useColors();
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Lume</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>O que o Lume guardou na memória sobre você. Regras, conhecimentos e modelo de Word para o assistente ficam no site.</Text>
      </View>
      <QuietButton label="Memória do Lume" onPress={() => router.push('/memoria')} />
    </View>
  );
}
