import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, Text, View } from 'react-native';
import type { PersonalThread } from '@k5/contracts/messages/personal-chat';
import { messageWhen } from '@k5/contracts/messages/display';
import { Row } from '@/components/agenda/agenda-rows';
import { Choices } from '@/components/choice-field';
import { Icon } from '@/components/icon';
import { OutlineAction } from '@/components/outline-action';
import { PrimaryButton } from '@/components/primary-button';
import { listThreads, mergeThreads, messageError, peerName, type ThreadPage } from '@/lib/messages';
import { useMessagePoll } from '@/lib/use-message-poll';
import { useColors } from '@/lib/theme';
import { getStatus } from '@/lib/whatsapp';

const glyphs = {
  in_app: { ios: 'bubble.left.and.bubble.right', android: 'forum' },
  email_outbound: { ios: 'envelope', android: 'mail' },
} as const;

type Channel = 'messages' | 'email' | 'whatsapp';
const channels: { value: Channel; label: string }[] = [{ value: 'messages', label: 'Mensagens' }, { value: 'email', label: 'E-mails' }];
const whatsappChannel = { value: 'whatsapp', label: 'WhatsApp' } as const;
/** Where each of the other channels lives; Mensagens is this screen. */
const channelScreens = { email: '/mensagens-email', whatsapp: '/mensagens-whatsapp' } as const;

const openThread = (thread: PersonalThread) => router.push({ pathname: '/mensagem/[id]', params: { id: thread.id, nome: peerName(thread) } });

/** A conversation in the list, as the web's: the person, the last message under it, the time at the end, the dot while unread. */
function ThreadRow({ thread }: { thread: PersonalThread }) {
  const colors = useColors();
  const inApp = thread.channel === 'in_app';
  const title = inApp ? thread.peer.name : `${thread.peer.email} · E-mail`;
  const detail = thread.lastMessage?.preview || 'Conversa iniciada';
  const when = messageWhen(thread.updatedAt);
  const unread = thread.unreadCount > 0 ? `, ${thread.unreadCount} ${thread.unreadCount === 1 ? 'não lida' : 'não lidas'}` : '';
  return (
    <Row lead={<View style={{ width: 52, alignItems: 'center' }}><Icon name={glyphs[thread.channel]} color={colors.mutedForeground} /></View>}
      title={title} detail={detail} meta={when} urgent={thread.unreadCount > 0} label={`${title}${unread}, ${detail}, ${when}`}
      onPress={() => openThread(thread)} />
  );
}

/**
 * Mensagens, as the web's page on a phone: the conversations with the office's people and with e-mail addresses,
 * the most recent first, read again every 8 s while on view; "Nova mensagem" opens a conversation.
 */
export default function MensagensScreen() {
  const colors = useColors();
  const [threads, setThreads] = useState<ThreadPage | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [paging, setPaging] = useState(false);
  const [revision, setRevision] = useState(0);
  const paged = useRef(false);
  const [whatsapp, setWhatsapp] = useState(false);

  // WhatsApp is a channel only where the office has it, as on the web; read on each visit, since the platform turns it on per office.
  useFocusEffect(useCallback(() => {
    let live = true;
    // Without an answer the channels stay as they were: the list below says when the Lume cannot be reached.
    getStatus().then(status => { if (live) setWhatsapp(status.enabled); }, () => undefined);
    return () => { live = false; };
  }, []));

  const load = useCallback(async (signal: AbortSignal) => {
    try {
      const page = await listThreads(null, signal);
      if (signal.aborted) return;
      // Once older pages are on screen, the first page's cursor would read them again.
      setThreads(current => ({ threads: mergeThreads(current?.threads ?? [], page.threads), nextCursor: paged.current && current ? current.nextCursor : page.nextCursor }));
      setError('');
    } catch (cause) {
      if (!signal.aborted) setError(messageError(cause));
    }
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
      setThreads(current => ({ threads: mergeThreads(current?.threads ?? [], page.threads), nextCursor: page.nextCursor }));
    } catch (cause) {
      setError(messageError(cause));
    } finally {
      setPaging(false);
    }
  }

  const header = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Equipe, associados e clientes</Text>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>Mensagens</Text>
      </View>
      <OutlineAction label="Nova mensagem" onPress={() => router.push('/mensagem-nova')} />
      {/* The web's channels under the header: Mensagens, E-mails (the person's Gmail), and WhatsApp where the office has it. */}
      <Choices<Channel> label="Canais de mensagens" value="messages" options={whatsapp ? [...channels, whatsappChannel] : channels}
        onChange={value => { if (value !== 'messages') router.navigate(channelScreens[value]); }} />
      {error && threads ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{error}</Text> : null}
    </View>
  );

  if (!threads) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {header}
        {error ? (
          <View style={{ padding: 16, gap: 16 }}>
            <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.foreground, fontSize: 16 }}>{error}</Text>
            <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => setRevision(value => value + 1)} />
          </View>
        ) : <ActivityIndicator accessibilityLabel="Carregando conversas" color={colors.brand} style={{ flex: 1 }} />}
      </View>
    );
  }

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: colors.background }}
      data={threads.threads}
      keyExtractor={thread => thread.id}
      ListHeaderComponent={header}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      onEndReached={() => void more()}
      onEndReachedThreshold={0.5}
      ListFooterComponent={paging ? <ActivityIndicator accessibilityLabel="Carregando mais conversas" color={colors.brand} style={{ padding: 16 }} /> : undefined}
      ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>
        Nenhuma conversa ainda. Escreva a um associado ou a alguém pelo e-mail.
      </Text>}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 52 }} />}
      renderItem={({ item }) => <ThreadRow thread={item} />}
    />
  );
}
