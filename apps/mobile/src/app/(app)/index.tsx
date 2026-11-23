import type { UIMessage } from 'ai';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, View } from 'react-native';
import { Text } from '@/components/text';
import { storedMessageScope } from '@k5/contracts/chat-scope';
import { settleFirstMessage, type DraftConversation } from '@k5/contracts/first-message';
import { sendAway, type ChatCase, type Outgoing } from '@/lib/chat-transport';
import { AiNotice } from '@/components/chat/ai-notice';
import { ChatView } from '@/components/chat/chat-view';
import { Composer } from '@/components/chat/composer';
import { CaseScope } from '@/components/inicio/case-scope';
import { Inicio } from '@/components/inicio/inicio';
import { useAiNotice } from '@/lib/ai-notice';
import { ApiRequestError } from '@/lib/api';
import { uploadAttachment, type PickedFile } from '@/lib/attachments';
import { useConversationChanges } from '@/lib/conversation-changes';
import { createConversation, loadMessages } from '@/lib/conversations';
import { usePhoneBarHeight } from '@/components/shell/phone-bar';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/** The server's `conversationTitle`: the first message's text, cut to this length. */
const CONVERSATION_TITLE_LENGTH = 80;

/**
 * A new conversation exists on the server only once the person sends the first message; `sending` is its draft
 * while the server creates it.
 */
type Current =
  // `picked`: the case was chosen in Início's "Caso ou pasta", so Início stays; one from a case's "Perguntar ao Lume" does not.
  | { state: 'new'; chatCase?: ChatCase; picked?: boolean; sending?: DraftConversation }
  | { state: 'loading'; conversationId: string }
  | { state: 'open'; conversationId: string; messages?: UIMessage[]; firstMessage?: Outgoing; chatCase?: ChatCase; title?: string };

function errorText(cause: unknown, fallback: string) {
  return cause instanceof ApiRequestError ? cause.message : fallback;
}

/** A conversation keeps the case of its last request, as the web reads it; the server's label names the case. */
function caseOf(messages: UIMessage[]): ChatCase | undefined {
  const scope = storedMessageScope(messages.findLast(message => message.role === 'user'));
  return scope?.caseId ? { id: scope.caseId, name: scope.label.split(' · ')[0] || 'Caso' } : undefined;
}

/** The web shows the AI notice in place of the chat until the person accepts it; so does the app. */
export default function LumeTab() {
  const { notice, check, accepted } = useAiNotice();
  return notice.state === 'accepted' ? <LumeConversation /> : <AiNotice notice={notice} onRetry={check} onAccepted={accepted} />;
}

function LumeConversation() {
  const colors = useColors();
  const navigation = useNavigation();
  const barHeight = usePhoneBarHeight();
  const { conversa, titulo, caso, casoNome, novo } = useLocalSearchParams<{ conversa?: string; titulo?: string; caso?: string; casoNome?: string; novo?: string }>();
  const [current, setCurrent] = useState<Current>({ state: 'new' });
  const [error, setError] = useState('');
  const [composing, setComposing] = useState(false);

  // The history opens a conversation through the `conversa` parameter.
  useEffect(() => {
    if (!conversa) return;
    let live = true;
    setError('');
    draft.current = null;
    setCurrent({ state: 'loading', conversationId: conversa });
    loadMessages(conversa)
      .then(messages => { if (live) setCurrent({ state: 'open', conversationId: conversa, messages, chatCase: caseOf(messages) }); })
      .catch(cause => {
        if (!live) return;
        setError(errorText(cause, 'Não foi possível abrir a conversa. Tente novamente.'));
        setCurrent({ state: 'new' });
        // Left behind, the parameter would make the history's next tap on this same conversation do nothing, and a
        // first message sent meanwhile would then open over that choice.
        router.setParams({ conversa: undefined, titulo: undefined });
      });
    return () => { live = false; };
  }, [conversa]);

  // "Perguntar ao Lume" on a case starts a new conversation about it through `caso`.
  useEffect(() => {
    if (!caso) return;
    setError('');
    draft.current = null;
    setCurrent({ state: 'new', chatCase: { id: caso, name: casoNome || 'Caso' } });
    router.setParams({ caso: undefined, casoNome: undefined, conversa: undefined });
  }, [caso, casoNome]);

  // A file attached before the first message needs the conversation already: it is created then, once,
  // and the first message goes to that same conversation. Leaving the new request drops its draft.
  const draft = useRef<DraftConversation | null>(null);
  function draftConversation() {
    draft.current ??= createConversation().then(conversation => conversation.id);
    return draft.current;
  }

  // A draft the server could not create is dropped, so the next try creates it again; true while it was on screen.
  function dropFailed(pending: DraftConversation) {
    if (draft.current !== pending) return false;
    draft.current = null;
    return true;
  }

  function draftedId() {
    const pending = draftConversation();
    return pending.catch(cause => {
      dropFailed(pending);
      throw cause;
    });
  }

  async function uploadDrafted(file: PickedFile) {
    return uploadAttachment(await draftedId(), file);
  }

  // The server titles a conversation with its first message's text; the bar shows it at once. The title
  // travels with this conversation, so it never names another one opened meanwhile.
  function openFirst(conversationId: string, message: Outgoing, chatCase?: ChatCase) {
    draft.current = null;
    const title = message.text.slice(0, CONVERSATION_TITLE_LENGTH) || undefined;
    setCurrent({ state: 'open', conversationId, firstMessage: message, chatCase, title });
  }

  async function start(message: Outgoing) {
    const chatCase = current.state === 'new' ? current.chatCase : undefined;
    const pending = draftConversation();
    setCurrent(value => (value.state === 'new' ? { ...value, sending: pending } : value));
    setError('');
    try {
      await settleFirstMessage(pending, {
        onScreen: () => draft.current,
        open: conversationId => openFirst(conversationId, message, chatCase),
        sendAway: conversationId => sendAway(conversationId, message, chatCase?.id),
      });
    } catch (cause) {
      if (dropFailed(pending)) setError(errorText(cause, 'Não foi possível abrir a conversa. Tente novamente.'));
      else setError(errorText(cause, 'A mensagem anterior não foi enviada. Tente novamente.'));
    } finally {
      setCurrent(value => (value.state === 'new' && value.sending === pending ? { state: 'new', chatCase: value.chatCase, picked: value.picked } : value));
    }
  }

  // "Caso ou pasta" on Início: the case the first message goes with, as the conversation's case.
  function pickCase(chatCase: ChatCase | undefined) {
    setCurrent(value => (value.state === 'new' ? { ...value, chatCase, picked: true } : value));
  }

  function startOver() {
    setError('');
    draft.current = null;
    setCurrent({ state: 'new' });
    router.setParams({ conversa: undefined, titulo: undefined });
  }

  // The conversation on screen renamed or excluded from the menu or the history: the bar takes the new name, and
  // an excluded one gives way to a new request.
  useConversationChanges(change => {
    if (current.state === 'new' || current.conversationId !== change.id) return;
    if (change.type === 'deleted') startOver();
    else {
      setCurrent(value => (value.state === 'open' && value.conversationId === change.id ? { ...value, title: change.title } : value));
      router.setParams({ titulo: change.title });
    }
  });

  // "Novo pedido" in the top bar or the menu sends a fresh `novo`, from any screen.
  const lastNew = useRef(novo);
  useEffect(() => {
    if (!novo || novo === lastNew.current) return;
    lastNew.current = novo;
    startOver();
    router.setParams({ novo: undefined });
  }, [novo]);

  // The bar names the conversation on screen, as the web's: its title, "Nova conversa" until it has one; the new
  // request is the web's Início, or "Lume" when it is about a case.
  const onInicio = current.state === 'new' && (!current.chatCase || Boolean(current.picked));
  const title = current.state === 'new' ? (onInicio ? 'Início' : 'Lume') :(current.state === 'open' && current.title) || titulo || 'Nova conversa';
  useEffect(() => { navigation.setOptions({ title }); }, [navigation, title]);

  const firstMessageSent = useCallback(() => setCurrent(value => (value.state === 'open' ? { ...value, firstMessage: undefined } : value)), []);

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={barHeight} style={{ flex: 1, backgroundColor: colors.background }}>
      {current.state === 'loading' && <ActivityIndicator accessibilityLabel="Abrindo a conversa…" color={colors.brand} style={{ flex: 1 }} />}
      {current.state === 'open' && (
        <ChatView key={current.conversationId} conversationId={current.conversationId} initialMessages={current.messages} firstMessage={current.firstMessage} onFirstMessageSent={firstMessageSent} chatCase={current.chatCase} />
      )}
      {current.state === 'new' && (onInicio ? (
        // Início's field, at the top as on the web: the same Composer and the same `start` as the field at the foot.
        <Inicio composing={composing} composer={(
          <View style={{ gap: 8 }}>
            <Composer
              running={false}
              disabled={Boolean(current.sending)}
              onSend={message => void start(message)}
              onStop={() => undefined}
              upload={uploadDrafted}
              conversationId={draftedId}
              onComposingChange={setComposing}
              top={{ scope: <CaseScope value={current.chatCase} onChange={pickCase} /> }}
            />
            {error ? <AlertText style={{ color: colors.destructive, fontSize: 13, paddingHorizontal: 4 }}>{error}</AlertText> : null}
          </View>
        )} />
      ) : (
        <>
          <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 8 }}>
            <Text style={{ color: colors.foreground, fontSize: 20, fontWeight: '600' }}>Como posso ajudar?</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 16 }}>Pergunte sobre um caso, peça uma peça ou uma pesquisa.</Text>
          </View>
          {error ? <AlertText style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16, paddingBottom: 8 }}>{error}</AlertText> : null}
          <Composer
            running={false}
            disabled={Boolean(current.sending)}
            onSend={message => void start(message)}
            onStop={() => undefined}
            upload={uploadDrafted}
            conversationId={draftedId}
            context={current.chatCase ? `No caso: ${current.chatCase.name}` : undefined}
            onComposingChange={setComposing}
          />
        </>
      ))}
    </KeyboardAvoidingView>
  );
}
