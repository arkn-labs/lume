import { useChat } from '@ai-sdk/react';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { createChatTransport } from '@/lib/chat-transport';
import { stopTurn } from '@/lib/conversations';
import { useColors } from '@/lib/theme';
import { Composer } from './composer';
import { MessageBubble } from './message-bubble';

/** The server answers errors as {"error": "..."}, which the SDK hands over as the error's message. */
function chatErrorMessage(error: Error) {
  try {
    const parsed = JSON.parse(error.message) as { error?: unknown };
    if (typeof parsed.error === 'string' && parsed.error) return parsed.error;
  } catch {
    // Not JSON: a network failure or the SDK's own message.
  }
  return 'Não foi possível falar com o Lume. Confira a internet e tente novamente.';
}

export function ChatView({ conversationId, firstMessage, onFirstMessageSent }: { conversationId: string; firstMessage?: string; onFirstMessageSent: () => void }) {
  const colors = useColors();
  const [transport] = useState(() => createChatTransport(conversationId));
  const [working, setWorking] = useState('');
  const chat = useChat({
    id: conversationId,
    transport,
    onData: part => {
      if (part.type === 'data-status' && part.data && typeof part.data === 'object' && 'label' in part.data) setWorking(String(part.data.label));
    },
  });
  const running = chat.status === 'submitted' || chat.status === 'streaming';
  useEffect(() => { if (!running) setWorking(''); }, [running]);

  // The parent drops the first message once it is sent, so a remount of this screen never sends it again.
  const { sendMessage } = chat;
  const sentFirst = useRef(false);
  useEffect(() => {
    if (!firstMessage || sentFirst.current) return;
    sentFirst.current = true;
    onFirstMessageSent();
    void sendMessage({ text: firstMessage });
  }, [firstMessage, sendMessage, onFirstMessageSent]);

  async function stop() {
    await chat.stop();
    await stopTurn(conversationId);
  }

  const messages = [...chat.messages].reverse();
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        inverted
        data={messages}
        keyExtractor={message => message.id}
        renderItem={({ item, index }) => <MessageBubble message={item} streaming={running && index === 0 && item.role === 'assistant'} />}
        contentContainerStyle={{ padding: 16, gap: 16 }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={running ? <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedForeground, fontSize: 14 }}>{working || 'Pensando…'}</Text> : undefined}
      />
      {chat.error ? <Text accessibilityRole="alert" style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16, paddingBottom: 8 }}>{chatErrorMessage(chat.error)}</Text> : null}
      <Composer running={running} onSend={text => void sendMessage({ text })} onStop={() => void stop()} />
    </View>
  );
}
