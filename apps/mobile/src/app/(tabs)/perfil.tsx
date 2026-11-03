import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrimaryButton } from '@/components/primary-button';
import { authClient } from '@/lib/auth';
import { signOutEverywhere } from '@/lib/sign-out';
import { useColors } from '@/lib/theme';

export default function PerfilTab() {
  const colors = useColors();
  const { top } = useSafeAreaInsets();
  const { data: session } = authClient.useSession();
  const [busy, setBusy] = useState(false);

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

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: top + 16, paddingHorizontal: 16, gap: 24 }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 28, fontWeight: '600' }}>Perfil</Text>
      <View style={{ gap: 4 }}>
        <Text style={{ color: colors.foreground, fontSize: 17, fontWeight: '500' }}>{session?.user.name}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>{session?.user.email}</Text>
      </View>
      <PrimaryButton label="Sair" busyLabel="Saindo…" busy={busy} onPress={confirmSignOut} />
    </View>
  );
}
