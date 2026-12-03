import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { Choices } from '@/components/choice-field';
import { ConnectionNotice } from '@/components/google/connection-notice';
import { TriageBar, triageLine, useMailTriage } from '@/components/google/mail-triage';
import { SmartOptions, type SmartOption } from '@/components/smart-options';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import {
  folders, getStatus, googleError, listDate, listDrafts, listThreads, moduleReady, senderName,
  type DraftSummary, type Folder, type GoogleStatus, type ThreadSummary,
} from '@/lib/google';
import type { EmailTriageItem } from '@/lib/mail-smart';
import { useColors } from '@/lib/theme';
import { NamedInput } from '@/components/named-input';
import { AlertText } from '@/components/alert-text';
import { TAB_BAR_SCROLL } from '@/components/shell/glass-tabs';

type Page = { threads: ThreadSummary[]; drafts: DraftSummary[]; nextToken: string | null };
/** The search box takes what Gmail's takes. */
const QUERY_MAX = 500;

const openThread = (thread: ThreadSummary) => router.push({ pathname: '/email/[id]', params: { id: thread.id, assunto: thread.subject } });
const openDraft = (draft: DraftSummary) => router.push({ pathname: '/email-escrever', params: { rascunho: draft.id } });

/**
 * A conversation as the web's list: the sender, bold with a dot while unread, and the date; the subject; the snippet,
 * and "Anexo"; once the page is classified, its subject and priority.
 */
function ThreadRow({ thread, triage }: { thread: ThreadSummary; triage?: EmailTriageItem }) {
  const colors = useColors();
  const from = senderName(thread.from);
  const subject = thread.subject || '(sem assunto)';
  const snippet = `${thread.snippet}${thread.hasAttachments ? ' · Anexo' : ''}`;
  const when = listDate(thread.date);
  const sorted = triage ? triageLine(triage) : '';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[from, thread.unread ? 'não lida' : '', subject, snippet, when, sorted].filter(Boolean).join(', ')} onPress={() => openThread(thread)}
      style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 12, gap: 2, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {thread.unread ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.foreground }} /> : null}
        <Text numberOfLines={1} style={{ flex: 1, color: thread.unread ? colors.foreground : colors.mutedForeground, fontSize: 15, fontWeight: thread.unread ? '600' : '400' }}>{from}</Text>
        <Text style={{ color: colors.subtleForeground, fontSize: 12, fontVariant: ['tabular-nums'] }}>{when}</Text>
      </View>
      <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{subject}</Text>
      <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 13 }}>{snippet}</Text>
      {sorted ? <Text style={{ color: colors.mutedForeground, fontSize: 12, marginTop: 2 }}>{sorted}</Text> : null}
    </Pressable>
  );
}

function DraftRow({ draft }: { draft: DraftSummary }) {
  const colors = useColors();
  const subject = draft.subject || '(sem assunto)';
  const detail = `${draft.to.join(', ') || 'Sem destinatário'} · ${draft.snippet}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${subject}, ${detail}`} onPress={() => openDraft(draft)}
      style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 12, gap: 2, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{subject}</Text>
      <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 13 }}>{detail}</Text>
    </Pressable>
  );
}

/**
 * E-mails, as the web's Gmail panel on a phone: "Escrever" at the top, the folders in a strip, the search, twenty
 * conversations a page with the previous and next pages at the foot. A conversation opens to read and answer; a draft opens to edit.
 * The Lume's mark beside "Escrever" holds the web's smart options: "Resumo" of a chosen period, and "Classificar" for the page.
 */
export default function EmailScreen() {
  const colors = useColors();
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const [folder, setFolder] = useState<Folder>('INBOX');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [pageToken, setPageToken] = useState<string | undefined>();
  const [previous, setPrevious] = useState<(string | undefined)[]>([]);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const list = useRef<FlatList<ThreadSummary | DraftSummary>>(null);
  const request = useRef(0);
  // The connection is read once; a pull to refresh reads it again, so an account connected meanwhile shows up.
  const known = useRef<GoogleStatus | null>(null);
  const enabled = moduleReady(status, 'gmail');
  const triage = useMailTriage(JSON.stringify([folder, search, pageToken ?? '']), page?.threads ?? []);

  // Each read takes a number; an answer for a folder, search or page left behind is dropped.
  const load = useCallback(async () => {
    const mine = ++request.current;
    setError('');
    try {
      const found = known.current ?? await getStatus();
      if (mine !== request.current) return;
      known.current = found;
      setStatus(found);
      if (!moduleReady(found, 'gmail')) { setPage({ threads: [], drafts: [], nextToken: null }); return; }
      const next = folder === 'DRAFT'
        ? await listDrafts(pageToken).then(value => ({ threads: [], drafts: value.drafts, nextToken: value.nextPageToken }))
        : await listThreads(folder, search, pageToken).then(value => ({ threads: value.threads, drafts: [], nextToken: value.nextPageToken }));
      if (mine === request.current) setPage(next);
    } catch (cause) {
      if (mine === request.current) setError(googleError(cause, 'Não foi possível carregar os e-mails.'));
    }
  }, [folder, search, pageToken]);
  // Read again each time the screen comes back, so a message just sent or a draft just saved is already in the list.
  // Coming back from Integrações on the site may have connected the account, so the connection is read again too.
  useFocusEffect(useCallback(() => { known.current = null; void load(); }, [load]));

  // A new folder, search or page drops whatever answer is still on its way for the old one.
  const toTop = () => { request.current += 1; triage.invalidate(); list.current?.scrollToOffset({ offset: 0, animated: false }); };
  const chooseFolder = (next: Folder) => { toTop(); setFolder(next); setPageToken(undefined); setPrevious([]); setPage(null); };
  const runSearch = () => { toTop(); setSearch(query.trim()); setPageToken(undefined); setPrevious([]); setPage(null); };
  const nextPage = () => { if (!page?.nextToken) return; toTop(); setPrevious(items => [...items, pageToken]); setPageToken(page.nextToken); setPage(null); };
  const previousPage = () => { toTop(); setPageToken(previous.at(-1)); setPrevious(items => items.slice(0, -1)); setPage(null); };

  async function refresh() {
    setRefreshing(true);
    triage.invalidate();
    known.current = null;
    await load();
    setRefreshing(false);
  }

  const mailboxOptions: SmartOption[] = [
    { id: 'digest', label: 'Resumo', description: 'Escolha o período para resumir seus e-mails.' },
    { id: 'triage', label: 'Classificar', disabled: folder === 'DRAFT' || triage.busy || !page?.threads.length,
      description: 'Organize esta página por assunto e prioridade.' },
  ];
  const onMailboxOption = (id: string) => { if (id === 'triage') void triage.classify(); else router.push('/email-resumo'); };

  const header = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 12 }}>
      {enabled ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}><PrimaryButton label="Escrever" busyLabel="Escrever" onPress={() => router.push('/email-escrever')} /></View>
          <SmartOptions options={mailboxOptions} onSelect={onMailboxOption} busy={triage.busy} />
        </View>
      ) : null}
      {status && !enabled ? <ConnectionNotice status={status} module="gmail" /> : null}
      {enabled ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Choices label="Pastas de e-mail" value={folder} options={[...folders]} onChange={chooseFolder} />
        </ScrollView>
      ) : null}
      {enabled && folder !== 'DRAFT' ? (
        <NamedInput name="Buscar e-mails" placeholder="Buscar no Gmail" placeholderTextColor={colors.subtleForeground} value={query} onChangeText={setQuery}
          onSubmitEditing={runSearch} returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false} maxLength={QUERY_MAX}
          style={{ minHeight: 44, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.lg, paddingHorizontal: 14, fontSize: 16, color: colors.foreground, backgroundColor: colors.card }} />
      ) : null}
      {enabled && folder !== 'DRAFT' ? <TriageBar triage={triage} /> : null}
      {error && page ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
    </View>
  );

  if (!page) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {header}
        {error ? (
          <View style={{ padding: 16, gap: 16 }}>
            <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
            <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
          </View>
        ) : <ActivityIndicator accessibilityLabel={status ? 'Carregando e-mails…' : 'Carregando conexão…'} color={colors.brand} style={{ flex: 1 }} />}
      </View>
    );
  }

  const drafts = folder === 'DRAFT';
  const rows: (ThreadSummary | DraftSummary)[] = drafts ? page.drafts : triage.shown;
  const empty = drafts ? 'Nenhum rascunho.' : page.threads.length ? 'Nenhum e-mail corresponde aos filtros desta página.' : 'Nenhuma conversa nesta pasta.';
  const pager = enabled && (previous.length > 0 || page.nextToken) ? (
    <View style={{ flexDirection: 'row', gap: 8, padding: 16 }}>
      <View style={{ flex: 1 }}><QuietButton label="Página anterior" disabled={!previous.length} onPress={previousPage} /></View>
      <View style={{ flex: 1 }}><QuietButton label="Próxima página" disabled={!page.nextToken} onPress={nextPage} /></View>
    </View>
  ) : undefined;

  return (
    <FlatList {...TAB_BAR_SCROLL}
      ref={list}
      style={{ flex: 1, backgroundColor: colors.background }}
      data={rows}
      keyExtractor={item => item.id}
      ListHeaderComponent={header}
      ListFooterComponent={pager}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      ListEmptyComponent={enabled ? <Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>{empty}</Text> : undefined}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 16 }} />}
      renderItem={({ item }) => (drafts ? <DraftRow draft={item as DraftSummary} /> : <ThreadRow thread={item as ThreadSummary} triage={triage.byId.get(item.id)} />)}
    />
  );
}
