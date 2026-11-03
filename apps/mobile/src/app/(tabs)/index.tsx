import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatView } from '@/components/chat/chat-view';
import { Composer } from '@/components/chat/composer';
import { ApiRequestError } from '@/lib/api';
import { createConversation } from '@/lib/conversations';
import { useColors } from '@/lib/theme';

type Started = { conversationId: string; firstMessage?: string };

/** A new conversation exists on the server only once the person sends the first message. */
export default function LumeTab() {
  const colors = useColors();
  const { top } = useSafeAreaInsets();
  const [started, setStarted] = useState<Started | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  async function start(text: string) {
    setCreating(true);
    setError('');
    try {
      const conversation = await createConversation();
      setStarted({ conversationId: conversation.id, firstMessage: text });
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível abrir a conversa. Tente novamente.');
    } finally {
      setCreating(false);
    }
  }

  const firstMessageSent = useCallback(() => setStarted(current => (current ? { conversationId: current.conversationId } : current)), []);

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background, paddingTop: top }}>
      {/* Above the list, which an inverted FlatList would otherwise draw over while scrolling. */}
      <Text accessibilityRole="header" style={{ zIndex: 1, backgroundColor: colors.background, color: colors.foreground, fontSize: 28, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 }}>Lume</Text>
      {started ? (
        <ChatView key={started.conversationId} conversationId={started.conversationId} firstMessage={started.firstMessage} onFirstMessageSent={firstMessageSent} />
      ) : (
        <>
          <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 8 }}>
            <Text style={{ color: colors.foreground, fontSize: 20, fontWeight: '600' }}>Como posso ajudar?</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 16 }}>Pergunte sobre um caso, peça uma peça ou uma pesquisa.</Text>
          </View>
          {error ? <Text accessibilityRole="alert" style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16, paddingBottom: 8 }}>{error}</Text> : null}
          <Composer running={false} disabled={creating} onSend={text => void start(text)} onStop={() => undefined} />
        </>
      )}
    </KeyboardAvoidingView>
  );
}
