import { Stack, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Pressable, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { messageDate } from '@k5/contracts/messages/display';
import type { ConnectionStatus, HistoryPage, InboxMessage, UploadedAttachment } from '@k5/contracts/whatsapp';
import {
  attemptMessage, composeBlock, contactName, isAudio, isConnected, mergeMessages, SEND_UNAVAILABLE, SEND_UNCERTAIN, sendCheckable, sendLanded, sendUnresolved,
  textLimitFor, type SendAttempt, type SendIntent,
} from '@k5/contracts/whatsapp-display';
import { Icon } from '@/components/icon';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { AttachmentLine, WhatsAppMessage } from '@/components/whatsapp/whatsapp-message';
import { newMessageKey } from '@/lib/messages';
import { pickFiles } from '@/lib/pick-file';
import { useMessagePoll } from '@/lib/use-message-poll';
import { useColors } from '@/lib/theme';
import { getStatus, listMessages, sendMessage, uploadAttachment, WhatsAppRequestError, whatsappError } from '@/lib/whatsapp';
import { NamedInput } from '@/components/named-input';
import { AlertText } from '@/components/alert-text';

/** Within this distance of the newest message the person is at the end of the conversation. */
const NEAR_END = 80;
/** The box takes a text's limit even while an audio allows none, so a text already written stays whole. */
const TEXT_MAX = textLimitFor(undefined);
const ONE_FILE = 'Cada mensagem leva um arquivo: o primeiro foi anexado.';

const isOpen = (closesAt: string | null, now: number) => closesAt !== null && Date.parse(closesAt) > now;

/**
 * A WhatsApp conversation, as the web's: the messages read again every 8 s, the older ones on request, and the box
 * to answer at the foot while WhatsApp's 24-hour window is open. A send that got no answer keeps its text and key,
 * so "Verificar este envio" asks again and the message lands once.
 */
export default function WhatsAppConversationScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { id, nome } = useLocalSearchParams<{ id: string; nome?: string }>();
  const [history, setHistory] = useState<HistoryPage | null>(null);
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [error, setError] = useState('');
  const [connectionError, setConnectionError] = useState('');
  const [paging, setPaging] = useState(false);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<UploadedAttachment | undefined>();
  const [uploading, setUploading] = useState(false);
  const [uploadNote, setUploadNote] = useState('');
  const [attempt, setAttempt] = useState<SendAttempt | undefined>();
  const [awayFromEnd, setAwayFromEnd] = useState(false);
  const list = useRef<ComponentRef<typeof FlatList<InboxMessage>>>(null);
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

  const load = useCallback(async (signal: AbortSignal) => {
    setNow(Date.now());
    await Promise.all([
      getStatus(signal)
        .then(next => { if (!signal.aborted) { setStatus(next); setConnectionError(''); } })
        .catch(cause => { if (!signal.aborted) setConnectionError(whatsappError(cause)); }),
      listMessages(id, null, signal)
        .then(page => {
          if (signal.aborted) return;
          // The newest page's cursor would read again the older pages already on screen.
          setHistory(previous => ({ ...page, items: mergeMessages(previous?.items ?? [], page.items), nextCursor: previous ? previous.nextCursor : page.nextCursor }));
          setError('');
        })
        .catch(cause => { if (!signal.aborted) setError(whatsappError(cause)); }),
    ]);
  }, [id]);
  useMessagePoll(load, revision);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  async function older() {
    if (!history?.nextCursor || paging) return;
    setPaging(true);
    try {
      const page = await listMessages(id, history.nextCursor);
      setHistory(previous => previous && ({ ...previous, items: mergeMessages(page.items, previous.items), nextCursor: page.nextCursor }));
    } catch (cause) {
      setError(whatsappError(cause));
    } finally {
      setPaging(false);
    }
  }

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setAwayFromEnd(event.nativeEvent.contentOffset.y >= NEAR_END);
  }

  function toEnd() {
    setAwayFromEnd(false);
    list.current?.scrollToOffset({ offset: 0, animated: true });
  }

  const thread = history?.thread;
  const connected = isConnected(status);
  const windowOpen = isOpen(thread?.windowClosesAt ?? null, now);
  const allowed = connected && Boolean(history?.canSend) && windowOpen;
  const unresolved = sendUnresolved(attempt);
  const audio = isAudio(attachment);
  const limit = textLimitFor(attachment);
  // Until the connection is known nothing is said about it, unless reading it failed.
  const block = status ? composeBlock({ connected, loaded: Boolean(history), windowOpen, canSend: Boolean(history?.canSend) }) : connectionError;
  const sending = attempt?.kind === 'sending';
  const canWrite = allowed && !unresolved;
  const canSubmit = canWrite && !uploading && Boolean(draft.trim() || attachment) && draft.trim().length <= limit;

  async function send(intent: SendIntent, check = false) {
    if (sending) return;
    // The window may have closed since the last read: say so before the server does.
    if (!check && (!connected || !isOpen(thread?.windowClosesAt ?? null, Date.now()))) {
      setAttempt({ kind: 'failed', intent, error: SEND_UNAVAILABLE });
      return;
    }
    setAttempt({ kind: 'sending', intent });
    try {
      const receipt = await sendMessage(intent);
      setAttempt({ kind: 'receipt', intent, receipt });
      if (sendLanded(receipt)) {
        setDraft(current => (current.trim() === intent.text ? '' : current));
        setAttachment(current => (current?.id === intent.attachmentId ? undefined : current));
        toEnd();
      }
      refresh();
    } catch (cause) {
      const uncertain = !(cause instanceof WhatsAppRequestError) || cause.uncertain;
      setAttempt({ kind: uncertain ? 'uncertain' : 'failed', intent, error: uncertain ? SEND_UNCERTAIN : whatsappError(cause) });
    }
  }

  function submit() {
    if (!canSubmit) return;
    void send({ threadId: id, text: draft.trim(), idempotencyKey: newMessageKey(), ...(attachment && { attachmentId: attachment.id }) });
  }

  async function attach() {
    if (uploading) return;
    const picked = await pickFiles();
    if (typeof picked === 'string') { setUploadNote(picked); return; }
    const [file, ...others] = picked;
    if (!file) return;
    setUploading(true);
    setUploadNote('');
    try {
      setAttachment(await uploadAttachment(id, file));
      if (others.length) setUploadNote(ONE_FILE);
    } catch (cause) {
      setUploadNote(whatsappError(cause));
    } finally {
      setUploading(false);
    }
  }

  // The server sends the oldest first; the inverted list lays them out from the bottom, newest first.
  const newestFirst = useMemo(() => [...(history?.items ?? [])].reverse(), [history?.items]);
  const title = thread ? contactName(thread) : nome ?? 'WhatsApp';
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

  const quiet = { color: colors.mutedForeground, fontSize: 13 } as const;
  const round = { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' } as const;

  return (
    <View ref={frame} style={{ flex: 1 }} onLayout={() => frame.current?.measureInWindow((_x, y) => setTop(y))}>
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={top} style={{ flex: 1, backgroundColor: colors.background }}>
      {screen}
      <FlatList
        ref={list}
        inverted
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingVertical: 8 }}
        data={newestFirst}
        keyExtractor={message => message.id}
        accessibilityLabel={`Mensagens com ${title}`}
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        scrollEventThrottle={100}
        ListFooterComponent={(
          <View style={{ paddingHorizontal: 16, paddingTop: 16 + underHeader, paddingBottom: 8, gap: 8 }}>
            {/* The conversation's own header at the top of its history, as the web's: the contact over the answer window. */}
            <View style={{ gap: 4 }}>
              <Text accessibilityRole="header" numberOfLines={1} style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{title}</Text>
              <Text style={quiet}>{windowOpen && history.thread.windowClosesAt ? `Respostas pelo Lume até ${messageDate(history.thread.windowClosesAt)}` : 'Prazo de resposta encerrado'}</Text>
            </View>
            {history.thread.historyComplete ? null : <Text style={quiet}>Parte do histórico ainda não foi carregada.</Text>}
            {/* A button, as the web's: while WhatsApp is still handing over the history the cursor stays the same, and reading on scroll would not stop. */}
            {history.nextCursor ? <QuietButton bare label={paging ? 'Carregando…' : 'Carregar mensagens anteriores'} disabled={paging} onPress={() => void older()} /> : null}
            {/* In the footer, which an inverted list draws at the top: its empty slot would be drawn mirrored. */}
            {history.items.length === 0 ? <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingTop: 4 }}>Nenhuma mensagem disponível nesta conversa.</Text> : null}
          </View>
        )}
        renderItem={({ item }) => <WhatsAppMessage message={item} contact={title} />}
      />
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 + (typing ? 0 : bottom), gap: 8 }}>
        {awayFromEnd ? (
          <Pressable accessibilityRole="button" onPress={toEnd} hitSlop={{ top: 4, bottom: 4 }}
            style={({ pressed }) => ({ alignSelf: 'center', minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.accent : colors.card })}>
            <Icon name={{ ios: 'arrow.down', android: 'arrow_downward' }} color={colors.foreground} size={16} />
            <Text style={{ color: colors.foreground, fontSize: 13 }}>Mensagens recentes</Text>
          </Pressable>
        ) : null}
        {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
        {block ? <Text style={quiet}>{block}</Text> : null}
        <View style={{ borderWidth: 1, borderColor: colors.input, borderRadius: 14, backgroundColor: colors.card, paddingLeft: 4, paddingRight: 6, paddingVertical: 6, gap: 4 }}>
          {attachment ? (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingLeft: 10 }}>
              <View style={{ flex: 1 }}><AttachmentLine file={attachment} /></View>
              <Pressable accessibilityRole="button" accessibilityLabel="Remover anexo" accessibilityState={{ disabled: unresolved || uploading }} disabled={unresolved || uploading} onPress={() => setAttachment(undefined)} hitSlop={2}
                style={({ pressed }) => ({ ...round, backgroundColor: pressed ? colors.accent : 'transparent', opacity: unresolved || uploading ? 0.45 : 1 })}>
                <Icon name={{ ios: 'xmark', android: 'close' }} color={colors.mutedForeground} size={18} />
              </Pressable>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={uploading ? 'Anexando…' : 'Anexar'} accessibilityState={{ disabled: !canWrite || uploading, busy: uploading }} disabled={!canWrite || uploading} onPress={() => void attach()} hitSlop={2}
              style={({ pressed }) => ({ ...round, backgroundColor: pressed ? colors.accent : 'transparent', opacity: !canWrite ? 0.45 : 1 })}>
              {uploading ? <ActivityIndicator color={colors.mutedForeground} /> : <Icon name={{ ios: 'paperclip', android: 'attach_file' }} color={colors.mutedForeground} size={20} />}
            </Pressable>
            <NamedInput name={`Mensagem para ${title}`} value={draft} onChangeText={setDraft} editable={canWrite && !audio} multiline maxLength={limit || TEXT_MAX}
              placeholder={audio ? 'Áudio sem legenda' : 'Escreva uma mensagem'} placeholderTextColor={colors.subtleForeground}
              style={{ flex: 1, minHeight: 36, maxHeight: 144, paddingVertical: 8, fontSize: 16, color: colors.foreground, opacity: canWrite && !audio ? 1 : 0.6 }} />
            <Pressable accessibilityRole="button" accessibilityLabel={sending ? 'Enviando…' : 'Enviar'} accessibilityState={{ disabled: !canSubmit, busy: sending }} disabled={!canSubmit} onPress={submit} hitSlop={2}
              style={({ pressed }) => ({ ...round, backgroundColor: colors.primary, opacity: !canSubmit ? 0.45 : pressed ? 0.8 : 1 })}>
              {sending ? <ActivityIndicator color={colors.primaryForeground} /> : <Icon name={{ ios: 'arrow.up', android: 'arrow_upward' }} color={colors.primaryForeground} size={20} />}
            </Pressable>
          </View>
        </View>
        <Text style={{ color: colors.subtleForeground, fontSize: 12, textAlign: 'right' }}>
          {audio ? 'Envie o áudio sem texto.' : `${draft.length.toLocaleString('pt-BR')} de ${limit.toLocaleString('pt-BR')}`}
        </Text>
        {audio && draft.trim() ? (
          <View style={{ gap: 2 }}>
            <Text accessibilityLiveRegion="polite" style={quiet}>Remova o áudio para enviar o texto já escrito, ou limpe o texto para enviar só o áudio.</Text>
            <QuietButton bare label="Limpar texto" onPress={() => setDraft('')} />
          </View>
        ) : null}
        {uploadNote ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{uploadNote}</AlertText> : null}
        {attempt ? (
          <View style={{ gap: 4 }}>
            <Text accessibilityLiveRegion="polite" style={{ color: attempt.kind === 'failed' ? colors.destructive : colors.mutedForeground, fontSize: 14 }}>{attemptMessage(attempt)}</Text>
            {sendCheckable(attempt) ? <QuietButton label="Verificar este envio" onPress={() => void send(attempt.intent, true)} /> : null}
          </View>
        ) : null}
      </View>
    </KeyboardAvoidingView>
    </View>
  );
}
