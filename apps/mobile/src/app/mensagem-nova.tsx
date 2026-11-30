import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { exactEmail, type Contact } from '@k5/contracts/messages/personal-chat';
import { contactSourceLabels } from '@k5/contracts/messages/display';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { listContacts, MessageRequestError, messageError, newMessageKey, peerName, startThread, type ContactPage, type Recipient } from '@/lib/messages';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/** How long the search waits after the last keystroke, as the web's. */
const SEARCH_DELAY_MS = 200;
/** The longest e-mail address the server takes. */
const EMAIL_MAX = 254;

type Attempt = { requestId: string; recipient: Recipient };

/**
 * "Nova mensagem", as the web's dialog: the contacts by name or e-mail, or a whole e-mail address typed in. A start
 * that got no answer keeps its key, so "Conferir conversa" asks again and finds the same conversation.
 */
export default function NovaMensagemScreen() {
  const colors = useColors();
  const [query, setQuery] = useState('');
  const [contacts, setContacts] = useState<ContactPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [paging, setPaging] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [revision, setRevision] = useState(0);
  const running = useRef(false);
  // A page of more contacts still on its way when the search changes belongs to the old search.
  const pageController = useRef<AbortController | null>(null);
  const address = exactEmail(query);

  useEffect(() => {
    const controller = new AbortController();
    pageController.current?.abort();
    // Loading from the first keystroke, so "more" cannot read the old search's next page with the new search.
    setLoading(true);
    const timer = setTimeout(() => {
      setError('');
      listContacts(query, null, controller.signal)
        .then(page => { if (!controller.signal.aborted) setContacts(page); })
        .catch(cause => { if (!controller.signal.aborted) { setContacts(null); setError(messageError(cause)); } })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, SEARCH_DELAY_MS);
    return () => { controller.abort(); pageController.current?.abort(); clearTimeout(timer); };
  }, [query, revision]);

  async function more() {
    if (!contacts?.nextCursor || paging || loading) return;
    const controller = new AbortController();
    pageController.current = controller;
    setPaging(true);
    try {
      const page = await listContacts(query, contacts.nextCursor, controller.signal);
      if (!controller.signal.aborted) setContacts(current => current ? { ...page, contacts: [...new Map([...current.contacts, ...page.contacts].map(contact => [contact.userId, contact])).values()] } : page);
    } catch (cause) {
      if (!controller.signal.aborted) setError(messageError(cause));
    } finally {
      setPaging(false);
    }
  }

  async function start(recipient: Recipient) {
    if (running.current) return;
    const next = attempt ?? { requestId: newMessageKey(), recipient };
    running.current = true; setBusy(true); setError(''); setAttempt(next);
    try {
      const thread = await startThread(next.requestId, next.recipient);
      router.replace({ pathname: '/mensagem/[id]', params: { id: thread.id, nome: peerName(thread) } });
    } catch (cause) {
      setError(messageError(cause));
      if (!(cause instanceof MessageRequestError) || !cause.uncertain) setAttempt(null);
    } finally {
      running.current = false; setBusy(false);
    }
  }

  const locked = busy || Boolean(attempt);
  const header = (
    <View style={{ padding: 16, gap: 12 }}>
      <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Escolha um contato ou informe o e-mail completo.</Text>
      <TextField label="Nome ou e-mail" value={query} onChangeText={setQuery} editable={!locked} autoCapitalize="none" autoCorrect={false} autoComplete="off"
        keyboardType="email-address" maxLength={EMAIL_MAX} placeholder="Nome ou pessoa@escritorio.com.br" returnKeyType="go"
        onSubmitEditing={() => { if (address && !attempt) void start({ kind: 'exact_email', email: address }); }} />
      {attempt ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.foreground, fontSize: 15 }}>A abertura da conversa ainda não foi confirmada.</Text>
          <PrimaryButton label="Conferir conversa" busyLabel="Conferindo…" busy={busy} onPress={() => void start(attempt.recipient)} />
        </View>
      ) : address ? <PrimaryButton label="Continuar com este e-mail" busyLabel="Abrindo…" busy={busy} onPress={() => void start({ kind: 'exact_email', email: address })} /> : null}
      {error ? (
        <View style={{ gap: 8 }}>
          <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText>
          {!attempt ? <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => setRevision(value => value + 1)} /> : null}
        </View>
      ) : null}
    </View>
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        style={{ flex: 1 }}
        // On iOS 26 the native header is glass over the screen; the list starts under it unless the system insets it.
        contentInsetAdjustmentBehavior="automatic"
        data={loading ? [] : contacts?.contacts ?? []}
        keyExtractor={contact => contact.userId}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        onEndReached={() => void more()}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={loading
          ? <ActivityIndicator accessibilityLabel="Buscando contatos" color={colors.brand} style={{ padding: 16 }} />
          : contacts ? <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingHorizontal: 16 }}>Nenhum contato encontrado. Informe um e-mail completo para iniciar.</Text> : undefined}
        ListFooterComponent={paging ? <ActivityIndicator accessibilityLabel="Carregando mais contatos" color={colors.brand} style={{ padding: 16 }} /> : undefined}
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 16 }} />}
        renderItem={({ item }) => <ContactRow contact={item} disabled={locked} onPress={() => void start({ kind: 'known_user', userId: item.userId })} />}
      />
    </KeyboardAvoidingView>
  );
}

function ContactRow({ contact, disabled, onPress }: { contact: Contact; disabled: boolean; onPress: () => void }) {
  const colors = useColors();
  const detail = `${contact.email} · ${contact.sources.map(source => contactSourceLabels[source]).join(' · ')}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${contact.name}, ${detail}`} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 56, justifyContent: 'center', gap: 2, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: pressed ? colors.accent : 'transparent', opacity: disabled ? 0.5 : 1 })}>
      <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{contact.name}</Text>
      <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 13 }}>{detail}</Text>
    </Pressable>
  );
}
