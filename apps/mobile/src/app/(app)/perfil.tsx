import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import * as WebBrowser from 'expo-web-browser';
import { PushDeviceSection } from '@/components/notifications/push-device-section';
import { PrimaryButton } from '@/components/primary-button';
import { AboutSection } from '@/components/profile/about-section';
import { AccessSection } from '@/components/profile/access-section';
import { DataSection } from '@/components/profile/data-section';
import { LumeSection } from '@/components/profile/lume-section';
import { SessionsSection } from '@/components/profile/sessions-section';
import { UsageSection } from '@/components/profile/usage-section';
import { usePhoneBarHeight } from '@/components/shell/phone-bar';
import { authClient } from '@/lib/auth';
import { SERVER_URL } from '@/lib/config';
import { signOutEverywhere } from '@/lib/sign-out';
import { useColors } from '@/lib/theme';

/**
 * The site's Perfil → Seus dados, where the deletion is asked for, confirmed with the password and cancelled.
 * The site does not scroll to the anchor yet and its sign-in drops the destination, so the text below says where to go.
 */
const DELETION_PAGE = `${SERVER_URL}/app/profile#profile-data`;

export default function PerfilTab() {
  const colors = useColors();
  const { data: session } = authClient.useSession();
  const [busy, setBusy] = useState(false);
  const barHeight = usePhoneBarHeight();

  async function signOut() {
    setBusy(true);
    const failure = await signOutEverywhere();
    if (!failure) return;
    setBusy(false);
    Alert.alert('Não foi possível sair', failure);
  }

  function confirmSignOut() {
    // The Lume's sign-out ends every session of the account, on every device and in the browser.
    Alert.alert('Sair do Lume?', 'Você sai em todos os aparelhos e no navegador.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: signOut },
    ]);
  }

  function openDeletionPage() {
    WebBrowser.openBrowserAsync(DELETION_PAGE).catch(() => {
      Alert.alert('Não foi possível abrir o navegador', 'Abra o site do Lume no navegador e vá em Perfil → Seus dados.');
    });
  }

  return (
    // The fields of "Sobre você" stay above the keyboard; the offset is the top bar's height, as in the conversation.
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={barHeight} style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 24, paddingHorizontal: 16, gap: 32 }} keyboardShouldPersistTaps="handled">
      <View style={{ gap: 4 }}>
        <Text style={{ color: colors.foreground, fontSize: 17, fontWeight: '500' }}>{session?.user.name}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>{session?.user.email}</Text>
      </View>
      <AboutSection />
      <UsageSection />
      <AccessSection />
      <PushDeviceSection />
      <SessionsSection />
      <LumeSection />
      <DataSection />
      <PrimaryButton label="Sair" busyLabel="Saindo…" busy={busy} onPress={confirmSignOut} />
      <View style={{ gap: 4 }}>
        <Pressable accessibilityRole="link" accessibilityHint="Abre o site do Lume no navegador" onPress={openDeletionPage} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}>
          <Text style={{ color: colors.destructive, fontSize: 16 }}>Excluir conta</Text>
        </Pressable>
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>
          A exclusão da conta e do escritório é pedida no site do Lume: no Perfil, role até Seus dados. Ela fica agendada e você pode cancelar até a data marcada. Se o navegador pedir, entre com seu e-mail e senha e abra o Perfil.
        </Text>
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}
