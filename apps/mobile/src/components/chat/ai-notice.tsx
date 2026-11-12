import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { acceptAiNotice, aiNoticeAccepted, type AiNoticeState } from '@/lib/ai-notice';
import { SERVER_URL } from '@/lib/config';
import { useColors } from '@/lib/theme';

const ACCEPT_FAILURE = 'Não foi possível registrar. Confira sua conexão e tente novamente.';

/** The web's AiDataNotice: shown in place of the chat until the person reads, once, how their content reaches the AI providers. */
export function AiNotice({ notice, onRetry, onAccepted }: { notice: Exclude<AiNoticeState, { state: 'accepted' }>; onRetry: () => void; onAccepted: () => void }) {
  const colors = useColors();
  if (notice.state === 'checking') return <ActivityIndicator accessibilityLabel="Abrindo o Lume…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} />;
  if (notice.state === 'error') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.foreground, fontSize: 16 }}>{notice.message}</Text>
        <PrimaryButton label="Tentar novamente" busyLabel="Abrindo…" onPress={onRetry} />
      </View>
    );
  }
  return <AiNoticeText onAccepted={onAccepted} />;
}

/** The notice itself and "Entendi", which records the acceptance. `onCancel` adds a way out where the notice covers another screen. */
function AiNoticeText({ onAccepted, onCancel }: { onAccepted: () => void; onCancel?: () => void }) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function accept() {
    setBusy(true);
    setError('');
    try {
      await acceptAiNotice();
      onAccepted();
    } catch {
      setError(ACCEPT_FAILURE);
    } finally {
      setBusy(false);
    }
  }

  const paragraph = { color: colors.foreground, fontSize: 15, lineHeight: 23 };
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 28, lineHeight: 32, letterSpacing: -0.7, marginBottom: 4 }}>Antes de usar o Lume</Text>
      <Text style={paragraph}>
        Para responder, o Lume envia a provedores de inteligência artificial, como OpenAI, Anthropic e Google, o que você escreve, os anexos e os trechos dos documentos consultados. Esse conteúdo é processado como enviado, <Text style={{ fontWeight: '600' }}>sem anonimização</Text>.
      </Text>
      <Text style={paragraph}>Inclua somente os dados pessoais e as informações sigilosas necessários à tarefa. Antes de tratar dados de clientes ou de terceiros, considere o sigilo profissional e a base legal aplicável. Dados sensíveis, como informações de saúde ou de crianças e adolescentes, pedem cuidado redobrado.</Text>
      <Text style={paragraph}>As respostas podem conter erros. Confira fatos, citações e fontes antes de usá-las em um caso.</Text>
      <Pressable accessibilityRole="link" accessibilityLabel="Mais detalhes na Política de privacidade"
        onPress={() => WebBrowser.openBrowserAsync(`${SERVER_URL}/politica-privacidade#inteligencia-artificial`)} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>
          Mais detalhes na <Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>Política de privacidade</Text>.
        </Text>
      </Pressable>
      {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{error}</Text> : null}
      <PrimaryButton label="Entendi" busyLabel="Registrando…" busy={busy} onPress={accept} />
      {onCancel ? <QuietButton label="Agora não" disabled={busy} onPress={onCancel} /> : null}
    </ScrollView>
  );
}

/**
 * For an action outside the Lume tab that sends content to the AI providers, as "Delegar ao Lume": `cleared`
 * answers true once the person has accepted the AI notice, showing it first when they have not, and false
 * when they leave it. The server refuses those actions without it. Render `sheet` once.
 */
export function useAiNoticeGate() {
  const colors = useColors();
  const { top, bottom } = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const decision = useRef<((accepted: boolean) => void) | null>(null);
  useEffect(() => () => decision.current?.(false), []);

  const cleared = useCallback(async () => {
    if (await aiNoticeAccepted()) return true;
    setOpen(true);
    decision.current?.(false);
    return new Promise<boolean>(resolve => { decision.current = resolve; });
  }, []);
  function settle(accepted: boolean) {
    setOpen(false);
    decision.current?.(accepted);
    decision.current = null;
  }

  const sheet = (
    <Modal visible={open} animationType="slide" onRequestClose={() => settle(false)}>
      <View style={{ flex: 1, paddingTop: top, paddingBottom: bottom, backgroundColor: colors.background }}>
        <AiNoticeText onAccepted={() => settle(true)} onCancel={() => settle(false)} />
      </View>
    </Modal>
  );
  return { cleared, sheet };
}
