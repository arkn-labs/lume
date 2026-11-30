import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { MailAttachments } from '@/components/google/mail-attachments';
import { GoogleCancelled, useGoogleAction } from '@/components/google/use-google-action';
import { ActionResult, QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import {
  compositionPayload, fromDraft, getDraft, googleError, newGoogleKey,
  type Composition, type DraftSaveResult, type GoogleOperationState, type SendResult,
} from '@/lib/google';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/** Gmail's limits, as the web's fields. */
const SUBJECT_MAX = 998;
const BODY_MAX = 200_000;
const ADDRESS_PLACEHOLDER = 'nome@exemplo.com, outro@exemplo.com';
const DRAFT_SAVED = 'Rascunho salvo no Gmail.';

/** A new message, or a reply; a quick reply of the Lume comes with its text and the seed the server bound to it, which names the composition too, as on the web. */
const blank = (to = '', subject = '', replyToMessageId: string | null = null, body = '', seedId?: string): Composition =>
  ({ to, cc: '', bcc: '', subject, body, replyToMessageId, attachments: [], ...(seedId ? { seedId, composeId: seedId } : {}) });

const failedOperation = (operation: GoogleOperationState, fallback: string) => operation.errorMessage || fallback;

/**
 * The web's e-mail editor: Para, Cc, Cco, Assunto, Mensagem and Anexos (from the phone or the Cofre), then Enviar, Salvar rascunho, Excluir rascunho and Fechar.
 * A draft opens with its fields; a reply comes with the address, "Re:" and the message it answers, and a quick reply with its text. Sending, like each
 * write to Gmail, may stop for the office's confirmation first.
 */
export default function EmailComposeScreen() {
  const colors = useColors();
  const { rascunho, para, assunto, responder, corpo, semente } = useLocalSearchParams<{ rascunho?: string; para?: string; assunto?: string; responder?: string; corpo?: string; semente?: string }>();
  const { run, sheet } = useGoogleAction();
  const [value, setValue] = useState<Composition | null>(rascunho ? null : blank(para, assunto, responder ?? null, corpo, semente));
  const [busy, setBusy] = useState<'send' | 'draft' | 'delete' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [attaching, setAttaching] = useState(false);
  // A send or save whose answer was lost goes again with the same key, so Gmail gets it once; any change to the message makes new keys.
  const keys = useRef<Partial<Record<'send' | 'draft', string>>>({});
  const keyFor = (kind: 'send' | 'draft') => (keys.current[kind] ??= newGoogleKey());

  useEffect(() => {
    if (!rascunho) return;
    let active = true;
    getDraft(rascunho).then(draft => { if (active) setValue(fromDraft(draft)); })
      .catch(cause => { if (active) setError(googleError(cause, 'Não foi possível abrir o rascunho.')); });
    return () => { active = false; };
  }, [rascunho]);

  const title = value?.draftId ? 'Editar rascunho' : value?.replyToMessageId ? 'Responder' : 'Novo e-mail';
  // An edit after a save makes the saved draft stale, so its notice goes, as on the web; a send or save still in verification keeps its warning.
  const edit = (patch: Partial<Composition>) => {
    keys.current = {};
    setNotice(current => (current === DRAFT_SAVED ? '' : current));
    setValue(current => current && { ...current, ...patch });
  };
  const change = (key: 'to' | 'cc' | 'bcc' | 'subject' | 'body') => (text: string) => edit({ [key]: text });

  async function act(kind: 'send' | 'draft' | 'delete', work: () => Promise<void>) {
    setBusy(kind); setError(''); setNotice('');
    try {
      await work();
    } catch (cause) {
      if (!(cause instanceof GoogleCancelled)) setError(googleError(cause, 'Não foi possível concluir. Tente novamente.'));
    } finally {
      setBusy(null);
    }
  }

  const send = () => act('send', async () => {
    const { operation } = await run<SendResult>('send', compositionPayload(value!, keyFor('send')));
    if (operation.status === 'succeeded') { router.back(); return; }
    if (operation.status === 'failed') { setError(failedOperation(operation, 'O Google não enviou o e-mail.')); return; }
    setNotice('O envio está em verificação no Google. Aguarde antes de tentar novamente.');
  });

  const saveDraft = () => act('draft', async () => {
    const { draft, operation } = await run<DraftSaveResult>('draft-save', compositionPayload(value!, keyFor('draft')));
    if (draft) { keys.current = {}; setValue(fromDraft(draft)); setNotice(DRAFT_SAVED); return; }
    if (operation.status === 'failed') { setError(failedOperation(operation, 'O Google não salvou o rascunho.')); return; }
    setNotice('O salvamento está em verificação no Google.');
  });

  const deleteDraft = () => act('delete', async () => {
    const { success } = await run<{ success: boolean }>('draft-delete', { draftId: value!.draftId, idempotencyKey: newGoogleKey() });
    if (success) { router.back(); return; }
    setNotice('A exclusão está em verificação no Google.');
  });

  const screen = <Stack.Screen options={{ title }} />;
  if (!value) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, padding: 16 }}>
        {screen}
        {error ? <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
          : <ActivityIndicator accessibilityLabel="Carregando rascunho…" color={colors.brand} style={{ flex: 1 }} />}
      </View>
    );
  }
  const working = busy !== null;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.background }}>
      {screen}
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <TextField label="Para" value={value.to} onChangeText={change('to')} placeholder={ADDRESS_PLACEHOLDER} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" editable={!working} />
        <TextField label="Cc" value={value.cc} onChangeText={change('cc')} placeholder={ADDRESS_PLACEHOLDER} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" editable={!working} />
        <TextField label="Cco" value={value.bcc} onChangeText={change('bcc')} placeholder={ADDRESS_PLACEHOLDER} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" editable={!working} />
        <TextField label="Assunto" value={value.subject} onChangeText={change('subject')} maxLength={SUBJECT_MAX} editable={!working} />
        <TextField label="Mensagem" value={value.body} onChangeText={change('body')} maxLength={BODY_MAX} multiline textAlignVertical="top" editable={!working}
          style={{ minHeight: 208, paddingTop: 12 }} />
        <MailAttachments attachments={value.attachments} disabled={working} onError={setError} onBusy={setAttaching}
          onChange={attachments => edit({ attachments })} />
        <ActionResult error={error} notice={notice} />
        <PrimaryButton label="Enviar" busyLabel="Enviando…" busy={busy === 'send'} disabled={working || attaching} onPress={() => void send()} />
        <QuietButton label={busy === 'draft' ? 'Salvando…' : 'Salvar rascunho'} disabled={working || attaching} onPress={() => void saveDraft()} />
        {value.draftId ? <QuietButton label={busy === 'delete' ? 'Excluindo…' : 'Excluir rascunho'} disabled={working} onPress={() => void deleteDraft()} /> : null}
        <QuietButton bare label="Fechar" disabled={working} onPress={() => router.back()} />
      </ScrollView>
      {sheet}
    </KeyboardAvoidingView>
  );
}
