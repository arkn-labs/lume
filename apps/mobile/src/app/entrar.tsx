import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { authErrorMessage } from '@k5/contracts/auth-validation';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { authClient } from '@/lib/auth';
import { SERVER_URL } from '@/lib/config';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

const OFFLINE = 'Não foi possível conectar ao Lume. Confira a internet e tente novamente.';

function signInError(error: { status?: number; code?: string }) {
  if (error.status === 429) return authErrorMessage('TOO_MANY_REQUESTS');
  if (!error.status) return OFFLINE;
  return authErrorMessage(error.code);
}

export default function SignIn() {
  const colors = useColors();
  const { top, bottom } = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (!email.trim() || !password) return setError('Informe o e-mail e a senha.');
    setBusy(true);
    setError('');
    try {
      const result = await authClient.signIn.email({ email: email.trim(), password });
      if (result.error) setError(signInError(result.error));
    } catch {
      setError(OFFLINE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: top + 24, paddingBottom: bottom + 24, gap: 20 }}>
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 28, fontWeight: '600' }}>Entrar no Lume</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 16 }}>Use o e-mail e a senha do seu escritório.</Text>
        </View>
        <TextField label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" returnKeyType="next" placeholder="voce@escritorio.com.br" />
        <TextField label="Senha" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit} />
        {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
        <PrimaryButton label="Entrar" busyLabel="Entrando…" busy={busy} onPress={submit} />
        <Pressable accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(`${SERVER_URL}/recover-password`)} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'center' }}>
          <Text style={{ color: colors.brandInk, fontSize: 15 }}>Esqueci minha senha</Text>
        </Pressable>
        <Text style={{ color: colors.subtleForeground, fontSize: 14, textAlign: 'center' }}>A conta do escritório é criada no site do Lume.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
