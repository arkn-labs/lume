import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Share, Switch, View } from 'react-native';
import { Text } from '@/components/text';
import { money } from '@k5/contracts/honorarios';
import type { ChargeChannel, HonorarioCharge } from '@k5/contracts/honorarios-charges';
import { Choices } from '@/components/choice-field';
import { AsaasChargeSection } from '@/components/honorarios/asaas-charge';
import { ActionResult, dateTime, QuietButton, useAction } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { newIdempotencyKey } from '@/lib/agenda';
import { ApiRequestError } from '@/lib/api';
import { openWithAnotherApp } from '@/lib/case-files';
import { downloadBoleto, downloadChargePdf, getCharge, markChargeSent, prepareCharge, setChargeOnPortal, uploadBoleto } from '@/lib/honorarios-charges';
import { pickPdf } from '@/lib/pick-file';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

const channels: { value: ChargeChannel; label: string }[] = [{ value: 'whatsapp', label: 'WhatsApp' }, { value: 'email', label: 'E-mail' }, { value: 'other', label: 'Outro' }];
const sentVia: Record<ChargeChannel, string> = { whatsapp: 'WhatsApp', email: 'e-mail', other: 'outro' };
const multiline = { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 } as const;
type Doing = 'save' | 'attach' | 'sent' | 'portal' | 'pdf' | 'share' | 'boleto';
const directBlock: Doing[] = ['save', 'attach'];

function Heading({ children }: { children: string }) {
  const colors = useColors();
  return <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>{children}</Text>;
}

/**
 * The web's ChargeForm, in the place of the agreement's screen: the Asaas charge, then the instructions for paying the
 * lawyer directly (PIX key, instructions, the boleto from the bank), the PDF, the portal, the message and the record of
 * the sending, with the charge's history.
 */
export function ChargeForm({ installmentId, back }: { installmentId: string; back: () => void }) {
  const colors = useColors();
  const action = useAction();
  const [charge, setCharge] = useState<HonorarioCharge | null>(null);
  const [loadError, setLoadError] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [instructions, setInstructions] = useState('');
  const [boleto, setBoleto] = useState<HonorarioCharge['boleto']>(null);
  const [reminders, setReminders] = useState(true);
  const [channel, setChannel] = useState<ChargeChannel>('whatsapp');
  // Which button ran last: only it shows its busy label, and its result shows under its own block of the long screen.
  const [doing, setDoing] = useState<Doing>('save');
  const attempt = useRef<{ input: string; key: string } | null>(null);

  const show = useCallback((value: HonorarioCharge) => {
    setCharge(value); setPixKey(value.pixKey); setInstructions(value.instructions); setBoleto(value.boleto); setReminders(value.remindersEnabled);
  }, []);
  const load = useCallback(async () => {
    setLoadError('');
    try {
      show(await getCharge(installmentId));
    } catch (cause) {
      setLoadError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar a cobrança.');
    }
  }, [installmentId, show]);
  useEffect(() => { void load(); }, [load]);

  const leave = <QuietButton bare label="Voltar às parcelas" disabled={action.pending} onPress={back} />;
  if (!charge) {
    return (
      <View style={{ gap: 16 }}>
        <Heading>Cobrança da parcela</Heading>
        {loadError ? <>
          <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{loadError}</AlertText>
          <QuietButton label="Tentar novamente" onPress={() => void load()} />
        </> : <ActivityIndicator accessibilityLabel="Carregando cobrança…" color={colors.brand} />}
        {leave}
      </View>
    );
  }

  const current = charge;
  const dirty = pixKey.trim() !== current.pixKey || instructions.trim() !== current.instructions || boleto?.id !== current.boleto?.id || reminders !== current.remindersEnabled;
  const inactive = current.installment.status === 'cancelled' || current.installment.pendingCents === 0;
  const locked = action.pending || inactive;
  const sendable = !action.pending && !dirty && Boolean(current.pdfUrl);

  // The key follows the request: a retry of the same fields reuses it, any change starts a new attempt.
  function keyFor(input: object) {
    const fingerprint = JSON.stringify(input);
    if (attempt.current?.input !== fingerprint) attempt.current = { input: fingerprint, key: newIdempotencyKey() };
    return attempt.current.key;
  }
  const act = (name: Doing, work: () => Promise<string | void>) => { setDoing(name); void action.run(work); };
  const save = () => act('save', async () => {
    const draft = { pixKey, instructions, boletoDocumentId: boleto?.id ?? null, remindersEnabled: reminders };
    if (!draft.pixKey.trim() && !draft.instructions.trim() && !draft.boletoDocumentId) throw new ApiRequestError(400, 'Informe uma chave PIX, instruções de pagamento ou um boleto.');
    show(await prepareCharge(installmentId, current.version, draft, keyFor(['prepare', current.version, draft])));
    return 'Cobrança salva. Baixe o PDF ou compartilhe a mensagem para enviar.';
  });
  const sent = () => act('sent', async () => {
    show(await markChargeSent(installmentId, current.version, channel, keyFor(['sent', current.version, channel])));
    return 'Envio registrado no histórico.';
  });
  const attach = () => act('attach', async () => {
    const file = await pickPdf();
    if (!file) return;
    setBoleto(await uploadBoleto(file));
    return 'Boleto anexado ao Cofre. Salve a cobrança para vinculá-lo à parcela.';
  });
  const publication = () => act('portal', async () => {
    const result = await setChargeOnPortal(current, !current.portalPublished);
    setCharge({ ...current, portalPublished: result.published });
    return result.published ? 'Cobrança publicada no portal deste cliente.' : 'Cobrança retirada do portal.';
  });
  const pdf = () => act('pdf', async () => { await openWithAnotherApp(await downloadChargePdf(current), 'application/pdf'); });
  const result = (direct: boolean) => directBlock.includes(doing) === direct ? <ActionResult error={action.error} notice={action.notice} /> : null;
  const boletoFile = current.boleto;
  const message = () => act('share', async () => {
    await Share.share({ message: current.message }).catch(() => { throw new ApiRequestError(0, 'Não foi possível abrir o compartilhamento.'); });
  });

  return (
    <View style={{ gap: 20 }}>
      <View style={{ gap: 4 }}>
        <Heading>{`Cobrança da parcela ${current.installment.number}`}</Heading>
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Emita a cobrança pelo Asaas ou prepare as instruções para pagamento direto ao advogado, com o boleto emitido pelo banco, se houver.</Text>
        <Text style={{ color: colors.foreground, fontSize: 15, paddingTop: 4 }}>Saldo atual: <Text style={{ fontVariant: ['tabular-nums'] }}>{money(current.installment.pendingCents)}</Text></Text>
      </View>

      <AsaasChargeSection installmentId={installmentId} changed={() => void load()} />

      <View style={{ gap: 16 }}>
        <Heading>Instruções para pagamento direto</Heading>
        <TextField label="Chave PIX" value={pixKey} onChangeText={setPixKey} maxLength={140} autoCapitalize="none" autoCorrect={false} editable={!locked} />
        <TextField label="Instruções de pagamento" value={instructions} onChangeText={setInstructions} maxLength={2000} multiline style={multiline}
          placeholder="Nome do titular, banco e orientações para o cliente" editable={!locked} />
        <View style={{ gap: 6 }}>
          <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '500' }}>Boleto em PDF (até 10 MB)</Text>
          {boleto ? <>
            <Text selectable style={{ color: colors.foreground, fontSize: 15 }}>{boleto.name}</Text>
            <QuietButton bare label="Remover da cobrança" disabled={locked} onPress={() => setBoleto(null)} />
          </> : <QuietButton label="Anexar boleto em PDF" disabled={locked} onPress={attach} />}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
          <Text style={{ flex: 1, color: colors.foreground, fontSize: 15 }}>Lembrar o responsável 3 dias antes, no vencimento e a cada 7 dias de atraso.</Text>
          <Switch accessibilityLabel="Lembrar o responsável do vencimento" value={reminders} onValueChange={setReminders} disabled={locked} />
        </View>
        <PrimaryButton label="Salvar cobrança" busyLabel="Salvando…" busy={action.pending && doing === 'save'} disabled={inactive || (action.pending && doing !== 'save')} onPress={save} />
        {result(true)}
      </View>

      {current.version > 0 ? (
        <View style={{ gap: 12, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Heading>Enviar ao cliente</Heading>
          <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 21, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.card, padding: 14 }}>{current.message}</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Compartilhe a mensagem no seu canal habitual. Registre o envio depois de realizá-lo.</Text>
          {dirty ? <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedForeground, fontSize: 14 }}>Salve as alterações antes de enviar.</Text> : null}
          <QuietButton label={current.portalPublished ? 'Retirar cobrança do portal' : 'Publicar cobrança no portal'}
            disabled={action.pending || dirty || (!current.pdfUrl && !current.portalPublished)} onPress={publication} />
          <QuietButton label="Baixar PDF" disabled={!sendable} onPress={pdf} />
          <QuietButton label="Compartilhar mensagem" disabled={!sendable} onPress={message} />
          {boletoFile ? <QuietButton bare label="Baixar boleto" disabled={action.pending}
            onPress={() => act('boleto', async () => { await openWithAnotherApp(await downloadBoleto(boletoFile), 'application/pdf'); })} /> : null}
          <Choices label="Canal de envio" value={channel} options={channels} onChange={setChannel} />
          <PrimaryButton label="Registrar envio realizado" busyLabel="Registrando…" busy={action.pending && doing === 'sent'} disabled={dirty || !current.pdfUrl || (action.pending && doing !== 'sent')} onPress={sent} />
          {result(false)}
        </View>
      ) : null}

      <View style={{ gap: 4, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.border }}>
        <Heading>Histórico da cobrança</Heading>
        {current.history.length ? current.history.map(event => (
          <Text key={event.id} style={{ color: colors.foreground, fontSize: 14, paddingVertical: 8 }}>
            {event.operation === 'prepare' ? 'Cobrança salva' : `Envio registrado (${event.channel ? sentVia[event.channel] : 'outro'})`} por {event.createdByName} em {dateTime(event.createdAt)}{event.notes ? ` — ${event.notes}` : ''}
          </Text>
        )) : <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Nenhuma cobrança preparada.</Text>}
      </View>

      {leave}
    </View>
  );
}
