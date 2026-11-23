import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { Text } from '@/components/text';
import { PrimaryButton } from '@/components/primary-button';
import { useColors } from '@/lib/theme';
import { APP_VERSION } from '@/lib/version-gate';
import { AlertText } from '@/components/alert-text';

const STORE = Platform.OS === 'ios'
  ? { open: 'Abrir a App Store', through: 'pela App Store', search: 'Procure por Lume na App Store.' }
  : { open: 'Abrir o Google Play', through: 'pelo Google Play', search: 'Procure por Lume no Google Play.' };

/** Stands in for the whole app when the server no longer accepts this version. */
export function UpdateRequired({ storeUrl }: { storeUrl: string | null }) {
  const colors = useColors();
  const [error, setError] = useState('');

  async function openStore(url: string) {
    setError('');
    try {
      await Linking.openURL(url);
    } catch {
      setError(`Não foi possível abrir a loja. ${STORE.search}`);
    }
  }

  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 24, fontWeight: '600' }}>Atualize o Lume</Text>
      <Text style={{ color: colors.mutedForeground, fontSize: 16 }}>
        Esta versão do app não é mais aceita. Atualize {STORE.through} para continuar. Seus dados continuam guardados no Lume.
      </Text>
      {error ? <AlertText style={{ color: colors.destructive }}>{error}</AlertText> : null}
      {storeUrl
        ? <PrimaryButton label={STORE.open} busyLabel="Abrindo…" onPress={() => openStore(storeUrl)} />
        : <Text style={{ color: colors.foreground, fontSize: 16 }}>{STORE.search}</Text>}
      {APP_VERSION ? <Text style={{ color: colors.mutedForeground, fontSize: 13, textAlign: 'center' }}>Versão instalada: {APP_VERSION}</Text> : null}
    </View>
  );
}
