import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { LIQUID_GLASS } from '@/components/glass';
import { UpdateRequired } from '@/components/update-required';
import { authClient } from '@/lib/auth';
import { startErrorReporting } from '@/lib/error-reporting';
import { useAppFonts } from '@/lib/fonts';
import { useColors } from '@/lib/theme';
import { SANS } from '@/lib/typography';
import { usePushDeviceSync } from '@/lib/push-device';
import { usePushTaps } from '@/lib/push-taps';
import { useVersionGate } from '@/lib/version-gate';

startErrorReporting();
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const { data: session, isPending } = authClient.useSession();
  const versionGate = useVersionGate();
  const signedIn = Boolean(session) && versionGate.state === 'supported';
  usePushTaps(signedIn);
  usePushDeviceSync(signedIn);
  const fontsReady = useAppFonts();
  const navigationTheme = useNavigationTheme();
  const ready = !isPending && versionGate.state !== 'checking' && fontsReady;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;
  // Checked here and not in AccessGate, which only runs signed in: a version the server refuses
  // must not reach the sign-in screen either, since sign-in is one of the things that may have changed.
  if (versionGate.state === 'outdated') {
    return (
      <>
        <UpdateRequired storeUrl={versionGate.storeUrl} />
        <StatusBar style="auto" />
      </>
    );
  }
  return (
    <ThemeProvider value={navigationTheme}>
      <Stack screenOptions={{
        headerShown: false, headerTitleStyle: { fontFamily: SANS['600'] }, headerBackTitleStyle: { fontFamily: SANS['400'] },
        // On glass the header would otherwise lie over the screen, and only a list moves out from under it: a
        // screen's loading and error states, which are plain views, start behind the header. The header keeps its
        // own strip, in the page's colour and with no rule, so its glass buttons still read as floating.
        ...(LIQUID_GLASS ? { headerTransparent: false, headerShadowVisible: false } : null),
      }}>
        <Stack.Protected guard={Boolean(session)}>
          <Stack.Screen name="(app)" />
          <Stack.Screen name="conversas" options={{ presentation: 'modal', headerShown: true, title: 'Conversas' }} />
          <Stack.Screen name="perfil-sobre" options={{ headerShown: true, title: 'Sobre você', headerBackTitle: 'Perfil' }} />
          <Stack.Screen name="perfil-acesso" options={{ headerShown: true, title: 'Acesso', headerBackTitle: 'Perfil' }} />
          <Stack.Screen name="perfil-uso" options={{ headerShown: true, title: 'Uso', headerBackTitle: 'Perfil' }} />
          <Stack.Screen name="memoria" options={{ headerShown: true, title: 'Memória do Lume', headerBackTitle: 'Perfil' }} />
          <Stack.Screen name="personalizar-lume" options={{ headerShown: true, title: 'Personalizar Lume', headerBackTitle: 'Perfil' }} />
          <Stack.Screen name="casos/[id]" options={{ headerShown: true, title: '', headerBackTitle: 'Cofre' }} />
          <Stack.Screen name="caso-form" options={{ headerShown: true, title: '', presentation: 'modal' }} />
          <Stack.Screen name="caso-tarefa" options={{ headerShown: true, title: '', presentation: 'modal' }} />
          <Stack.Screen name="caso-pessoas" options={{ headerShown: true, title: '', presentation: 'modal' }} />
          <Stack.Screen name="tarefa/[id]" options={{ headerShown: true, title: 'Tarefa', headerBackTitle: 'Calendário' }} />
          <Stack.Screen name="agenda-form" options={{ headerShown: true, title: '', presentation: 'modal' }} />
          <Stack.Screen name="cliente/[id]" options={{ headerShown: true, title: 'Cliente', headerBackTitle: 'Escritório' }} />
          <Stack.Screen name="cliente-form" options={{ headerShown: true, title: '', presentation: 'modal' }} />
          <Stack.Screen name="honorario/[id]" options={{ headerShown: true, title: 'Honorário', headerBackTitle: 'Honorários' }} />
          <Stack.Screen name="honorario-form" options={{ headerShown: true, title: '', presentation: 'modal' }} />
          <Stack.Screen name="propostas" options={{ headerShown: true, title: 'Propostas', headerBackTitle: 'Honorários' }} />
          <Stack.Screen name="proposta/[id]" options={{ headerShown: true, title: 'Proposta', headerBackTitle: 'Propostas' }} />
          <Stack.Screen name="documentos" options={{ headerShown: true, title: 'Documentos do Lume', headerBackTitle: 'Cofre' }} />
          <Stack.Screen name="documento/[id]" options={{ headerShown: true, title: 'Documento', headerBackTitle: 'Documentos' }} />
          <Stack.Screen name="pagina/[id]" options={{ headerShown: true, title: 'Documento', headerBackTitle: 'Caso' }} />
          <Stack.Screen name="mensagem/[id]" options={{ headerShown: true, title: '', headerBackTitle: 'Mensagens' }} />
          <Stack.Screen name="mensagem-nova" options={{ headerShown: true, title: 'Nova mensagem', presentation: 'modal' }} />
          <Stack.Screen name="email/[id]" options={{ headerShown: true, title: '', headerBackTitle: 'E-mails' }} />
          <Stack.Screen name="email-escrever" options={{ headerShown: true, title: '', presentation: 'modal' }} />
          <Stack.Screen name="email-resumo" options={{ headerShown: true, title: 'Resumo dos e-mails', headerBackTitle: 'E-mails' }} />
          <Stack.Screen name="whatsapp/[id]" options={{ headerShown: true, title: '', headerBackTitle: 'WhatsApp' }} />
          <Stack.Screen name="mensagem-compartilhar" options={{ headerShown: true, title: 'Compartilhar', presentation: 'modal' }} />
          <Stack.Screen name="agenda-descrever" options={{ headerShown: true, title: 'Descrever ao Lume', presentation: 'modal' }} />
          <Stack.Screen name="arquivo/[id]" options={{ headerShown: true, title: '' }} />
          <Stack.Screen name="notificacao/[id]" options={{ headerShown: true, title: 'Notificação' }} />
          <Stack.Screen name="pesquisa-jurisprudencia" options={{ headerShown: true, title: 'Jurisprudência', headerBackTitle: 'Pesquisa' }} />
          <Stack.Screen name="julgado/[id]" options={{ headerShown: true, title: 'Julgado', headerBackTitle: 'Pesquisa' }} />
          <Stack.Screen name="pesquisa-marcas" options={{ headerShown: true, title: 'Marcas', headerBackTitle: 'Pesquisa' }} />
          <Stack.Screen name="marca/[id]" options={{ headerShown: true, title: 'Marca', headerBackTitle: 'Pesquisa' }} />
          <Stack.Screen name="pesquisa-vincular" options={{ headerShown: true, title: 'Adicionar ao caso', presentation: 'modal' }} />
        </Stack.Protected>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="entrar" />
        </Stack.Protected>
      </Stack>
      <StatusBar style="auto" />
    </ThemeProvider>
  );
}

/**
 * The navigators' own surfaces (a native header and its title, the window behind a screen) in the app's colors.
 * Without it they stay light while the phone and the screens are dark.
 */
function useNavigationTheme() {
  const colors = useColors();
  const dark = useColorScheme() === 'dark';
  return useMemo(() => {
    const base = dark ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, primary: colors.foreground, background: colors.background, card: colors.background, text: colors.foreground, border: colors.border } };
  }, [colors, dark]);
}
