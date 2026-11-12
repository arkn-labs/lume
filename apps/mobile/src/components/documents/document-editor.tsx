import { Stack, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, AppState, Text, View } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { DOCUMENT_TITLE_MAX, type LumeDocument } from '@k5/contracts/documents/artifacts';
import { DocumentDraft, type DocumentSaveState } from '@k5/contracts/documents/drafts';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { getDocument, saveDocument } from '@/lib/documents';
import { useColors } from '@/lib/theme';
import { NamedInput } from '@/components/named-input';

/** The web's pause in typing before an autosave. */
const AUTOSAVE_MS = 1500;
const statusLabels: Record<DocumentSaveState, string> = {
  saved: 'Salvo', dirty: 'Alterações não salvas', saving: 'Salvando…', conflict: 'Conflito de versão', error: 'Não salvo',
};

type SavedText = Pick<LumeDocument, 'title' | 'content' | 'version'>;
const storedText = ({ title, content, version }: SavedText): SavedText => ({ title, content, version });

/**
 * The web's editor on a phone: the title and the text in Markdown, saved a moment after the person stops typing, and
 * kept in the Versões list when they finish or leave. A version saved elsewhere meanwhile stops the saves and keeps
 * the person's text on screen until they choose which one to keep, as on the web.
 */
export function DocumentEditor({ document, done }: { document: LumeDocument; done: (saved: SavedText) => void }) {
  const colors = useColors();
  const [draft] = useState(() => {
    const opened = new DocumentDraft();
    opened.replace(storedText(document));
    return opened;
  });
  const value = useSyncExternalStore(draft.subscribe, draft.getSnapshot);
  const [error, setError] = useState('');
  const [finishing, setFinishing] = useState(false);

  const save = useCallback((snapshot: boolean) => draft.save(async sent => {
    if (!sent.content.trim()) throw new Error('Escreva o texto do documento antes de salvar.');
    return { version: (await saveDocument(document.id, sent)).version };
  }, snapshot), [draft, document.id]);

  useEffect(() => {
    if (value?.state !== 'dirty') return;
    const timer = setTimeout(() => void save(false), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [value?.state, value?.title, value?.content, save]);

  // Leaving the app or the screen saves what is on screen as a version, as the web does when its page is hidden.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') void save(true); });
    return () => { subscription.remove(); void save(true); };
  }, [save]);

  // Unsaved words are saved before the screen closes; words the server refused stay until the person gives them up.
  // The blocked way out is taken again once nothing is left to save, on the render that lifts the block.
  const blocked = value !== null && value.state !== 'saved';
  const leave = useRef<(() => void) | null>(null);
  usePreventRemove(blocked, ({ repeat }) => {
    const state = draft.getSnapshot()?.state;
    if (state === 'dirty' || state === 'saving') {
      leave.current = repeat;
      void save(true).then(saved => { if (!saved) leave.current = null; });
      return;
    }
    Alert.alert('Sair sem salvar?', 'O texto que você escreveu ainda não foi salvo e será descartado.', [
      { text: 'Continuar editando', style: 'cancel' },
      { text: 'Sair sem salvar', style: 'destructive', onPress: () => { leave.current = repeat; draft.invalidate(); } },
    ]);
  });
  useEffect(() => {
    if (blocked || !leave.current) return;
    const repeat = leave.current;
    leave.current = null;
    repeat();
  }, [blocked]);

  async function finish() {
    setFinishing(true);
    const saved = await save(true);
    setFinishing(false);
    const current = draft.getSnapshot();
    // The text as the server stored it, so the reader and a new edit start from it before the screen reloads.
    if (saved && current) done({ ...storedText(current), title: current.title.trim() || 'Documento sem título' });
  }

  async function latest() {
    setError('');
    try { return await getDocument(document.id); }
    catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível ler a versão salva.');
      return null;
    }
  }

  function showSaved() {
    Alert.alert('Ver a versão salva?', 'O texto que você escreveu desde o último salvamento será descartado.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Ver versão salva', style: 'destructive', onPress: () => void latest().then(stored => { if (stored) draft.replace(storedText(stored)); }) },
    ]);
  }

  // The other version stays in the history; the person's text becomes the newest one.
  async function keepMine() {
    const stored = await latest();
    if (!stored) return;
    draft.rebase(stored.version);
    await save(true);
  }

  if (!value) return null;
  const state = value.state;
  const muted = (text: string) => <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>{text}</Text>;
  const troubled = state === 'conflict' || state === 'error';
  return (
    <View style={{ gap: 12 }}>
      {/* The web keeps the save state beside the title; here it stays in sight above the keyboard too. */}
      <Stack.Screen options={{ headerRight: () => <Text style={{ color: troubled ? colors.destructive : colors.mutedForeground, fontSize: 14 }}>{statusLabels[state]}</Text> }} />
      <Text accessibilityLiveRegion="polite" style={{ color: troubled ? colors.destructive : colors.mutedForeground, fontSize: 14 }}>
        {`${statusLabels[state]} · versão ${value.version}`}
      </Text>
      {state === 'conflict' ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ gap: 8, padding: 12, borderRadius: tokens.radii.md, borderWidth: 1, borderColor: colors.input, backgroundColor: colors.card }}>
          <Text style={{ color: colors.foreground, fontSize: 15, lineHeight: 21 }}>Este documento mudou em outro lugar. Suas alterações foram preservadas.</Text>
          <QuietButton label="Manter a minha" onPress={() => void keepMine()} />
          <QuietButton label="Ver versão salva" onPress={showSaved} />
        </View>
      ) : null}
      {state === 'error' ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{value.error}</Text>
          <QuietButton label="Tentar salvar novamente" onPress={() => void save(true)} />
        </View>
      ) : null}
      {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{error}</Text> : null}
      <TextField label="Título do documento" value={value.title} onChangeText={title => draft.edit({ title })} maxLength={DOCUMENT_TITLE_MAX} placeholder="Título do documento" />
      <View style={{ gap: 6 }}>
        <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '500' }}>Texto</Text>
        {muted('Em Markdown: **negrito**, *itálico*, # para títulos e - no começo da linha para listas.')}
        <NamedInput name="Texto do documento" value={value.content} onChangeText={content => draft.edit({ content })} multiline scrollEnabled={false}
          textAlignVertical="top" autoCapitalize="sentences" autoCorrect={false} spellCheck={false} placeholder="Escreva o documento" placeholderTextColor={colors.subtleForeground}
          style={{
            minHeight: 320, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.md, padding: 14,
            fontSize: 16, lineHeight: 24, color: colors.foreground, backgroundColor: colors.card,
          }} />
      </View>
      <PrimaryButton label="Concluir edição" busyLabel="Salvando…" busy={finishing} disabled={state === 'conflict'} onPress={() => void finish()} />
    </View>
  );
}
