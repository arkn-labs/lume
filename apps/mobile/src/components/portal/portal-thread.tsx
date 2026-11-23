import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, AppState, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import type { PortalThread as Thread } from '@k5/contracts/client-portal/work-contracts';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { loadThread, markPortalRead, newPortalKey, sendPortalMessage } from '@/lib/portal';
import { useColors } from '@/lib/theme';
import { ActionResult, dateTime, useAction } from './portal-kit';
import { AlertText } from '@/components/alert-text';

/** As the web's Thread: it reads again every 20 seconds while the app is in front. */
const POLL_MS = 20_000;
const THREAD_HEIGHT = 420;

/**
 * The conversation with the client, as the web's Thread on the office's side: the office's own messages are the
 * muted bubbles on the right, the client's have none. The client's unread messages are marked as read.
 */
export function PortalThread({ clientId, clientName, onRead }: { clientId: string; clientName: string; onRead: () => void }) {
  const colors = useColors();
  const [thread, setThread] = useState<Thread | null>(null);
  const [loadError, setLoadError] = useState('');
  const [body, setBody] = useState('');
  const [tick, setTick] = useState(0);
  const attempt = useRef(newPortalKey());
  const marked = useRef(0);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const action = useAction();

  const apply = useCallback((next: Thread) => {
    setThread(next);
    setLoadError('');
    if (next.unread > 0 && marked.current !== next.unread) {
      marked.current = next.unread;
      markPortalRead(clientId).then(onRead).catch(() => { marked.current = 0; });
    } else if (next.unread === 0) { marked.current = 0; onRead(); }
  }, [clientId, onRead]);

  useEffect(() => {
    let live = true;
    loadThread(clientId).then(next => { if (live) apply(next); })
      .catch(cause => { if (live) setLoadError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar a conversa.'); });
    return () => { live = false; };
  }, [clientId, apply, tick]);
  useEffect(() => {
    const timer = setInterval(() => { if (AppState.currentState === 'active') setTick(value => value + 1); }, POLL_MS);
    return () => clearInterval(timer);
  }, []);

  const send = () => void action.run(async () => {
    const text = body.trim();
    if (!text) return;
    await sendPortalMessage(clientId, text, attempt.current);
    setBody('');
    attempt.current = newPortalKey();
    setTick(value => value + 1);
  });

  return (
    <View style={{ gap: 12 }}>
      <ScrollView ref={scroller} nestedScrollEnabled accessibilityLabel="Conversa" style={{ maxHeight: THREAD_HEIGHT, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}
        contentContainerStyle={{ padding: 12, gap: 12 }} onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}>
        {loadError ? <AlertText style={{ color: colors.destructive, fontSize: 15, paddingVertical: 16 }}>{loadError}</AlertText>
          : !thread ? <ActivityIndicator accessibilityLabel="Carregando a conversa…" color={colors.brand} style={{ paddingVertical: 16 }} />
          : !thread.messages.length ? <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingVertical: 16 }}>Nenhuma mensagem ainda. Escreva abaixo para {clientName}.</Text>
          : thread.messages.map(message => {
            const own = message.from === 'office';
            return (
              <View key={message.id} style={{ gap: 4, alignItems: own ? 'flex-end' : 'flex-start' }}>
                <Text selectable style={[{ maxWidth: '85%', color: colors.foreground, fontSize: 15, lineHeight: 22 }, own ? { backgroundColor: colors.muted, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8, overflow: 'hidden' } : { paddingHorizontal: 4 }]}>
                  {message.body}
                </Text>
                <Text style={{ color: colors.mutedForeground, fontSize: 12, paddingHorizontal: 4 }}>
                  {own ? 'Você' : message.senderName} · {dateTime(message.createdAt)}{own && message.readAt ? ' · lida' : ''}
                </Text>
              </View>
            );
          })}
      </ScrollView>
      <TextField label={`Mensagem para ${clientName}`} value={body} onChangeText={setBody} editable={!action.pending} multiline maxLength={4000} placeholder="Escreva sua mensagem"
        style={{ minHeight: 88, paddingTop: 12, textAlignVertical: 'top' }} />
      <PrimaryButton label="Enviar mensagem" busyLabel="Enviando…" busy={action.pending} disabled={!body.trim()} onPress={send} />
      <ActionResult error={action.error} notice={action.notice} />
    </View>
  );
}
