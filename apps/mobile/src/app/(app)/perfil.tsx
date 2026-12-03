import { ScrollView, View } from 'react-native';
import { PushDeviceSection } from '@/components/notifications/push-device-section';
import { DataSection } from '@/components/profile/data-section';
import { MoreSettings } from '@/components/profile/more-settings';
import { ProfileHeader } from '@/components/profile/profile-header';
import { SessionsSection } from '@/components/profile/sessions-section';
import { useColors } from '@/lib/theme';
import { TAB_BAR_SCROLL } from '@/components/shell/glass-tabs';

/**
 * Perfil in the web's order on a phone: the person, "Sessões e dispositivos", "Seus dados", then "Mais ajustes", whose
 * rows open "Sobre você", "Acesso", "Uso" and the Lume's screens. The switch for push on this phone, which the site
 * has no counterpart for, closes the page.
 */
export default function PerfilTab() {
  const colors = useColors();
  return (
    <ScrollView {...TAB_BAR_SCROLL} style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: 32 }}>
      <ProfileHeader />
      <View style={{ paddingHorizontal: 16, paddingTop: 24, gap: 40 }}>
        <SessionsSection />
        <DataSection />
        <MoreSettings />
        <PushDeviceSection />
      </View>
    </ScrollView>
  );
}
