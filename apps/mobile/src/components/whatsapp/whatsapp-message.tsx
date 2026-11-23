import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/text';
import { messageDate } from '@k5/contracts/messages/display';
import type { InboxMessage, WhatsAppAttachment } from '@k5/contracts/whatsapp';
import { messageAuthor, messageStatusLabels } from '@k5/contracts/whatsapp-display';
import { Quiet } from '@/components/messages/message-entry';
import { useColors } from '@/lib/theme';
import { attachmentName, isReady, openAttachment, whatsappError } from '@/lib/whatsapp';
import { AlertText } from '@/components/alert-text';

/**
 * A file of the conversation: its name opens it in another app of the phone once the server has it; until then, or
 * when WhatsApp no longer keeps it, the line says so.
 */
export function AttachmentLine({ file }: { file: WhatsAppAttachment }) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const name = attachmentName(file);

  if (!isReady(file)) {
    return (
      <View style={{ gap: 2 }}>
        <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{name}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{file.state === 'pending' ? 'Carregando anexo…' : 'Este anexo não está mais disponível.'}</Text>
      </View>
    );
  }

  async function open(ready: Parameters<typeof openAttachment>[0]) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await openAttachment(ready); } catch (cause) { setError(whatsappError(cause)); } finally { setBusy(false); }
  }

  return (
    <View style={{ gap: 2 }}>
      <Quiet label={busy ? 'Abrindo…' : name} tone="link" disabled={busy} onPress={() => void open(file)} />
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
    </View>
  );
}

/**
 * A message as the web's conversation draws it: the office's in a muted bubble on the right, the contact's plain on
 * the left; under it who wrote, when, and for the office's own where the send stands.
 */
export function WhatsAppMessage({ message, contact }: { message: InboxMessage; contact: string }) {
  const colors = useColors();
  const own = message.direction === 'outbound';
  const muted = { color: colors.mutedForeground, fontSize: 15 } as const;
  return (
    <View accessible={false} style={{ gap: 4, alignItems: own ? 'flex-end' : 'flex-start', paddingHorizontal: 16, paddingVertical: 8 }}>
      <View style={[{ maxWidth: '86%', gap: 6 }, own ? { backgroundColor: colors.muted, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 } : { paddingVertical: 2 }]}>
        {message.deleted ? <Text style={muted}>Mensagem apagada.</Text> : (
          <>
            {message.text ? <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 23 }}>{message.text}</Text> : null}
            {message.attachments.map((file, index) => <AttachmentLine key={file.id ?? index} file={file} />)}
            {!message.text && message.attachments.length === 0 ? <Text style={muted}>Mensagem sem conteúdo disponível.</Text> : null}
          </>
        )}
      </View>
      <Text style={{ color: colors.mutedForeground, fontSize: 12, paddingHorizontal: 4 }}>
        {messageAuthor(message, contact)} · {messageDate(message.createdAt)}{own ? ` · ${messageStatusLabels[message.status]}` : ''}{message.edited ? ' · Editada' : ''}
      </Text>
    </View>
  );
}
