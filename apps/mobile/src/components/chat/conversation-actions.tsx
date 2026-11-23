import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { AlertText } from '@/components/alert-text';
import { Icon } from '@/components/icon';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { conversationChanged } from '@/lib/conversation-changes';
import { deleteConversation, renameConversation, type Conversation } from '@/lib/conversations';
import { useColors } from '@/lib/theme';

/** The server's limit for a conversation's title, as the web's rename field. */
const MAX_CONVERSATION_TITLE = 120;

function errorText(cause: unknown, fallback: string) {
  return cause instanceof ApiRequestError ? cause.message : fallback;
}

function RenameDialog({ conversation, onClose }: { conversation: Conversation; onClose: () => void }) {
  const colors = useColors();
  const [title, setTitle] = useState(conversation.title);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    const next = title.trim();
    if (!next) { setError('Informe um título para a conversa.'); return; }
    if (next === conversation.title) { onClose(); return; }
    setSaving(true);
    setError('');
    try {
      const saved = await renameConversation(conversation.id, next);
      conversationChanged({ type: 'renamed', id: conversation.id, title: saved.title });
      onClose();
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível renomear a conversa.'));
      setSaving(false);
    }
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.35)' }}>
        <View style={{ backgroundColor: colors.background, borderRadius: 16, padding: 16, gap: 12 }}>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Renomear conversa</Text>
          <TextField label="Nome da conversa" value={title} onChangeText={setTitle} maxLength={MAX_CONVERSATION_TITLE} autoFocus selectTextOnFocus
            autoCorrect={false} returnKeyType="done" onSubmitEditing={() => void save()} />
          {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><QuietButton label="Cancelar" disabled={saving} onPress={onClose} /></View>
            <View style={{ flex: 1 }}><PrimaryButton label="Salvar" busyLabel="Salvando…" busy={saving} onPress={() => void save()} /></View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * Renaming and excluding a conversation, as the web's pencil and bin in Recentes and in the history. Every screen
 * that lists or shows the conversation hears the change through `useConversationChanges`. Render `dialog` once.
 */
export function useConversationActions() {
  const [renaming, setRenaming] = useState<Conversation | null>(null);

  function remove(conversation: Conversation) {
    Alert.alert('Excluir esta conversa?', 'As mensagens saem do histórico. Os documentos que ela gerou continuam salvos.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir conversa',
        style: 'destructive',
        onPress: () => {
          deleteConversation(conversation.id)
            .then(() => conversationChanged({ type: 'deleted', id: conversation.id }))
            .catch(cause => Alert.alert('Não foi possível excluir a conversa', errorText(cause, 'Tente novamente.')));
        },
      },
    ]);
  }

  const dialog = renaming ? <RenameDialog key={renaming.id} conversation={renaming} onClose={() => setRenaming(null)} /> : null;
  return { rename: setRenaming, remove, dialog };
}

/** The pencil and the bin at the end of a conversation's row. */
export function ConversationRowActions({ conversation, onRename, onRemove }: { conversation: Conversation; onRename: (conversation: Conversation) => void; onRemove: (conversation: Conversation) => void }) {
  const colors = useColors();
  const title = conversation.title || 'Nova conversa';
  const button = (label: string, icon: { ios: string; android: string }, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <Icon name={icon as never} color={colors.mutedForeground} size={16} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {button(`Renomear ${title}`, { ios: 'pencil', android: 'edit' }, () => onRename(conversation))}
      {button(`Excluir ${title}`, { ios: 'trash', android: 'delete' }, () => onRemove(conversation))}
    </View>
  );
}
