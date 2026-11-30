import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { listDocumentPicks, MessageRequestError, messageError, newMessageKey, shareDocument, type DocumentPick, type DocumentPickPage, type ShareAttempt } from '@/lib/messages';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/** How long the search waits after the last keystroke, as the web's. */
const SEARCH_DELAY_MS = 200;
/** The longest Cofre search the server takes. */
const QUERY_MAX = 180;

/**
 * "Compartilhar do Cofre", as the web's picker: the documents the person can share, by name; one version is shared and
 * the rest stays private. A share that got no answer keeps its keys, so "Conferir compartilhamento" asks again and it
 * lands once. Back in the conversation, the next read shows the document.
 */
export default function CompartilharScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { id, nome, canal } = useLocalSearchParams<{ id: string; nome?: string; canal?: string }>();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<DocumentPickPage | null>(null);
  const [selection, setSelection] = useState<DocumentPick | null>(null);
  const [loading, setLoading] = useState(true);
  const [paging, setPaging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState<ShareAttempt | null>(null);
  const [revision, setRevision] = useState(0);
  const running = useRef(false);
  // A page of more documents still on its way when the search changes belongs to the old search.
  const pageController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    pageController.current?.abort();
    // Loading from the first keystroke, so "more" cannot read the old search's next page with the new search.
    setLoading(true);
    const timer = setTimeout(() => {
      setError('');
      listDocumentPicks(query, null, controller.signal)
        .then(result => { if (!controller.signal.aborted) setPage(result); })
        .catch(cause => { if (!controller.signal.aborted) { setPage(null); setError(messageError(cause)); } })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, SEARCH_DELAY_MS);
    return () => { controller.abort(); pageController.current?.abort(); clearTimeout(timer); };
  }, [query, revision]);

  async function more() {
    if (!page?.nextCursor || paging || loading) return;
    const controller = new AbortController();
    pageController.current = controller;
    setPaging(true);
    try {
      const value = await listDocumentPicks(query, page.nextCursor, controller.signal);
      if (!controller.signal.aborted) setPage(current => current ? { ...value, documents: [...new Map([...current.documents, ...value.documents].map(document => [document.id, document])).values()] } : value);
    } catch (cause) {
      if (!controller.signal.aborted) setError(messageError(cause));
    } finally {
      setPaging(false);
    }
  }

  async function share() {
    if (!selection || running.current) return;
    const next = attempt ?? { documentId: selection.id, version: selection.currentVersion, clientMessageId: newMessageKey(), idempotencyKey: newMessageKey() };
    running.current = true; setBusy(true); setError(''); setAttempt(next);
    try {
      await shareDocument(id, next);
      router.back();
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
      <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Escolha um documento do Cofre e confira o acesso antes de enviar.</Text>
      <TextField label="Buscar documento" value={query} onChangeText={setQuery} editable={!locked} autoCorrect={false} maxLength={QUERY_MAX} returnKeyType="search" />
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
      <Stack.Screen options={{ title: nome ? `Compartilhar com ${nome}` : 'Compartilhar' }} />
      <FlatList contentInsetAdjustmentBehavior="automatic"
        style={{ flex: 1 }}
        data={loading ? [] : page?.documents ?? []}
        keyExtractor={document => document.id}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        onEndReached={() => void more()}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={loading
          ? <ActivityIndicator accessibilityLabel="Carregando o Cofre" color={colors.brand} style={{ padding: 16 }} />
          : page ? <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingHorizontal: 16 }}>Nenhum documento disponível para compartilhar.</Text> : undefined}
        ListFooterComponent={paging ? <ActivityIndicator accessibilityLabel="Carregando mais documentos" color={colors.brand} style={{ padding: 16 }} /> : undefined}
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 16 }} />}
        renderItem={({ item }) => <DocumentRow document={item} selected={selection?.id === item.id} disabled={locked} onPress={() => setSelection(item)} />}
      />
      {selection ? (
        <View style={{ padding: 16, paddingBottom: 16 + bottom, gap: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{selection.name}, versão {selection.currentVersion}</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Permite visualizar e baixar esta versão. Outros documentos e novas versões continuam privados.</Text>
          {canal === 'email_outbound' ? <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>O link será enviado por e-mail. O acesso exige entrar com o endereço destinatário.</Text> : null}
          {attempt && !busy ? <AlertText style={{ color: colors.foreground, fontSize: 14 }}>O resultado ainda não foi confirmado. Confira o mesmo compartilhamento antes de criar outro.</AlertText> : null}
          <PrimaryButton label={attempt ? 'Conferir compartilhamento' : 'Compartilhar documento'} busyLabel="Confirmando…" busy={busy} onPress={() => void share()} />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function DocumentRow({ document, selected, disabled, onPress }: { document: DocumentPick; selected: boolean; disabled: boolean; onPress: () => void }) {
  const colors = useColors();
  const detail = `Versão ${document.currentVersion} · ${document.caseName || 'Biblioteca'}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${document.name}, ${detail}`} accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 56, justifyContent: 'center', gap: 2, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: selected || pressed ? colors.accent : 'transparent', opacity: disabled ? 0.5 : 1 })}>
      <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{document.name}</Text>
      <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 13 }}>{detail}</Text>
    </Pressable>
  );
}
