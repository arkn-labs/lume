import { useChat } from '@ai-sdk/react';
import type { UIMessage } from 'ai';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Text } from '@/components/text';
import { applyApprovalDecisions, type ApprovalDecision } from '@k5/contracts/chat-approval-state';
import { THINKING } from '@k5/contracts/chat-status';
import { uploadAttachment } from '@/lib/attachments';
import { createChatTransport, userMessage, type ChatCase, type Outgoing } from '@/lib/chat-transport';
import { stopTurn } from '@/lib/conversations';
import { useColors } from '@/lib/theme';
import { CONNECTION_LOST, isConnectionDrop, useStreamReconnect } from '@/lib/use-stream-reconnect';
import { createReplyAnnouncer } from '@/lib/reply-announcement';
import { Composer } from './composer';
import { MessageBubble } from './message-bubble';
import { AlertText } from '@/components/alert-text';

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

type Props = {
  conversationId: string;
  /** The stored messages of a conversation opened from the history. */
  initialMessages?: UIMessage[];
  /** The request that started a new conversation, sent once on mount. */
  firstMessage?: Outgoing;
  onFirstMessageSent: () => void;
  /** The case the conversation is about, sent with every message. */
  chatCase?: ChatCase;
};

export function ChatView({ conversationId, initialMessages = [], firstMessage, onFirstMessageSent, chatCase }: Props) {
  const colors = useColors();
  const [{ transport, link }] = useState(() => createChatTransport(conversationId, initialMessages.at(-1)?.id, chatCase?.id));
  const [working, setWorking] = useState('');
  const dropped = useRef<() => void>(() => undefined);
  const [announce] = useState(createReplyAnnouncer);
  const chat = useChat({
    id: conversationId,
    messages: initialMessages,
    transport,
    onError: error => { if (isConnectionDrop(error)) dropped.current(); },
    // A stopped, dropped or failed turn is not an answer that arrived; a resumed one finishes again.
    onFinish: ({ message, isAbort, isDisconnect, isError }) => { if (!isAbort && !isDisconnect && !isError) void announce(message); },
    onData: part => {
      if (part.type === 'data-status' && part.data && typeof part.data === 'object' && 'label' in part.data) setWorking(String(part.data.label));
    },
  });
  const { sendMessage, regenerate, resumeStream, setMessages, status } = chat;
  const running = status === 'submitted' || status === 'streaming';
  useEffect(() => { if (!running) setWorking(''); }, [running]);
  // The SDK can render once with no messages before it hands over the stored ones; that render must not
  // erase the newest id the transport already has.
  useLayoutEffect(() => {
    const newest = chat.messages.at(-1)?.id;
    if (newest) link.shows(newest);
  }, [chat.messages, link]);

  const reconnection = useStreamReconnect({ conversationId, link, status, resumeStream, setMessages });
  useLayoutEffect(() => { dropped.current = () => void reconnection.dropped(); });

  // A conversation opened from the history may still have its turn running: follow it before sending anything.
  const [fresh] = useState(Boolean(firstMessage));
  const [resuming, setResuming] = useState(!fresh);
  useEffect(() => {
    if (fresh) return;
    let live = true;
    void resumeStream().finally(() => { if (live) setResuming(false); });
    return () => { live = false; };
  }, [fresh, resumeStream]);

  // The parent drops the first message once it is sent, so a remount of this screen never sends it again.
  const sentFirst = useRef(false);
  useEffect(() => {
    if (!firstMessage || sentFirst.current) return;
    sentFirst.current = true;
    onFirstMessageSent();
    void sendMessage(userMessage(firstMessage));
  }, [firstMessage, sendMessage, onFirstMessageSent]);

  async function stop() {
    await chat.stop();
    await stopTurn(conversationId);
  }

  // A decision runs the action on the server without a new turn. The SDK keeps its own copy of the answer in
  // progress, so the decisions live apart and are laid over every update: a later chunk cannot undo them.
  const [decisions, setDecisions] = useState<ReadonlyMap<string, ApprovalDecision>>(new Map());
  const approvalDecided = useCallback((approvalId: string, decision: ApprovalDecision) => {
    setDecisions(current => new Map(current).set(approvalId, decision));
  }, []);

  const error = reconnection.lost ? CONNECTION_LOST : chat.error && !isConnectionDrop(chat.error) ? chatErrorMessage(chat.error) : '';
  const messages = useMemo(() => [...(decisions.size ? applyApprovalDecisions(chat.messages, decisions) : chat.messages)].reverse(), [chat.messages, decisions]);
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        inverted
        data={messages}
        keyExtractor={message => message.id}
        renderItem={({ item, index }) => (
          <MessageBubble message={item} conversationId={conversationId} working={running && index === 0 && item.role === 'assistant' ? working : null} onApprovalDecided={approvalDecided}
            onRegenerate={index === 0 && !running && !resuming ? () => void regenerate({ messageId: item.id }) : undefined} />
        )}
        contentContainerStyle={{ padding: 16, gap: 16 }}
        keyboardShouldPersistTaps="handled"
        // Until the answer starts, the status line stands alone; then the answer carries it.
        ListHeaderComponent={running && messages[0]?.role !== 'assistant' ? <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedForeground, fontSize: 14 }}>{working || THINKING}</Text> : undefined}
      />
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16, paddingBottom: 8 }}>{error}</AlertText> : null}
      <Composer
        running={running}
        disabled={resuming}
        onSend={message => void sendMessage(userMessage(message))}
        onStop={() => void stop()}
        upload={file => uploadAttachment(conversationId, file)}
        conversationId={() => Promise.resolve(conversationId)}
        context={chatCase ? `No caso: ${chatCase.name}` : undefined}
      />
    </View>
  );
}
