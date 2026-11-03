import type { UIMessage } from 'ai';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ChatAttachment } from '@k5/contracts/chat-attachment-contract';
import { ChatView, type FirstMessage } from '@/components/chat/chat-view';
import { Composer } from '@/components/chat/composer';
import { ApiRequestError } from '@/lib/api';
import { uploadAttachment } from '@/lib/attachments';
import { createConversation, loadMessages } from '@/lib/conversations';
import { useColors } from '@/lib/theme';

/** A new conversation exists on the server only once the person sends the first message. */
type Current =
  | { state: 'new' }
  | { state: 'loading'; conversationId: string }
  | { state: 'open'; conversationId: string; messages?: UIMessage[]; firstMessage?: FirstMessage };

function errorText(cause: unknown, fallback: string) {
  return cause instanceof ApiRequestError ? cause.message : fallback;
}

export default function LumeTab() {
  const colors = useColors();
  const { top } = useSafeAreaInsets();
  const { conversa } = useLocalSearchParams<{ conversa?: string }>();
  const [current, setCurrent] = useState<Current>({ state: 'new' });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  // The history opens a conversation through the `conversa` parameter.
  useEffect(() => {
    if (!conversa) return;
    let live = true;
    setError('');
    setCurrent({ state: 'loading', conversationId: conversa });
    loadMessages(conversa)
      .then(messages => { if (live) setCurrent({ state: 'open', conversationId: conversa, messages }); })
      .catch(cause => {
        if (!live) return;
        setError(errorText(cause, 'Não foi possível abrir a conversa. Tente novamente.'));
        setCurrent({ state: 'new' });
      });
    return () => { live = false; };
  }, [conversa]);

  // A file attached before the first message needs the conversation already: it is created then, once,
  // and the first message goes to that same conversation.
  const draft = useRef<Promise<string> | null>(null);
  function draftConversation() {
    draft.current ??= createConversation().then(conversation => conversation.id, cause => {
      draft.current = null;
      throw cause;
    });
    return draft.current;
  }

  async function start(text: string, attachments: ChatAttachment[]) {
    setCreating(true);
    setError('');
    try {
      const conversationId = await draftConversation();
      draft.current = null;
      setCurrent({ state: 'open', conversationId, firstMessage: { text, attachments } });
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível abrir a conversa. Tente novamente.'));
    } finally {
      setCreating(false);
    }
  }

  function startOver() {
    setError('');
    draft.current = null;
    setCurrent({ state: 'new' });
    router.setParams({ conversa: undefined });
  }

  const firstMessageSent = useCallback(() => setCurrent(value => (value.state === 'open' ? { ...value, firstMessage: undefined } : value)), []);

  const headerButton = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 8 }}>
      <Text style={{ color: colors.brandInk, fontSize: 16 }}>{label}</Text>
    </Pressable>
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background, paddingTop: top }}>
      {/* Above the list, which an inverted FlatList would otherwise draw over while scrolling. */}
      <View style={{ zIndex: 1, backgroundColor: colors.background, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, paddingTop: 16, paddingBottom: 8 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.foreground, fontSize: 28, fontWeight: '600' }}>Lume</Text>
        {headerButton('Conversas', () => router.push('/conversas'))}
        {current.state !== 'new' && headerButton('Nova', startOver)}
      </View>
      {current.state === 'loading' && <ActivityIndicator accessibilityLabel="Abrindo a conversa…" color={colors.brand} style={{ flex: 1 }} />}
      {current.state === 'open' && (
        <ChatView key={current.conversationId} conversationId={current.conversationId} initialMessages={current.messages} firstMessage={current.firstMessage} onFirstMessageSent={firstMessageSent} />
      )}
      {current.state === 'new' && (
        <>
          <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 8 }}>
            <Text style={{ color: colors.foreground, fontSize: 20, fontWeight: '600' }}>Como posso ajudar?</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 16 }}>Pergunte sobre um caso, peça uma peça ou uma pesquisa.</Text>
          </View>
          {error ? <Text accessibilityRole="alert" style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16, paddingBottom: 8 }}>{error}</Text> : null}
          <Composer
            running={false}
            disabled={creating}
            onSend={(text, attachments) => void start(text, attachments)}
            onStop={() => undefined}
            upload={async file => uploadAttachment(await draftConversation(), file)}
          />
        </>
      )}
    </KeyboardAvoidingView>
  );
}
