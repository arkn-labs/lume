import { useRef, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { Text } from '@/components/text';
import { portalFileOrigin, type PortalManage } from '@k5/contracts/client-portal/contracts';
import { browserName, shortHash, signatureStateWords, signatureStatus, type OfficeSignature, type PortalWork } from '@k5/contracts/client-portal/work-contracts';
import { ChoiceField } from '@/components/choice-field';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { openWithAnotherApp } from '@/lib/case-files';
import { pickPdf } from '@/lib/pick-file';
import { cancelSignature, downloadPortalFile, newPortalKey, publishPortalDocument, publishPortalPdf, removePortalFile, sendForSignature, type DocumentSource } from '@/lib/portal';
import { useColors } from '@/lib/theme';
import { ActionResult, dateTime, QuietButton, useAction } from './portal-kit';

type Mode = DocumentSource['kind'];
type Item = { id: string; label: string; title: string; version?: number };

const modes = [{ value: 'vault', label: 'Cofre (PDF)' }, { value: 'artifact', label: 'Documento do Lume' }, { value: 'file', label: 'PDF já publicado no portal' }];
const empties: Record<Mode, string> = { vault: 'Nenhum PDF do Cofre disponível', artifact: 'Nenhum documento disponível', file: 'Nenhum PDF sem pedido de assinatura' };
const withoutPdf = (name: string) => name.replace(/\.pdf$/i, '');

/** What each origin offers, as the web's second select: a PDF already published shows only while it has no live request. */
function itemsOf(mode: Mode, data: PortalManage, work: PortalWork): Item[] {
  if (mode === 'vault') return work.vaultDocuments.map(item => ({ id: item.id, label: item.name, title: withoutPdf(item.name) }));
  if (mode === 'artifact') return data.artifacts.map(item => ({ id: item.id, label: `${item.title} · versão ${item.version}`, title: item.title, version: item.version }));
  return data.files.filter(row => row.kind === 'published' && !work.signatures.some(signature => signature.fileId === row.id && signature.state !== 'cancelled'))
    .map(row => ({ id: row.id, label: row.name, title: withoutPdf(row.name) }));
}

function sourceOf(mode: Mode, item: Item): DocumentSource {
  if (mode === 'vault') return { kind: 'vault', documentId: item.id };
  if (mode === 'artifact') return { kind: 'artifact', artifactId: item.id, version: item.version! };
  return { kind: 'file', fileId: item.id };
}

/** Downloads a file of the portal with the session and hands it to the phone's viewer for its type. */
const openFile = async (file: { id: string; name: string; url: string }, mimeType: string) => openWithAnotherApp(await downloadPortalFile(file), mimeType);

function Heading({ children }: { children: string }) {
  const colors = useColors();
  return <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 16, fontWeight: '600' }}>{children}</Text>;
}

/** The form that sends a document, published as it is or with a request for the client's signature. */
function SendForm({ clientId, data, work, reload }: { clientId: string; data: PortalManage; work: PortalWork; reload: () => void }) {
  const colors = useColors();
  const [mode, setMode] = useState<Mode>('vault');
  const [itemId, setItemId] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [asking, setAsking] = useState(true);
  const attempt = useRef(newPortalKey());
  const send = useAction();
  const items = itemsOf(mode, data, work);
  const chosen = items.find(item => item.id === itemId) ?? null;
  const options = [{ value: '', label: items.length ? 'Escolha um documento' : empties[mode] }, ...items.map(item => ({ value: item.id, label: item.label }))];

  const changeMode = (next: string) => { setMode(next as Mode); setItemId(''); attempt.current = newPortalKey(); };
  const choose = (next: string) => {
    setItemId(next); attempt.current = newPortalKey();
    const item = items.find(entry => entry.id === next);
    if (item) setTitle(item.title);
  };
  const submit = () => void send.run(async () => {
    if (!chosen) throw new ApiRequestError(400, 'Escolha um documento.');
    const source = sourceOf(mode, chosen);
    if (asking) await sendForSignature(clientId, { title: title.trim() || chosen.title, message: message.trim(), source }, attempt.current);
    else if (source.kind === 'file') throw new ApiRequestError(400, 'Este PDF já está publicado. Ligue o pedido de assinatura para enviá-lo.');
    else await publishPortalDocument(clientId, source, attempt.current);
    setItemId(''); setTitle(''); setMessage(''); attempt.current = newPortalKey();
    reload();
    return asking ? 'Documento enviado para assinatura. O cliente vê o pedido no portal.' : 'Documento publicado para o cliente.';
  });

  return (
    <View style={{ gap: 12 }}>
      <Heading>Enviar documento ao cliente</Heading>
      <ChoiceField label="De onde vem o documento" value={mode} options={modes} onChange={changeMode} />
      <ChoiceField label="Documento" value={itemId} options={options} onChange={choose} />
      <TextField label="Título que o cliente vê" value={title} onChangeText={setTitle} editable={!send.pending} maxLength={200} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 }}>
        <Text style={{ flex: 1, color: colors.foreground, fontSize: 16 }}>Pedir a assinatura do cliente neste documento</Text>
        <Switch accessibilityLabel="Pedir a assinatura do cliente neste documento" value={asking} onValueChange={setAsking} disabled={send.pending} />
      </View>
      {asking ? (
        <TextField label="Recado ao cliente (opcional)" value={message} onChangeText={setMessage} editable={!send.pending} maxLength={1000} multiline
          style={{ minHeight: 72, paddingTop: 12, textAlignVertical: 'top' }} />
      ) : null}
      <PrimaryButton label={asking ? 'Enviar para assinatura' : 'Publicar para o cliente'} busyLabel="Enviando…" busy={send.pending} disabled={!chosen || (mode === 'file' && !asking)} onPress={submit} />
      <ActionResult error={send.error} notice={send.notice} />
      <Text style={{ color: colors.mutedForeground, fontSize: 13, lineHeight: 19 }}>
        A assinatura é um aceite eletrônico simples: o cliente digita o nome completo e marca “li e concordo”. O Lume guarda a data e a hora, o endereço de IP, o navegador e o hash do documento. Não é assinatura com certificado ICP-Brasil.
      </Text>
    </View>
  );
}

/** One request for signature: its state, whether the client opened it, and the record of who signed. */
function SignatureRow({ clientId, signature, reload }: { clientId: string; signature: OfficeSignature; reload: () => void }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const action = useAction();
  const pending = signature.state === 'pending';
  const record = [
    ['Assinou', `${signature.signerName} (${signature.signerEmail})`], ['Quando', signature.signedAt ? dateTime(signature.signedAt) : ''],
    ['IP', signature.signerIp ?? 'não registrado'], ['Navegador', browserName(signature.signerUserAgent) ?? 'não registrado'],
    ['Hash SHA-256', shortHash(signature.documentSha256)], ['Declaração', signature.acceptanceText ?? ''],
  ];
  return (
    <View style={{ gap: 4, paddingVertical: 10 }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'baseline' }}>
        <Text style={{ flex: 1, color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{signature.title}</Text>
        <Text style={{ color: pending ? colors.destructive : colors.mutedForeground, fontSize: 14 }}>{signatureStateWords[signature.state]}</Text>
      </View>
      <Text style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 21 }}>{signatureStatus(signature, dateTime)}</Text>
      <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{dateTime(signature.requestedAt)}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 }}>
        <QuietButton bare label="Baixar documento" disabled={action.pending}
          onPress={() => void action.run(() => openFile({ id: signature.fileId, name: signature.fileName, url: signature.documentUrl }, 'application/pdf'))} />
        {signature.state === 'signed' ? <QuietButton bare label={open ? 'Ocultar registro' : 'Ver registro da assinatura'} onPress={() => setOpen(value => !value)} /> : null}
        {pending ? <QuietButton bare label="Cancelar pedido" disabled={action.pending}
          onPress={() => void action.run(async () => { await cancelSignature(clientId, signature.id); reload(); return 'Pedido de assinatura cancelado.'; })} /> : null}
      </View>
      {open && signature.state === 'signed' ? (
        <View style={{ gap: 8, borderRadius: 12, backgroundColor: colors.muted, paddingHorizontal: 14, paddingVertical: 12 }}>
          {record.map(([label, value]) => (
            <View key={label} style={{ gap: 2 }}>
              <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{label}</Text>
              <Text selectable style={{ color: colors.foreground, fontSize: 14, lineHeight: 20 }}>{value}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <ActionResult error={action.error} notice={action.notice} />
    </View>
  );
}

/** The files exchanged on the portal, each one opened on the phone or taken off the portal, and a PDF of the phone to publish. */
function FileList({ clientId, files, reload }: { clientId: string; files: PortalManage['files']; reload: () => void }) {
  const colors = useColors();
  const action = useAction();
  // The key belongs to one PDF: a retry of the same file reuses it, another file starts a new attempt.
  const upload = useRef<{ file: string; key: string } | null>(null);
  const separator = <View style={{ height: 1, backgroundColor: colors.border }} />;

  const publish = () => void action.run(async () => {
    const file = await pickPdf();
    if (!file) return;
    const identity = `${file.name}:${file.size ?? ''}`;
    if (upload.current?.file !== identity) upload.current = { file: identity, key: newPortalKey() };
    await publishPortalPdf(clientId, file, upload.current.key);
    upload.current = null;
    reload();
    return 'PDF publicado para o cliente. Escolha “PDF já publicado no portal” acima para pedir a assinatura.';
  });

  return (
    <View style={{ gap: 8 }}>
      <Heading>Arquivos trocados</Heading>
      {files.length ? <View>{files.map((row, index) => (
        <View key={row.id}>
          {index ? separator : null}
          <View style={{ gap: 4, paddingVertical: 10 }}>
            <Pressable accessibilityRole="link" accessibilityLabel={`Abrir ${row.name}`} disabled={action.pending} onPress={() => void action.run(() => openFile(row, row.mimeType))} hitSlop={6}
              style={{ minHeight: 32, justifyContent: 'center', alignSelf: 'flex-start' }}>
              <Text style={{ color: colors.brandInk, fontSize: 16, textDecorationLine: 'underline' }}>{row.name}</Text>
            </Pressable>
            <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{portalFileOrigin(row)} · {dateTime(row.createdAt)}</Text>
            <QuietButton bare label="Retirar" accessibilityLabel={`Retirar ${row.name} do portal`} disabled={action.pending}
              onPress={() => void action.run(async () => { await removePortalFile(clientId, row.id); reload(); return 'Arquivo retirado do portal.'; })} />
          </View>
        </View>
      ))}</View> : <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingVertical: 8 }}>Nenhum arquivo publicado ou enviado.</Text>}
      <QuietButton label={action.pending ? 'Aguarde…' : 'Publicar PDF do aparelho (até 20 MB)'} disabled={action.pending} onPress={publish} />
      <ActionResult error={action.error} notice={action.notice} />
      <Text style={{ color: colors.mutedForeground, fontSize: 13, lineHeight: 19 }}>
        Cobranças se publicam dentro da parcela, em Honorários. Comprovantes enviados pelo cliente aguardam a sua conferência e não dão baixa automática.
      </Text>
    </View>
  );
}

/**
 * Documents the lawyer sends to the client, with or without a request for signature, as the web's DocumentsPanel:
 * the form, the signatures with who opened and who signed, and the files exchanged on the portal.
 */
export function PortalDocuments({ clientId, data, work, reload }: { clientId: string; data: PortalManage; work: PortalWork; reload: () => void }) {
  const colors = useColors();
  const separator = <View style={{ height: 1, backgroundColor: colors.border }} />;
  return (
    <View style={{ gap: 28 }}>
      <SendForm clientId={clientId} data={data} work={work} reload={reload} />
      <View>
        <Heading>Assinaturas</Heading>
        {work.signatures.length ? work.signatures.map((signature, index) => (
          <View key={signature.id}>{index ? separator : null}<SignatureRow clientId={clientId} signature={signature} reload={reload} /></View>
        )) : <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingVertical: 8 }}>Nenhum documento enviado para assinatura.</Text>}
      </View>
      <FileList clientId={clientId} files={data.files} reload={reload} />
    </View>
  );
}
