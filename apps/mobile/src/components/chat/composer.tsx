import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, type TextInput } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { MAX_CHAT_ATTACHMENTS, type ChatAttachment } from '@k5/contracts/chat-attachment-contract';
import { MAX_CHAT_MENTIONS, mentionKey, type ChatMention } from '@k5/contracts/chat-mention-contract';
import { detectComposerTrigger, extendRangeForTrailingSpace, mentionsInText, replaceTextRange } from '@k5/contracts/composer-trigger';
import { ApiRequestError } from '@/lib/api';
import { sizeProblem, type PickedFile } from '@/lib/attachments';
import type { Outgoing } from '@/lib/chat-transport';
import { pendingPhotos, pickFiles } from '@/lib/pick-file';
import { useMentionSearch } from '@/lib/use-mention-search';
import { useVoiceRecorder } from '@/lib/voice-recording';
import { useColors } from '@/lib/theme';
import { MentionSuggestions } from './mention-suggestions';
import { PermissionModeControl } from './permission-mode-control';
import { VoiceMeter } from './voice-meter';
import { NamedInput } from '@/components/named-input';
import { Glass, LIQUID_GLASS } from '@/components/glass';
import { Icon } from '@/components/icon';
import { AlertText } from '@/components/alert-text';

type Props = {
  running: boolean;
  disabled?: boolean;
  onSend: (message: Outgoing) => void;
  onStop: () => void;
  /** Sends one file to the conversation; a new conversation is created on the first file. */
  upload: (file: PickedFile) => Promise<ChatAttachment>;
  /** The conversation a voice recording is transcribed for; a new conversation is created on the first recording. */
  conversationId: () => Promise<string>;
  /** What the Lume reads along with the message, such as the case the conversation is about. */
  context?: string;
  /** Whether the field holds text: the Início keeps only the greeting while the person writes. */
  onComposingChange?: (composing: boolean) => void;
  /**
   * Início's field, as the web's: it stands at the top of the page in a raised card, and under it `scope` ("Caso ou
   * pasta") at the left and the mode at the right, instead of the mode in the row.
   */
  top?: { scope: ReactNode };
};

/**
 * The message field and its attachments, laid out as on the web: the text on top and one row below with "+", "@",
 * the case, the mode, the microphone and the round send button. While a turn runs, that button stops the turn instead
 * of sending. While the person records, the case gives way to the time, the microphone to a discard button and the
 * send button to one that finishes the recording; its transcript joins the text in the field.
 */
export function Composer({ running, disabled = false, onSend, onStop, upload, conversationId, context, onComposingChange, top }: Props) {
  const colors = useColors();
  const [text, setText] = useState('');
  const composing = text.length > 0;
  useEffect(() => { onComposingChange?.(composing); }, [composing, onComposingChange]);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState('');
  const voice = useVoiceRecorder({
    conversationId,
    onError: setError,
    onText: spoken => setText(current => (current.trim() ? `${current.trim()}

${spoken}` : spoken)),
  });
  const voiceState = voice?.state ?? 'idle';
  const recording = voiceState === 'recording';
  const canSend = !disabled && !running && !uploading && voiceState === 'idle' && text.trim().length > 0;

  // "@" opens the suggestions; what was chosen stays registered and counts only while its "@Nome" is in the text.
  const [caret, setCaret] = useState(0);
  const [placeCaret, setPlaceCaret] = useState<number | null>(null);
  const [chosen, setChosen] = useState<ChatMention[]>([]);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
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

  // The "@" button types an "@" at the caret, with a space before it after a word, as the web's button does.
  function startMention() {
    const before = text.slice(0, caret);
    const prefix = before.endsWith('@') ? before : before.length > 0 && !/\s$/.test(before) ? `${before} @` : `${before}@`;
    setText(`${prefix}${text.slice(caret)}`);
    setCaret(prefix.length);
    setPlaceCaret(prefix.length);
    input.current?.focus();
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

  function record() {
    setError('');
    void voice?.start();
  }

  const attachDisabled = disabled || voiceState !== 'idle' || attachments.length >= MAX_CHAT_ATTACHMENTS;
  const micDisabled = disabled || voiceState !== 'idle';
  const iconButton = { minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={top ? { gap: 8 } : { gap: 8, padding: 12, borderTopWidth: LIQUID_GLASS ? 0 : 1, borderTopColor: colors.border, backgroundColor: colors.background }}>
      {mentioning && <MentionSuggestions items={search.items} loading={search.loading} error={search.error} onChoose={mention} />}
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 13 }}>{error}</AlertText> : null}
      {voiceState === 'transcribing' && (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <ActivityIndicator size="small" color={colors.brand} />
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Transcrevendo áudio…</Text>
        </View>
      )}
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
      <Glass style={[{ gap: 4, padding: top ? 8 : 4 }, LIQUID_GLASS && { borderRadius: GLASS_FIELD_RADIUS }]} flat={top ? RAISED(colors) : { borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.lg, backgroundColor: colors.card }}>
        <NamedInput
          name="Mensagem para o Lume"
          inputRef={input}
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
          style={{ minHeight: top ? 64 : 40, maxHeight: 160, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 4, fontSize: 16, color: colors.foreground }}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Anexar arquivo ou foto"
            accessibilityState={{ disabled: attachDisabled }}
            disabled={attachDisabled}
            onPress={() => void attach()}
            style={iconButton}
          >
            <Icon name={{ ios: 'plus', android: 'add' }} color={attachDisabled ? colors.subtleForeground : colors.mutedForeground} size={20} />
          </Pressable>
          {!recording && <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mencionar no contexto"
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={startMention}
            style={iconButton}
          >
            <Icon name={{ ios: 'at', android: 'alternate_email' }} color={disabled ? colors.subtleForeground : colors.mutedForeground} size={18} />
          </Pressable>}
          {recording && voice ? <VoiceMeter levels={voice.levels} seconds={voice.seconds} /> : (
            <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-start' }}>
              {context ? <Text accessibilityLabel={context} numberOfLines={1} style={{ maxWidth: '100%', color: colors.mutedForeground, fontSize: 13, paddingHorizontal: 9, paddingVertical: 5, borderRadius: tokens.radii.md, backgroundColor: colors.muted }}>{context}</Text> : null}
            </View>
          )}
          {top ? null : <PermissionModeControl disabled={running || voiceState !== 'idle'} />}
          {voice && (recording ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Descartar gravação" onPress={voice.cancel} style={iconButton}>
              <Icon name={{ ios: 'trash', android: 'delete' }} color={colors.mutedForeground} size={18} />
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Gravar áudio"
              accessibilityHint="Grava a sua voz e põe o texto no campo de mensagem. A gravação não fica guardada."
              accessibilityState={{ disabled: micDisabled }}
              disabled={micDisabled}
              onPress={record}
              style={iconButton}
            >
              <Icon name={{ ios: 'mic', android: 'mic' }} color={micDisabled ? colors.subtleForeground : colors.mutedForeground} size={18} />
            </Pressable>
          ))}
          {recording && voice ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Parar gravação e transcrever" onPress={voice.finish} style={{ ...iconButton, backgroundColor: colors.primary }}>
              <Icon name={{ ios: 'stop.fill', android: 'stop' }} color={colors.primaryForeground} size={16} />
            </Pressable>
          ) : voiceState === 'transcribing' ? (
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ ...iconButton, backgroundColor: colors.muted }}>
              <ActivityIndicator size="small" color={colors.mutedForeground} />
            </View>
          ) : <Pressable
            accessibilityRole="button"
            accessibilityLabel={running ? 'Parar resposta' : 'Enviar'}
            accessibilityState={{ disabled: !running && !canSend }}
            disabled={!running && !canSend}
            onPress={running ? onStop : send}
            style={{ ...iconButton, backgroundColor: running || canSend ? colors.primary : colors.muted }}
          >
            {running
              ? <Icon name={{ ios: 'stop.fill', android: 'stop' }} color={colors.primaryForeground} size={16} />
              : <Icon name={{ ios: 'arrow.up', android: 'arrow_upward' }} color={canSend ? colors.primaryForeground : colors.subtleForeground} size={18} />}
          </Pressable>}
        </View>
      </Glass>
      {top ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          {top.scope}
          <PermissionModeControl disabled={running || voiceState !== 'idle'} />
        </View>
      ) : null}
    </View>
  );
}

/** On glass the field is a rounder slab, close to the corner of the system's own message fields. */
const GLASS_FIELD_RADIUS = 26;

/** The web's Início field: a white card raised by a soft shadow, rounder than the conversation's. */
const RAISED = (colors: ReturnType<typeof useColors>) => ({
  borderWidth: 1, borderColor: colors.border, borderRadius: 24, backgroundColor: colors.card,
  shadowColor: '#121A26', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 3,
}) as const;
