import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { artifactKindLabels, exportMimeTypes, type ExportFormat, type LumeDocument } from '@k5/contracts/documents/artifacts';
import { Choices } from '@/components/choice-field';
import { DocumentComments, useDocumentComments } from '@/components/documents/document-comments';
import { DocumentEditor } from '@/components/documents/document-editor';
import { DocumentVersions } from '@/components/documents/document-versions';
import { PublishDocument } from '@/components/documents/publish-document';
import { Markdown } from '@/components/markdown';
import { ActionResult, QuietButton, useAction } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { openWithAnotherApp } from '@/lib/case-files';
import { documentTemplateName, exportDocument, getDocument } from '@/lib/documents';
import { useColors } from '@/lib/theme';

/** How often a document the Lume is still drafting is read again, as on the web. */
const DRAFTING_POLL_MS = 4000;
/** How long "Copiado" stays before the button reads "Copiar" again, as on the web. */
const COPIED_MS = 2000;
type Tab = 'text' | 'comments' | 'versions';
const exportLabels: Record<ExportFormat, { idle: string; busy: string }> = {
  pdf: { idle: 'Exportar PDF', busy: 'Gerando o PDF…' },
  docx: { idle: 'Exportar DOCX', busy: 'Gerando o DOCX…' },
};

/**
 * A Lume document as the web's reader on a phone: the text, its comments and its versions, the Word or PDF file
 * handed to the phone's share sheet, and "Publicar no caso" or "Editar", each taking the screen's place until done.
 */
export default function DocumentoScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [document, setDocument] = useState<LumeDocument | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('text');
  const [publishing, setPublishing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [templateName, setTemplateName] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const download = useAction();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);

  const load = useCallback(async () => {
    setError('');
    try { setDocument(await getDocument(id)); }
    catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível abrir o documento.'); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  // The template only completes the privacy line, so the line stays without it when it can't be read, as on the web.
  useEffect(() => { void documentTemplateName(id).then(setTemplateName, () => undefined); }, [id]);

  const reload = useCallback(() => { void load(); }, [load]);
  const comments = useDocumentComments(id, document?.version ?? null, reload);

  // A document the Lume is still drafting is read again until its text arrives, or the drafting fails.
  const drafting = document?.drafting === 'running';
  useEffect(() => {
    if (!drafting) return;
    const timer = setInterval(() => { void getDocument(id).then(setDocument, () => undefined); }, DRAFTING_POLL_MS);
    return () => clearInterval(timer);
  }, [drafting, id]);

  async function refresh() {
    setRefreshing(true);
    await Promise.all([load(), comments.load()]);
    setRefreshing(false);
  }

  function showPublish(open: boolean, message = '') {
    setPublishing(open);
    setNotice(message);
    scroller.current?.scrollTo({ y: 0, animated: false });
  }

  function edited(saved: Pick<LumeDocument, 'title' | 'content' | 'version'>) {
    setEditing(false);
    setTab('text');
    setDocument(current => current && { ...current, ...saved });
    setNotice(`Versão ${saved.version} salva.`);
    scroller.current?.scrollTo({ y: 0, animated: false });
    void load();
  }

  const share = (current: LumeDocument, format: ExportFormat) => {
    setExporting(format);
    void download.run(async () => {
      try { await openWithAnotherApp(await exportDocument(current, format), exportMimeTypes[format]); }
      finally { setExporting(null); }
    });
  };

  // Copies the text as written, in the editor's Markdown, so it pastes as on the web.
  async function copyText(current: LumeDocument) {
    try {
      // A private document: Android keeps the text out of the keyboard's clipboard previews.
      await Clipboard.setStringAsync(current.content, { android: { isSensitive: true } });
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      setError('Não foi possível copiar o texto. Selecione-o e copie.');
    }
  }
  const copyButton = (current: LumeDocument) => (
    <Pressable accessibilityRole="button" accessibilityLabel={copied ? 'Texto copiado' : 'Copiar o texto'} onPress={() => void copyText(current)} hitSlop={8}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ color: colors.brandInk, fontSize: 16 }}>{copied ? 'Copiado' : 'Copiar'}</Text>
    </Pressable>
  );
  // The editor shows its save state at the header's right; elsewhere "Copiar" sits there once the text is there, as on the web.
  const copyable = document && document.kind !== 'page' && document.drafting !== 'running' && document.drafting !== 'failed' && !publishing;
  const screen = <Stack.Screen options={{ title: document ? artifactKindLabels[document.kind ?? 'document'] : 'Documento',
    ...(editing ? {} : { headerRight: copyable ? () => copyButton(document) : undefined }) }} />;
  if (!document) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {screen}
        {error ? <>
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.foreground, fontSize: 16 }}>{error}</Text>
          <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
        </> : <ActivityIndicator accessibilityLabel="Abrindo o documento…" color={colors.brand} />}
      </View>
    );
  }

  // A page is a whole HTML document the web shows in an isolated frame; the app does not render HTML.
  const page = document.kind === 'page';
  const ready = !page && !drafting && document.drafting !== 'failed';
  const muted = (text: string) => <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>{text}</Text>;
  const openCount = comments.state ? comments.open.length : 0;
  const tabs = [
    { value: 'text' as const, label: 'Texto' },
    { value: 'comments' as const, label: openCount ? `Comentários · ${openCount}` : 'Comentários' },
    { value: 'versions' as const, label: 'Versões' },
  ];
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background }}>
      {screen}
      <ScrollView ref={scroller} contentContainerStyle={{ padding: 16, paddingBottom: 24 + bottom, gap: 12 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        refreshControl={publishing || editing ? undefined : <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
        {editing ? <DocumentEditor document={document} done={edited} />
          : publishing ? <PublishDocument document={document} back={() => showPublish(false)} published={message => showPublish(false, message)} /> : <>
          <View style={{ gap: 4 }}>
            {muted(`${artifactKindLabels[document.kind ?? 'document']} · versão ${document.version}`)}
            <Text accessibilityRole="header" selectable style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{document.title}</Text>
            {muted(`Particular. Só você pode acessar este documento.${templateName ? ` Modelo: ${templateName}.` : ''}`)}
          </View>
          {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{error}</Text> : null}
          {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 14 }}>{notice}</Text> : null}
          {ready ? <>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['pdf', 'docx'] as const).map(format => (
                <View key={format} style={{ flex: 1 }}>
                  <QuietButton label={exporting === format ? exportLabels[format].busy : exportLabels[format].idle} disabled={download.pending} onPress={() => share(document, format)} />
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><QuietButton label="Editar" disabled={download.pending} onPress={() => { setNotice(''); setEditing(true); }} /></View>
              <View style={{ flex: 1 }}><QuietButton label="Publicar no caso" disabled={download.pending} onPress={() => showPublish(true)} /></View>
            </View>
            <ActionResult error={download.error} notice="" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center' }}>
              <Choices label="Parte do documento" value={tab} options={tabs} onChange={setTab} />
            </ScrollView>
          </> : null}
          {page ? muted('Esta página do Lume abre só na web, onde é mostrada em um quadro próprio.') : null}
          {drafting ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <ActivityIndicator color={colors.brand} />
            {muted('O Lume ainda está escrevendo este documento.')}
          </View> : null}
          {document.drafting === 'failed' ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>
            {document.draftingError || 'O Lume não conseguiu escrever este documento.'}
          </Text> : null}
          {ready && tab === 'text' ? (document.content.trim() ? <Markdown text={document.content} /> : muted('Este documento está vazio.')) : null}
          {ready && tab === 'comments' ? <DocumentComments documentId={document.id} content={document.content} comments={comments} /> : null}
          {ready && tab === 'versions' ? <DocumentVersions document={document} restored={version => { setNotice(`Versão ${version} restaurada como versão atual.`); setTab('text'); void load(); }} /> : null}
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
