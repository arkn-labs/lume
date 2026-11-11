import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { SERVER_URL } from '@/lib/config';
import { signOutEverywhere } from '@/lib/sign-out';
import { useColors } from '@/lib/theme';
import { acceptTerms, type WorkspaceAccess } from '@/lib/workspace-access';

/** Stands in for the tabs until the server opens the office: loading, the terms to accept, or an error. */
export function AccessGate({ access, onRetry }: { access: Exclude<WorkspaceAccess, { state: 'open' }>; onRetry: () => void }) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function accept() {
    setBusy(true);
    setError('');
    try {
      await acceptTerms();
      onRetry();
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível registrar o aceite. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setError('');
    const failure = await signOutEverywhere();
    if (failure) setError(failure);
  }

  const signOutButton = (
    <Pressable accessibilityRole="button" onPress={signOut} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'center' }}>
      <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>Sair</Text>
    </Pressable>
  );

  const link = (label: string, path: string) => (
    <Pressable accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(`${SERVER_URL}${path}`)} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: colors.brandInk, fontSize: 15 }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
      {access.state === 'checking' && <ActivityIndicator accessibilityLabel="Abrindo o Lume…" color={colors.brand} />}
      {access.state === 'terms' && (
        <>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 24, fontWeight: '600' }}>Termos atualizados</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 16 }}>{access.message}</Text>
          {link('Ler os Termos de uso', '/termos-de-uso')}
          {link('Ler a Política de privacidade', '/politica-privacidade')}
          {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive }}>{error}</Text> : null}
          <PrimaryButton label="Aceitar e continuar" busyLabel="Registrando…" busy={busy} onPress={accept} />
          {signOutButton}
        </>
      )}
      {access.state === 'error' && (
        <>
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.foreground, fontSize: 16 }}>{access.message}</Text>
          {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive }}>{error}</Text> : null}
          <PrimaryButton label="Tentar novamente" busyLabel="Abrindo…" onPress={onRetry} />
          {signOutButton}
        </>
      )}
    </View>
  );
}
