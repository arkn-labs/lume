import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import type { VaultCase } from '@k5/contracts/vault-case';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { MailImport } from '@/components/google/mail-import';
import { GoogleCancelled, useGoogleAction } from '@/components/google/use-google-action';
import { listCases } from '@/lib/cases';
import { addressOf, fullDate, getStatus, getThread, googleError, newGoogleKey, type AttachmentImport, type MailMessage, type MailThread } from '@/lib/google';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/** "Re: " once, as the web's reply. */
const replySubject = (subject: string) => (/^re:/i.test(subject) ? subject : `Re: ${subject}`);

/** The case every message's "Importar para o caso" shares, as the web's reader keeps one choice for the conversation. */
type Importer = Omit<Parameters<typeof MailImport>[0], 'mail'>;

/** One message as the web's reader: the sender, who it went to and when, the text, the attachments and "Responder". */
function Message({ mail, own, importer }: { mail: MailMessage; own: string | null; importer: Importer }) {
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
      {mail.attachments.length ? <MailImport mail={mail} {...importer} /> : null}
      <QuietButton label="Responder" accessibilityLabel={`Responder a ${mail.from}`} onPress={reply} />
    </View>
  );
}

/** A Gmail conversation, its messages oldest first as the web's reader, each with "Responder" and its attachments' import. */
export default function EmailThreadScreen() {
  const colors = useColors();
  const { id, assunto } = useLocalSearchParams<{ id: string; assunto?: string }>();
  const { run, sheet } = useGoogleAction();
  const [thread, setThread] = useState<MailThread | null>(null);
  const [own, setOwn] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [cases, setCases] = useState<VaultCase[] | null>(null);
  const [caseId, setCaseId] = useState('');
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');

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

  const hasAttachments = Boolean(thread?.messages.some(mail => mail.attachments.length));
  useEffect(() => {
    if (!hasAttachments || cases) return;
    let active = true;
    listCases().then(list => { if (active) setCases(list); })
      .catch(cause => { if (active) { setCases([]); setFailure(googleError(cause, 'Não foi possível carregar os casos.')); } });
    return () => { active = false; };
  }, [hasAttachments, cases]);

  async function importPart(messageId: string, partId: string) {
    if (!caseId) { setFailure('Escolha o caso que receberá o anexo.'); return; }
    setImporting(true); setFailure(''); setNotice('');
    try {
      const result = await run<AttachmentImport>('attachment-import', { messageId, partId, caseId, idempotencyKey: newGoogleKey() });
      setNotice(result.import.status === 'queued' ? 'Anexo enviado para importação no Cofre.' : 'Importação registrada no Cofre.');
    } catch (cause) {
      if (!(cause instanceof GoogleCancelled)) setFailure(googleError(cause, 'Não foi possível importar o anexo.'));
    } finally {
      setImporting(false);
    }
  }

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
  const importer: Importer = { cases, caseId, onCase: setCaseId, busy: importing, onImport: (messageId, partId) => void importPart(messageId, partId) };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}>
      {screen}
      {sheet}
      <Text accessibilityRole="header" selectable style={{ color: colors.foreground, fontSize: 20, fontWeight: '600', paddingTop: 16 }}>{thread.subject || '(sem assunto)'}</Text>
      {failure ? <AlertText style={{ color: colors.destructive, fontSize: 14, paddingTop: 12 }}>{failure}</AlertText> : null}
      {notice ? (
        <View style={{ gap: 4, paddingTop: 12 }}>
          <AlertText style={{ color: colors.mutedForeground, fontSize: 14 }}>{notice}</AlertText>
          {caseId ? <QuietButton bare label="Abrir o caso" onPress={() => router.push({ pathname: '/casos/[id]', params: { id: caseId } })} /> : null}
        </View>
      ) : null}
      {thread.messages.map(mail => <Message key={mail.id} mail={mail} own={own} importer={importer} />)}
    </ScrollView>
  );
}
