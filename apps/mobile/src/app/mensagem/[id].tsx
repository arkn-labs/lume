import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Pressable, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PersonalMessage } from '@k5/contracts/messages/personal-chat';
import { Icon } from '@/components/icon';
import { MessageEntry } from '@/components/messages/message-entry';
import { PrimaryButton } from '@/components/primary-button';
import { listMessages, markRead, MessageRequestError, messageError, newMessageKey, peerName, sendMessage, type MessagePage } from '@/lib/messages';
import { useMessagePoll } from '@/lib/use-message-poll';
import { useColors } from '@/lib/theme';
import { NamedInput } from '@/components/named-input';
import { AlertText } from '@/components/alert-text';

/** The server's cap on a message. */
const MESSAGE_MAX = 20_000;
/** Within this distance of the newest message the person is reading it, so it is marked read. */
const NEAR_END = 80;

type SendAttempt = { clientMessageId: string; text: string; phase: 'sending' | 'unknown' | 'failed'; error: string };

/** The messages without repeats, the newest first, which is how the inverted list lays them out from the bottom. */
function mergeMessages(current: PersonalMessage[], incoming: PersonalMessage[]) {
  return [...new Map([...current, ...incoming].map(message => [message.id, message])).values()]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
}

/**
 * A conversation, as the web's: the messages read again every 8 s, the older ones as the person scrolls up, and the
 * box to write at the foot. The latest incoming message is marked read while the person is at the end. A send that
 * got no answer keeps its text and key, so "Conferir envio" sends the same message again and it lands once.
 */
export default function MensagemScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { id, nome } = useLocalSearchParams<{ id: string; nome?: string }>();
  const [history, setHistory] = useState<MessagePage | null>(null);
  const [error, setError] = useState('');
  const [paging, setPaging] = useState(false);
  const [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState('');
  const [attempt, setAttempt] = useState<SendAttempt | null>(null);
  const [awayFromEnd, setAwayFromEnd] = useState(false);
  const list = useRef<ComponentRef<typeof FlatList<PersonalMessage>>>(null);
  const nearEnd = useRef(true);
  const paged = useRef(false);
  const markedRead = useRef('');
  const reading = useRef(false);
  const current = useRef<MessagePage | null>(null);
  // Where the screen starts in the window, below the stack's header: the keyboard's padding has to count it.
  const frame = useRef<ComponentRef<typeof View>>(null);
  const [top, setTop] = useState(0);
  // Where the native header is glass over the screen (iOS 26) the frame starts under it; the oldest messages keep clear of it.
  const underHeader = Math.max(0, useHeaderHeight() - top);
  // With the keyboard open the box sits on it, so the room for the phone's navigation bar goes.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);

  const keep = (next: MessagePage) => { current.current = next; return next; };

  const read = useCallback(async (page: MessagePage | null) => {
    if (!page || page.thread.channel !== 'in_app' || !nearEnd.current || reading.current) return;
    const latest = page.messages.find(message => message.direction === 'incoming');
    if (!latest || markedRead.current === latest.id) return;
    reading.current = true;
    try {
      await markRead(id, latest.id);
      markedRead.current = latest.id;
    } catch {
      // The next read of the conversation tries again.
    } finally {
      reading.current = false;
    }
  }, [id]);

  const load = useCallback(async (signal: AbortSignal) => {
    try {
      const page = await listMessages(id, null, signal);
      if (signal.aborted) return;
      // Once older pages are on screen, the newest page's cursor would read them again.
      setHistory(previous => keep({ ...page, messages: mergeMessages(previous?.messages ?? [], page.messages), olderCursor: paged.current && previous ? previous.olderCursor : page.olderCursor }));
      setError('');
      await read(page);
    } catch (cause) {
      if (!signal.aborted) setError(messageError(cause));
    }
  }, [id, read]);
  useMessagePoll(load, revision);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  async function older() {
    if (!history?.olderCursor || paging) return;
    setPaging(true);
    try {
      const page = await listMessages(id, history.olderCursor);
      paged.current = true;
      setHistory(previous => keep({ ...page, messages: mergeMessages(previous?.messages ?? [], page.messages) }));
    } catch (cause) {
      setError(messageError(cause));
    } finally {
      setPaging(false);
    }
  }

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    nearEnd.current = event.nativeEvent.contentOffset.y < NEAR_END;
    setAwayFromEnd(!nearEnd.current);
    if (nearEnd.current) void read(current.current);
  }

  function toEnd() {
    nearEnd.current = true;
    setAwayFromEnd(false);
    list.current?.scrollToOffset({ offset: 0, animated: true });
    void read(current.current);
  }

  function edit(text: string) {
    setDraft(text);
    if (attempt?.phase === 'failed') setAttempt(null);
  }

  async function send() {
    if (attempt?.phase === 'sending') return;
    const text = attempt?.phase === 'unknown' ? attempt.text : draft.trim();
    if (!text) return;
    const next: SendAttempt = { clientMessageId: attempt?.clientMessageId ?? newMessageKey(), text, phase: 'sending', error: '' };
    setAttempt(next);
    try {
      const result = await sendMessage(id, next.clientMessageId, next.text);
      setAttempt(null);
      setDraft('');
      setHistory(previous => previous && keep({ ...previous, thread: result.thread, messages: mergeMessages(previous.messages, [result.message]) }));
      toEnd();
    } catch (cause) {
      const uncertain = cause instanceof MessageRequestError && cause.uncertain;
      // A refused message gets a new key on the next try; one that may have gone keeps its key and its text.
      setAttempt(uncertain ? { ...next, phase: 'unknown', error: messageError(cause) } : { ...next, clientMessageId: newMessageKey(), phase: 'failed', error: messageError(cause) });
    }
  }

  const thread = history?.thread;
  const shareFromVault = () => {
    if (!thread) return;
    router.push({ pathname: '/mensagem-compartilhar', params: { id, nome: peerName(thread), canal: thread.channel } });
  };
  const title = thread ? peerName(thread) : nome ?? 'Mensagens';
  const email = thread?.channel === 'email_outbound';
  const sending = attempt?.phase === 'sending';
  const unknown = attempt?.phase === 'unknown';
  const canSend = !sending && (unknown || Boolean(draft.trim()));
  const screen = <Stack.Screen options={{ title }} />;

  if (!history) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {screen}
        {error ? (
          <View style={{ padding: 16, gap: 16 }}>
            <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
            <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={refresh} />
          </View>
        ) : <ActivityIndicator accessibilityLabel="Carregando mensagens" color={colors.brand} style={{ flex: 1 }} />}
      </View>
    );
  }

  return (
    <View ref={frame} style={{ flex: 1 }} onLayout={() => frame.current?.measureInWindow((_x, y) => setTop(y))}>
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={top} style={{ flex: 1, backgroundColor: colors.background }}>
      {screen}
      <FlatList
        ref={list}
        inverted
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingVertical: 8 }}
        data={history.messages}
        keyExtractor={message => message.id}
        accessibilityLabel={`Mensagens com ${title}`}
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        scrollEventThrottle={100}
        onEndReached={() => void older()}
        onEndReachedThreshold={0.3}
        ListFooterComponent={(
          <View style={{ paddingHorizontal: 16, paddingTop: 16 + underHeader, paddingBottom: 8, gap: 4 }}>
            {paging ? <ActivityIndicator accessibilityLabel="Carregando mensagens anteriores" color={colors.brand} /> : null}
            {/* The conversation's own header at the top of its history, as the web's: the person's name over the e-mail. */}
            <Text accessibilityRole="header" numberOfLines={1} style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{title}</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>
              {email ? 'Suas mensagens saem por e-mail. Respostas por e-mail não aparecem aqui.' : thread?.channel === 'in_app' ? thread.peer.email : ''}
            </Text>
            {/* In the footer, which an inverted list draws at the top: its empty slot would be drawn mirrored. */}
            {history.messages.length === 0 ? <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingTop: 12 }}>Envie a primeira mensagem para iniciar a conversa.</Text> : null}
          </View>
        )}
        renderItem={({ item }) => <MessageEntry message={item} onChanged={refresh} />}
      />
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 + (typing ? 0 : bottom), gap: 8 }}>
        {awayFromEnd ? (
          <Pressable accessibilityRole="button" onPress={toEnd} hitSlop={{ top: 4, bottom: 4 }}
            style={({ pressed }) => ({ alignSelf: 'center', minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.accent : colors.card })}>
            <Icon name={{ ios: 'arrow.down', android: 'arrow_downward' }} color={colors.foreground} size={16} />
            <Text style={{ color: colors.foreground, fontSize: 13 }}>Mensagens recentes</Text>
          </Pressable>
        ) : null}
        {error && error !== attempt?.error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
        {attempt?.error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{attempt.error}</AlertText> : null}
        {unknown ? <Text style={{ color: colors.foreground, fontSize: 14 }}>O envio ainda não foi confirmado. Confira esta mensagem antes de escrever outra.</Text> : null}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, borderWidth: 1, borderColor: colors.input, borderRadius: 14, backgroundColor: colors.card, paddingLeft: 4, paddingRight: 6, paddingVertical: 6 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Compartilhar do Cofre" onPress={shareFromVault} hitSlop={2}
            style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.accent : 'transparent' })}>
            <Icon name={{ ios: 'paperclip', android: 'attach_file' }} color={colors.mutedForeground} size={20} />
          </Pressable>
          <NamedInput name={`Mensagem para ${title}`} value={draft} onChangeText={edit} editable={!sending && !unknown} multiline maxLength={MESSAGE_MAX}
            placeholder={email ? 'Escreva um e-mail' : 'Escreva uma mensagem'} placeholderTextColor={colors.subtleForeground}
            style={{ flex: 1, minHeight: 36, maxHeight: 144, paddingVertical: 8, fontSize: 16, color: colors.foreground, opacity: sending || unknown ? 0.6 : 1 }} />
          <Pressable accessibilityRole="button" accessibilityLabel={sending ? 'Enviando…' : unknown ? 'Conferir envio' : email ? 'Enviar por e-mail' : 'Enviar'}
            accessibilityState={{ disabled: !canSend, busy: sending }} disabled={!canSend} onPress={() => void send()} hitSlop={2}
            style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, opacity: !canSend ? 0.45 : pressed ? 0.8 : 1 })}>
            {sending ? <ActivityIndicator color={colors.primaryForeground} /> : <Icon name={{ ios: 'arrow.up', android: 'arrow_upward' }} color={colors.primaryForeground} size={20} />}
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
    </View>
  );
}
