import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { Text } from '@/components/text';
import { messageWhen } from '@k5/contracts/messages/display';
import type { ConnectionStatus, Thread, ThreadPage } from '@k5/contracts/whatsapp';
import { connectionNotice, contactName, isConnected, mergeThreads } from '@k5/contracts/whatsapp-display';
import { Row } from '@/components/agenda/agenda-rows';
import { Icon } from '@/components/icon';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { openIntegrations } from '@/lib/google';
import { useMessagePoll } from '@/lib/use-message-poll';
import { useColors } from '@/lib/theme';
import { getStatus, listThreads, requestSync, whatsappError } from '@/lib/whatsapp';
import { AlertText } from '@/components/alert-text';
import { TAB_BAR_SCROLL } from '@/components/shell/glass-tabs';

const glyph = { ios: 'bubble.left', android: 'chat_bubble' } as const;

const openThread = (thread: Thread) => router.push({ pathname: '/whatsapp/[id]', params: { id: thread.id, nome: contactName(thread) } });

/** A conversation in the list, as the web's: the contact, the last message under it, the time at the end, the dot while unread. */
function ThreadRow({ thread }: { thread: Thread }) {
  const colors = useColors();
  const title = contactName(thread);
  const detail = thread.lastText || 'Mensagem sem texto';
  const when = messageWhen(thread.lastMessageAt);
  const unread = thread.unreadCount > 0 ? `, ${thread.unreadCount} ${thread.unreadCount === 1 ? 'não lida' : 'não lidas'}` : '';
  return (
    <Row lead={<View style={{ width: 52, alignItems: 'center' }}><Icon name={glyph} color={colors.mutedForeground} /></View>}
      title={title} detail={detail} meta={when} urgent={thread.unreadCount > 0} label={`${title}${unread}, ${detail}, ${when}`}
      onPress={() => openThread(thread)} />
  );
}

/**
 * WhatsApp, as the web's page on a phone: the clients' conversations with the office's number, the most recent
 * first, read again every 8 s while on view. Connecting the number stays on the site, in Integrações.
 */
export default function WhatsAppScreen() {
  const colors = useColors();
  const [threads, setThreads] = useState<ThreadPage | null>(null);
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [error, setError] = useState('');
  const [connectionError, setConnectionError] = useState('');
  const [sync, setSync] = useState<'idle' | 'requesting' | 'queued'>('idle');
  const [syncError, setSyncError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [paging, setPaging] = useState(false);
  const [revision, setRevision] = useState(0);
  const paged = useRef(false);

  const load = useCallback(async (signal: AbortSignal) => {
    await Promise.all([
      getStatus(signal)
        .then(next => { if (!signal.aborted) { setStatus(next); setConnectionError(''); } })
        .catch(cause => { if (!signal.aborted) setConnectionError(whatsappError(cause)); }),
      listThreads(null, signal)
        .then(page => {
          if (signal.aborted) return;
          // Once older pages are on screen, the first page's cursor would read them again.
          setThreads(current => ({ ...page, items: mergeThreads(current?.items ?? [], page.items), nextCursor: paged.current && current ? current.nextCursor : page.nextCursor }));
          setError('');
        })
        .catch(cause => { if (!signal.aborted) setError(whatsappError(cause)); }),
    ]);
  }, []);
  useMessagePoll(load, revision);

  async function refresh() {
    setRefreshing(true);
    await load(new AbortController().signal);
    setRefreshing(false);
  }

  async function more() {
    if (!threads?.nextCursor || paging) return;
    setPaging(true);
    try {
      const page = await listThreads(threads.nextCursor);
      paged.current = true;
      setThreads(current => current && ({ ...current, items: mergeThreads(current.items, page.items), nextCursor: page.nextCursor }));
    } catch (cause) {
      setError(whatsappError(cause));
    } finally {
      setPaging(false);
    }
  }

  async function synchronize() {
    if (sync === 'requesting') return;
    setSync('requesting');
    setSyncError('');
    try {
      const result = await requestSync();
      setSync(result.queued ? 'queued' : 'idle');
      setRevision(value => value + 1);
    } catch (cause) {
      setSync('idle');
      setSyncError(whatsappError(cause));
    }
  }

  const connected = isConnected(status);
  const notice = connectionNotice(status);
  const syncPending = sync === 'requesting' || threads?.syncState === 'pending';
  // Without a connected number the conversations cannot be read, and the notice already says why.
  const readError = notice ? '' : error;
  const alert = syncError || connectionError || (threads ? readError : '');
  const quiet = { color: colors.mutedForeground, fontSize: 14 } as const;

  const header = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Conversas dos clientes com o escritório</Text>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>WhatsApp</Text>
      </View>
      {alert ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{alert}</AlertText> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 14 }}>{notice}</Text> : null}
      {/* Connecting takes the person to WhatsApp and back to the site, so the app opens Integrações there. */}
      {notice && status?.enabled ? <QuietButton label="Abrir Integrações" onPress={() => void openIntegrations()} /> : null}
      {sync === 'queued' && !syncPending ? <Text accessibilityLiveRegion="polite" style={quiet}>Sincronização solicitada. As conversas serão atualizadas aqui.</Text> : null}
      {threads?.syncState === 'error' ? (
        <View style={{ gap: 8 }}>
          <Text style={quiet}>Não foi possível atualizar as conversas.</Text>
          <QuietButton label={syncPending ? 'Atualizando…' : 'Tentar novamente'} disabled={!connected || syncPending} onPress={() => void synchronize()} />
        </View>
      ) : null}
    </View>
  );

  if (!threads) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {header}
        {readError ? (
          <View style={{ padding: 16, gap: 16 }}>
            <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{readError}</AlertText>
            <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => setRevision(value => value + 1)} />
          </View>
        ) : notice ? null : <ActivityIndicator accessibilityLabel="Carregando conversas" color={colors.brand} style={{ flex: 1 }} />}
      </View>
    );
  }

  return (
    <FlatList {...TAB_BAR_SCROLL}
      style={{ flex: 1, backgroundColor: colors.background }}
      data={threads.items}
      keyExtractor={thread => thread.id}
      accessibilityLabel="Conversas do WhatsApp"
      ListHeaderComponent={header}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      onEndReached={() => void more()}
      onEndReachedThreshold={0.5}
      ListFooterComponent={paging ? <ActivityIndicator accessibilityLabel="Carregando mais conversas" color={colors.brand} style={{ padding: 16 }} /> : undefined}
      ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>
        {threads.syncState === 'pending' ? 'Buscando as primeiras conversas…' : 'As mensagens recebidas aparecerão aqui automaticamente.'}
      </Text>}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 52 }} />}
      renderItem={({ item }) => <ThreadRow thread={item} />}
    />
  );
}
