import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { addressOf, fullDate, getStatus, getThread, googleError, type MailMessage, type MailThread } from '@/lib/google';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/** "Re: " once, as the web's reply. */
const replySubject = (subject: string) => (/^re:/i.test(subject) ? subject : `Re: ${subject}`);
const kilobytes = (size: number) => `${Math.ceil(size / 1024)} KB`;

/** One message as the web's reader: the sender, who it went to and when, the text, the attachments and "Responder". */
function Message({ mail, own }: { mail: MailMessage; own: string | null }) {
  const colors = useColors();
  const sentTo = [`Para: ${mail.to.join(', ')}`, mail.cc.length ? `Cc: ${mail.cc.join(', ')}` : '', fullDate(mail.date)].filter(Boolean).join(' · ');
  // Following up on one's own message goes back to the people it was sent to.
  const reply = () => router.push({ pathname: '/email-escrever', params: {
    para: own && addressOf(mail.from).toLowerCase() === own ? mail.to.join(', ') : addressOf(mail.from),
    assunto: replySubject(mail.subject), responder: mail.id,
  } });
  return (
    <View style={{ paddingVertical: 20, gap: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <View style={{ gap: 4 }}>
        <Text selectable style={{ color: colors.foreground, fontSize: 15, fontWeight: '600' }}>{mail.from}</Text>
        <Text selectable style={{ color: colors.mutedForeground, fontSize: 13 }}>{sentTo}</Text>
      </View>
      <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 22 }}>{mail.text || 'Esta mensagem não tem texto legível.'}</Text>
      {mail.attachments.length ? (
        <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
          <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '600' }}>Anexos</Text>
          {mail.attachments.map(file => (
            <Text key={file.partId} numberOfLines={1} style={{ color: colors.foreground, fontSize: 14 }}>📎 {file.filename} · {kilobytes(file.size)}</Text>
          ))}
        </View>
      ) : null}
      <QuietButton label="Responder" accessibilityLabel={`Responder a ${mail.from}`} onPress={reply} />
    </View>
  );
}

/** A Gmail conversation, its messages oldest first as the web's reader, each with "Responder". */
export default function EmailThreadScreen() {
  const colors = useColors();
  const { id, assunto } = useLocalSearchParams<{ id: string; assunto?: string }>();
  const [thread, setThread] = useState<MailThread | null>(null);
  const [own, setOwn] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      // The account's address only picks who a reply goes to; without it the conversation still opens.
      getStatus().then(status => setOwn(status.connection?.email.toLowerCase() ?? null)).catch(() => undefined);
      setThread(await getThread(id));
    } catch (cause) {
      setError(googleError(cause, 'Não foi possível abrir a conversa.'));
    }
  }, [id]);
  // Read again on coming back, so a reply just sent is already in the conversation.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const screen = <Stack.Screen options={{ title: thread?.subject || assunto || '(sem assunto)' }} />;
  if (!thread) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {screen}
        {error ? (
          <View style={{ padding: 16, gap: 16 }}>
            <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
            <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
          </View>
        ) : <ActivityIndicator accessibilityLabel="Carregando mensagem…" color={colors.brand} style={{ flex: 1 }} />}
      </View>
    );
  }
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}>
      {screen}
      <Text accessibilityRole="header" selectable style={{ color: colors.foreground, fontSize: 20, fontWeight: '600', paddingTop: 16 }}>{thread.subject || '(sem assunto)'}</Text>
      {thread.messages.map(mail => <Message key={mail.id} mail={mail} own={own} />)}
    </ScrollView>
  );
}
