import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { MAX_CHAT_ATTACHMENTS, type ChatAttachment } from '@k5/contracts/chat-attachment-contract';
import { MAX_CHAT_MENTIONS, mentionKey, type ChatMention } from '@k5/contracts/chat-mention-contract';
import { detectComposerTrigger, extendRangeForTrailingSpace, mentionsInText, replaceTextRange } from '@k5/contracts/composer-trigger';
import { ApiRequestError } from '@/lib/api';
import { sizeProblem, type PickedFile } from '@/lib/attachments';
import type { Outgoing } from '@/lib/chat-transport';
import { pendingPhotos, pickFiles } from '@/lib/pick-file';
import { useMentionSearch } from '@/lib/use-mention-search';
import { useColors } from '@/lib/theme';
import { MentionSuggestions } from './mention-suggestions';
import { PermissionModeControl } from './permission-mode-control';
import { NamedInput } from '@/components/named-input';
import { AlertText } from '@/components/alert-text';

type Props = {
  running: boolean;
  disabled?: boolean;
  onSend: (message: Outgoing) => void;
  onStop: () => void;
  /** Sends one file to the conversation; a new conversation is created on the first file. */
  upload: (file: PickedFile) => Promise<ChatAttachment>;
  /** What the Lume reads along with the message, such as the case the conversation is about. */
  context?: string;
  /** Whether the field holds text: the Início keeps only the greeting while the person writes. */
  onComposingChange?: (composing: boolean) => void;
};

/** The message field and its attachments. While a turn runs, its button stops the turn instead of sending. */
export function Composer({ running, disabled = false, onSend, onStop, upload, context, onComposingChange }: Props) {
  const colors = useColors();
  const [text, setText] = useState('');
  const composing = text.length > 0;
  useEffect(() => { onComposingChange?.(composing); }, [composing, onComposingChange]);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState('');
  const canSend = !disabled && !running && !uploading && text.trim().length > 0;

  // "@" opens the suggestions; what was chosen stays registered and counts only while its "@Nome" is in the text.
  const [caret, setCaret] = useState(0);
  const [placeCaret, setPlaceCaret] = useState<number | null>(null);
  const [chosen, setChosen] = useState<ChatMention[]>([]);
  const trigger = detectComposerTrigger(text, caret);
  const mentioning = trigger?.kind === 'mention' ? trigger : null;
  const search = useMentionSearch(mentioning !== null, mentioning?.query ?? '');

  function mention(item: ChatMention) {
    if (!mentioning) return;
    const replacement = `@${item.label} `;
    const next = replaceTextRange(text, mentioning.rangeStart, extendRangeForTrailingSpace(text, mentioning.rangeEnd, replacement), replacement);
    setText(next.text);
    setCaret(next.caret);
    setPlaceCaret(next.caret);
    setChosen(current => (current.some(entry => mentionKey(entry) === mentionKey(item)) ? current : [...current, item]));
  }

  function send() {
    if (!canSend) return;
    const message = text.trim();
    onSend({ text: message, attachments, mentions: mentionsInText(message, chosen).slice(0, MAX_CHAT_MENTIONS) });
    setText('');
    setAttachments([]);
    setChosen([]);
  }

  // A photo taken just before Android closed the app comes back here, once, when the composer opens again.
  useEffect(() => {
    void pendingPhotos().then(photos => { if (photos.length > 0) void addFiles(photos); });
  }, []);

  async function attach() {
    setError('');
    const picked = await pickFiles();
    if (typeof picked === 'string') return setError(picked);
    await addFiles(picked);
  }

  async function addFiles(picked: PickedFile[]) {
    const room = MAX_CHAT_ATTACHMENTS - attachments.length;
    if (picked.length > room) setError(`Anexe até ${MAX_CHAT_ATTACHMENTS} arquivos por mensagem.`);
    for (const file of picked.slice(0, room)) {
      const problem = sizeProblem(file);
      if (problem) { setError(problem); continue; }
      setUploading(count => count + 1);
      try {
        const attachment = await upload(file);
        setAttachments(current => [...current, attachment]);
      } catch (cause) {
        setError(cause instanceof ApiRequestError ? cause.message : `Não foi possível enviar ${file.name}.`);
      } finally {
        setUploading(count => count - 1);
      }
    }
  }

  const iconButton = { minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={{ gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background }}>
      {mentioning && <MentionSuggestions items={search.items} loading={search.loading} error={search.error} onChoose={mention} />}
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 13 }}>{error}</AlertText> : null}
      {(attachments.length > 0 || uploading > 0) && (
        <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
          {attachments.map(attachment => (
            <View key={attachment.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 220, paddingLeft: 12, borderRadius: tokens.radii.md, backgroundColor: colors.secondary }}>
              <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.secondaryForeground, fontSize: 14 }}>{attachment.name}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remover ${attachment.name}`} onPress={() => setAttachments(current => current.filter(item => item.id !== attachment.id))} style={iconButton}>
                <Text style={{ color: colors.mutedForeground, fontSize: 16 }}>✕</Text>
              </Pressable>
            </View>
          ))}
          {uploading > 0 && (
            <View accessibilityLabel="Enviando arquivo…" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, minHeight: 44 }}>
              <ActivityIndicator size="small" color={colors.brand} />
              <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Enviando…</Text>
            </View>
          )}
        </ScrollView>
      )}
      {context ? <Text accessibilityLabel={context} numberOfLines={1} style={{ alignSelf: 'flex-start', maxWidth: '100%', color: colors.secondaryForeground, fontSize: 14, paddingHorizontal: 12, paddingVertical: 6, borderRadius: tokens.radii.md, backgroundColor: colors.secondary }}>{context}</Text> : null}
      <PermissionModeControl disabled={running} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Anexar arquivo ou foto"
          accessibilityState={{ disabled: disabled || attachments.length >= MAX_CHAT_ATTACHMENTS }}
          disabled={disabled || attachments.length >= MAX_CHAT_ATTACHMENTS}
          onPress={() => void attach()}
          style={{ ...iconButton, borderWidth: 1, borderColor: colors.input }}
        >
          <Text style={{ color: colors.foreground, fontSize: 22, lineHeight: 24 }}>+</Text>
        </Pressable>
        <NamedInput
          name="Mensagem para o Lume"
          placeholder="Peça algo ao Lume"
          placeholderTextColor={colors.subtleForeground}
          value={text}
          onChangeText={setText}
          // The caret is set once after a mention is chosen, then left to the person again.
          selection={placeCaret === null ? undefined : { start: placeCaret, end: placeCaret }}
          onSelectionChange={event => {
            setCaret(event.nativeEvent.selection.end);
            if (placeCaret !== null) setPlaceCaret(null);
          }}
          multiline
          style={{ flex: 1, minHeight: 44, maxHeight: 160, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.lg, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 11, fontSize: 16, color: colors.foreground, backgroundColor: colors.card }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={running ? 'Parar resposta' : 'Enviar'}
          accessibilityState={{ disabled: !running && !canSend }}
          disabled={!running && !canSend}
          onPress={running ? onStop : send}
          style={{ ...iconButton, paddingHorizontal: 14, backgroundColor: running || canSend ? colors.primary : colors.muted }}
        >
          <Text style={{ color: running || canSend ? colors.primaryForeground : colors.subtleForeground, fontSize: 15, fontWeight: '600' }}>{running ? 'Parar' : 'Enviar'}</Text>
        </Pressable>
      </View>
    </View>
  );
}
