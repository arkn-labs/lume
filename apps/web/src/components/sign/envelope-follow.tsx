'use client';
import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { z } from 'zod';
import { InitialsAvatar, SegmentedBar, StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { viewTitle } from '@/components/canvas/canvas-page';
import { BackLink } from '@/components/agenda-detail';
import { portalLink } from '@/components/client-portal/client';
import { CaseSelect, type PortalCase } from '@/components/client-portal/office-vault';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import {
  ArrowClockwiseIcon, ArrowSquareOutIcon, CheckCircleIcon, CircleNotchIcon, CopyIcon, DownloadSimpleIcon, FilePdfIcon, FolderLockIcon, ShieldCheckIcon, WarningCircleIcon,
} from '@/components/ui/icons';
import { clientHref } from '@k5/contracts/office-routes';
import { cn } from '@/lib/utils';
import {
  auditLine, dateTime, deadlineWords, envelopeCall, envelopeDetailDto, EnvelopeRequestError, envelopeState, envelopeSummaryDto, envelopeUrl,
  failureWords, json, roleLabel, signerHue, signerNames, stateWords, vaultArchiveDto, type DetailSigner, type EnvelopeDetail, type VaultArchive,
} from './office-envelope';

/*
 * An envelope after it was sent: where it stands, who signed and when, the trail in plain words,
 * the files and what the office can still do (cancel with a reason, seal again after a failure,
 * open /verify) and where the signed copies stand in the Cofre. While the PDF is being sealed or copied
 * to the Cofre the page reads again every 15 s, and whenever the tab comes back into view.
 */

const POLL_MS = 15_000;
const POLL_TIMES = 40;
const open = (status: EnvelopeDetail['status']) => status === 'sent' || status === 'in_progress';

function signerLine(signer: DetailSigner, envelope: EnvelopeDetail, turn: number | null): { text: string; tone: StatusTone } {
  if (signer.status === 'signed' && signer.signedAt) return { text: `Assinou em ${dateTime(signer.signedAt)}`, tone: 'success' };
  if (signer.status === 'declined') return { text: `Recusou${signer.declinedAt ? ` em ${dateTime(signer.declinedAt)}` : ''}${signer.declineReason ? `: ${signer.declineReason}` : ''}`, tone: 'danger' };
  if (!open(envelope.status)) return { text: 'Não assinou', tone: 'muted' };
  if (turn !== null && signer.order === turn) return { text: signer.status === 'notified' ? 'Recebeu o pedido, falta assinar' : 'É a vez de assinar', tone: 'warning' };
  return { text: 'Espera a vez', tone: 'muted' };
}

export function EnvelopeFollow({ initial, client, notice, caseName, cases }: {
  initial: EnvelopeDetail;
  client: { id: string; name: string };
  notice?: string;
  caseName: string | null;
  /** The client's cases, where a pending archive can be filed. */
  cases: PortalCase[];
}) {
  const id = useId();
  const [envelope, setEnvelope] = useState(initial);
  const [polls, setPolls] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'void' | 'retry' | null>(null);
  const [actionError, setActionError] = useState('');
  const [copied, setCopied] = useState('');
  const state = envelopeState(envelope.status, envelope.finalization);
  const sealing = state === 'finalizing';
  const archiving = envelope.status === 'completed' && envelope.vaultArchive?.status === 'queued';
  const watching = sealing || archiving;

  // Read again: on demand, when the tab comes back, and every 15 s while sealing or copying to the Cofre (40 times at most).
  useEffect(() => {
    if (!refresh) return;
    const controller = new AbortController();
    envelopeCall(envelopeUrl(envelope.id), envelopeDetailDto, { signal: controller.signal })
      .then(fresh => { setEnvelope(fresh); setLoadError(''); })
      .catch(error => { if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : 'Não foi possível atualizar o envelope.'); });
    return () => controller.abort();
  }, [refresh, envelope.id]);
  useEffect(() => {
    if (!watching && !open(envelope.status)) return;
    const visible = () => { if (document.visibilityState === 'visible') setRefresh(value => value + 1); };
    document.addEventListener('visibilitychange', visible);
    return () => document.removeEventListener('visibilitychange', visible);
  }, [watching, envelope.status]);
  useEffect(() => {
    if (!watching || polls >= POLL_TIMES) return;
    const timer = window.setTimeout(() => { setPolls(value => value + 1); setRefresh(value => value + 1); }, POLL_MS);
    return () => window.clearTimeout(timer);
  }, [watching, polls, envelope.updatedAt, envelope.vaultArchive?.status]);

  async function act(kind: 'void' | 'retry') {
    setBusy(kind); setActionError('');
    const body = kind === 'void' ? { version: envelope.version, reason: reason.trim() } : { version: envelope.version };
    try {
      await envelopeCall(envelopeUrl(envelope.id, `/${kind}`), envelopeSummaryDto, json('POST', body));
      setEnvelope(await envelopeCall(envelopeUrl(envelope.id), envelopeDetailDto));
      if (kind === 'void') { setVoiding(false); setReason(''); }
      setPolls(0);
    } catch (error) {
      if (error instanceof EnvelopeRequestError && error.status === 409) {
        setActionError('O envelope mudou enquanto você olhava. Atualizamos a página; confira e tente de novo.');
        setRefresh(value => value + 1);
      } else setActionError(error instanceof Error ? error.message : 'Não foi possível concluir.');
    } finally { setBusy(null); }
  }

  const signers = [...envelope.signers].sort((a, b) => a.order - b.order);
  const signed = signers.filter(signer => signer.status === 'signed').length;
  const declined = signers.filter(signer => signer.status === 'declined').length;
  const waiting = signers.filter(signer => signer.status !== 'signed' && signer.status !== 'declined');
  const turn = waiting.length && !declined ? Math.min(...waiting.map(signer => signer.order)) : null;
  const names = signerNames(envelope.signers);
  const words = stateWords[state];
  const deadline = deadlineWords(envelope.expiresAt, !open(envelope.status));
  const canVoid = open(envelope.status) || state === 'failed';
  const completed = envelope.status === 'completed';
  const download = (kind: string) => envelopeUrl(envelope.id, `/downloads/${kind}`);
  const portalSigner = open(envelope.status)
    ? signers.find(signer => signer.portalAccessId && signer.status !== 'signed' && signer.status !== 'declined')
    : undefined;
  const failureCode = envelope.finalization?.lastErrorCode ?? '';

  async function copyPortalLink(accessId: string) {
    const link = `${window.location.origin}/client${portalLink(accessId, { kind: 'signature', id: envelope.id })}`;
    try { await navigator.clipboard.writeText(link); setCopied('Link do portal copiado.'); }
    catch { setCopied('Não foi possível copiar. Copie da barra do navegador do cliente.'); }
  }

  return <div className="mx-auto flex w-full max-w-[880px] flex-col gap-10 px-4 pt-[18px] pb-16 md:gap-14 md:px-12 md:pt-10">
    <div className="flex flex-col gap-3">
      <BackLink href={`${clientHref(client.id)}?portal=documentos`}>{client.name}</BackLink>
      <div className="flex flex-col gap-1.5">
        <p className="text-[13px] text-muted-foreground">Envelope de assinatura{caseName ? `, caso ${caseName}` : ''}</p>
        <h1 className={cn(viewTitle, 'min-w-0 break-words')}>{envelope.title}</h1>
      </div>
      {notice && <p role="status" className="text-[14px] text-success-ink">{notice}</p>}
    </div>

    {/* The view's one panel: where the envelope stands, drawn as the signers' bar. */}
    <section aria-label="Situação" className="flex flex-col gap-5 rounded-4xl bg-canvas px-5 py-6 md:px-8 md:py-7">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p className="flex items-center gap-2 text-[17px]">
          {sealing && <CircleNotchIcon aria-hidden="true" className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" />}
          <StatusText tone={words.tone} className="text-[17px]">{sealing ? 'Selando o PDF…' : words.text}</StatusText>
        </p>
        {deadline && <StatusText tone={deadline.tone} className="text-[13.5px]">{deadline.text}</StatusText>}
      </div>
      <div className="flex flex-col gap-2">
        <SegmentedBar units label={`${signed} de ${signers.length} assinaram${declined ? `, ${declined} recusou` : ''}`}
          parts={[{ value: signed, tone: 'success' }, { value: declined, tone: 'danger' }, { value: signers.length - signed - declined, tone: 'muted' }]} />
        <p className="text-[13.5px] tabular-nums text-muted-foreground">{signed} de {signers.length} {signers.length === 1 ? 'assinou' : 'assinaram'}
          {envelope.sentAt ? `. Enviado em ${dateTime(envelope.sentAt)}` : ''}{envelope.completedAt ? `. Concluído em ${dateTime(envelope.completedAt)}` : ''}.</p>
      </div>
      {state === 'failed' && <div className="flex flex-col gap-3">
        <p className="flex items-start gap-2 text-[14px] text-destructive"><WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>Todos assinaram, mas o selo do PDF falhou. {failureWords[failureCode] ?? 'O motivo não foi registrado.'} As assinaturas continuam guardadas.</span></p>
        <Button className="self-start [&_svg]:size-4" disabled={busy !== null} onClick={() => void act('retry')}>
          {busy === 'retry' ? <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <ArrowClockwiseIcon aria-hidden="true" />}Tentar selar de novo
        </Button>
      </div>}
      {sealing && polls >= POLL_TIMES && <p className="text-[13.5px] text-muted-foreground">O selo está demorando. <button type="button" className="underline underline-offset-4" onClick={() => { setPolls(0); setRefresh(value => value + 1); }}>Ver de novo</button></p>}
      {envelope.status === 'voided' && envelope.voidReason && <p className="text-[14px] text-muted-foreground">Cancelado{envelope.voidedAt ? ` em ${dateTime(envelope.voidedAt)}` : ''}: {envelope.voidReason}</p>}
      {loadError && <p role="alert" className="text-[13.5px] text-destructive">{loadError}</p>}
    </section>

    <section aria-labelledby={`${id}-who`} className="flex flex-col gap-[18px]">
      <h2 id={`${id}-who`} className="font-heading text-[20px] tracking-[-0.015em]">Quem assina</h2>
      <ol className="flex flex-col gap-1">
        {signers.map(signer => {
          const line = signerLine(signer, envelope, turn);
          const hue = signerHue(envelope.signers.findIndex(item => item.id === signer.id));
          return <li key={signer.id} className="flex min-h-14 min-w-0 items-center gap-3 py-2">
            <span className="relative shrink-0"><InitialsAvatar name={signer.name} /><span aria-hidden="true" className={cn('absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-background', hue.dot)} /></span>
            <div className="flex min-w-0 flex-1 flex-col gap-px">
              <span className="truncate text-[14.5px] font-medium">{signer.name}</span>
              <span className="truncate text-[13px] text-muted-foreground">{roleLabel[signer.role]}, {signer.portalAccessId ? 'no portal do cliente' : `link por e-mail para ${signer.email}`}</span>
              <StatusText tone={line.tone} className="text-[13px]">{line.text}</StatusText>
            </div>
            <span className="hidden shrink-0 text-[12.5px] tabular-nums text-muted-foreground sm:block">{signer.order + 1}º</span>
          </li>;
        })}
      </ol>
      {portalSigner?.portalAccessId && <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" className="-ml-3 text-muted-foreground [&_svg]:size-3.5" onClick={() => void copyPortalLink(portalSigner.portalAccessId!)}><CopyIcon aria-hidden="true" />Copiar o link do portal para {portalSigner.name}</Button>
        {copied && <span role="status" className="text-[13px] text-muted-foreground">{copied}</span>}
      </div>}
      {envelope.copyRecipients.length > 0 && <p className="text-[13.5px] text-muted-foreground">Cópia ao final para {envelope.copyRecipients.map(copy => copy.name).join(', ')}.</p>}
    </section>

    <section aria-labelledby={`${id}-files`} className="flex flex-col gap-[18px]">
      <h2 id={`${id}-files`} className="font-heading text-[20px] tracking-[-0.015em]">Arquivos</h2>
      <div className="flex flex-wrap gap-2">
        {completed && <Button asChild className="[&_svg]:size-4"><a href={download('signed')}><DownloadSimpleIcon aria-hidden="true" />PDF assinado</a></Button>}
        {completed && <Button asChild variant="outline" className="[&_svg]:size-4"><a href={download('certificate')}><ShieldCheckIcon aria-hidden="true" />Certificado interno</a></Button>}
        <Button asChild variant="outline" className="[&_svg]:size-4"><a href={download('source')}><FilePdfIcon aria-hidden="true" />Original</a></Button>
        {completed && <Button asChild variant="ghost" className="text-muted-foreground [&_svg]:size-4"><a href="/verify" target="_blank" rel="noopener">Conferir em /verify<ArrowSquareOutIcon aria-hidden="true" /><span className="sr-only">, abre em nova aba</span></a></Button>}
      </div>
      <p className="max-w-[56ch] text-[13.5px] leading-relaxed text-muted-foreground">
        {completed ? 'O certificado interno traz e-mails, IPs e navegadores de quem assinou. Quem assinou recebe uma versão sem esses dados.'
          : open(envelope.status) || envelope.status === 'finalizing'
            ? 'O PDF assinado e o certificado aparecem aqui quando todos assinarem e o selo terminar.'
            : 'Este envelope foi encerrado sem selo. Só o PDF original fica disponível.'}
      </p>
      {completed && envelope.vaultArchive && <VaultPanel envelopeId={envelope.id} archive={envelope.vaultArchive} clientId={client.id} cases={cases}
        stalled={archiving && polls >= POLL_TIMES}
        onArchive={archive => { setEnvelope(current => ({ ...current, vaultArchive: archive })); setPolls(0); setRefresh(value => value + 1); }} />}
    </section>

    <section aria-labelledby={`${id}-trail`} className="flex flex-col gap-[18px]">
      <h2 id={`${id}-trail`} className="font-heading text-[20px] tracking-[-0.015em]">Histórico</h2>
      <ol className="relative flex flex-col">
        {[...envelope.audit].reverse().map((event, index, list) => {
          const line = auditLine(event, names);
          const dot = { success: 'bg-success', warning: 'bg-warning', danger: 'bg-destructive', lume: 'bg-brand', muted: 'bg-border-strong' }[line.tone];
          return <li key={event.id} className="grid grid-cols-[16px_minmax(0,1fr)] gap-3">
            <span aria-hidden="true" className="relative flex justify-center">
              <span className={cn('relative z-[1] mt-1.5 size-2.5 rounded-full', dot)} />
              {index < list.length - 1 && <span className="absolute top-4 bottom-0 w-px bg-line" />}
            </span>
            <div className="flex min-w-0 flex-col pb-5">
              <span className={cn('text-[14px] break-words', line.tone === 'muted' ? 'text-foreground' : undefined)}>
                {line.tone === 'muted' ? line.text : <StatusText tone={line.tone}>{line.text}</StatusText>}
              </span>
              <span className="text-[12.5px] tabular-nums text-muted-foreground">{dateTime(event.createdAt)}</span>
            </div>
          </li>;
        })}
      </ol>
    </section>

    {canVoid && <section aria-label="Cancelar" className="flex flex-col gap-3 border-t border-border pt-6">
      <Button variant="destructive" className="self-start" onClick={() => { setActionError(''); setVoiding(true); }}>Cancelar envelope</Button>
      <p className="text-[13px] text-muted-foreground">Quem ainda não assinou deixa de poder assinar. O motivo fica na trilha.</p>
    </section>}
    {actionError && !voiding && <p role="alert" className="flex items-start gap-2 text-[13.5px] text-destructive"><WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{actionError}</p>}

    <Dialog open={voiding} onOpenChange={value => { if (!busy) setVoiding(value); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancelar este envelope?</DialogTitle>
          <DialogDescription>Os signatários veem o envelope como cancelado. Não dá para desfazer.</DialogDescription>
        </DialogHeader>
        <form id={`${id}-void`} noValidate className="flex flex-col gap-1.5" onSubmit={event => { event.preventDefault(); if (reason.trim()) void act('void'); }}>
          <label htmlFor={`${id}-reason`} className="text-xs text-muted-foreground">Motivo</label>
          <Textarea id={`${id}-reason`} rows={3} maxLength={300} value={reason} onChange={event => setReason(event.target.value)} aria-invalid={actionError ? true : undefined} />
          <span className="text-[12px] text-muted-foreground tabular-nums">{reason.length} de 300</span>
          {actionError && <p role="alert" className="text-[12.5px] text-destructive">{actionError}</p>}
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={busy === 'void'} onClick={() => setVoiding(false)}>Manter envelope</Button>
          <Button type="submit" form={`${id}-void`} variant="destructive" disabled={busy === 'void' || !reason.trim()}>{busy === 'void' ? 'Cancelando…' : 'Cancelar envelope'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}

/**
 * Where the signed PDF and the internal certificate stand in the Cofre. Archived: links to both copies.
 * Queued: the automatic copy is running and the page reads again. Pending: no valid case of the client
 * holds the envelope, so the office picks one and both copies go there (`POST …/vault`).
 */
function VaultPanel({ envelopeId, archive, clientId, cases, stalled, onArchive }: {
  envelopeId: string; archive: VaultArchive; clientId: string; cases: PortalCase[]; stalled: boolean; onArchive: (archive: VaultArchive) => void;
}) {
  const id = useId();
  const [caseId, setCaseId] = useState(cases.length === 1 ? cases[0].id : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileHref = (documentId: string) => `/app/vault/files/${encodeURIComponent(documentId)}`;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!caseId || busy) return;
    setBusy(true); setError('');
    try {
      const { vaultArchive } = await envelopeCall(envelopeUrl(envelopeId, '/vault'), z.object({ vaultArchive: vaultArchiveDto.nullable() }), json('POST', { caseId }));
      if (vaultArchive) onArchive(vaultArchive);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar no Cofre.');
    } finally { setBusy(false); }
  }

  const mark = archive.status === 'archived' ? 'bg-success/12 text-success-ink' : archive.status === 'queued' ? 'bg-brand/12 text-brand-ink' : 'bg-warning/15 text-warning-ink';
  const below = 'col-span-2 md:col-span-1 md:col-start-2';
  return <section aria-labelledby={`${id}-vault`} className="grid grid-cols-[40px_minmax(0,1fr)] gap-x-3.5 gap-y-3 rounded-3xl border border-border px-4 py-4 md:px-5">
    <span aria-hidden="true" className={cn('grid size-10 place-items-center rounded-full', mark)}>
      {archive.status === 'queued' ? <CircleNotchIcon className="size-[18px] animate-spin motion-reduce:animate-none" />
        : archive.status === 'archived' ? <CheckCircleIcon className="size-[18px]" /> : <FolderLockIcon className="size-[18px]" />}
    </span>
    <div className="flex min-w-0 flex-col gap-1">
      <h3 id={`${id}-vault`} className="text-[14.5px] font-medium">No Cofre</h3>
      {archive.status === 'archived' && <StatusText tone="success" className="text-[13.5px]">Salvo no caso{archive.archivedAt ? ` em ${dateTime(archive.archivedAt)}` : ''}</StatusText>}
      {archive.status === 'queued' && <p role="status" className="text-[13.5px]"><StatusText tone="lume">Salvando no Cofre…</StatusText>
        <span className="text-muted-foreground"> O PDF assinado e o certificado vão para o caso.</span></p>}
      {archive.status === 'pending' && <p className="text-[13.5px]"><StatusText tone="warning">Ainda não está no Cofre</StatusText>
        <span className="text-muted-foreground"> O envelope não tem um caso do cliente. Escolha onde guardar as duas cópias.</span></p>}
      {stalled && <p className="text-[13px] text-muted-foreground">Está demorando. A Signum tenta de novo a cada minuto.</p>}
    </div>

    {archive.status === 'archived' && (archive.signedDocumentId || archive.certificateDocumentId) && <div role="group" aria-label="Abrir no Cofre" className={cn(below, 'flex flex-wrap items-center gap-2')}>
      <span aria-hidden="true" className="text-[13px] text-muted-foreground">Abrir no Cofre:</span>
      {archive.signedDocumentId && <Button asChild variant="outline" size="sm" className="max-md:h-11 [&_svg]:size-3.5"><Link href={fileHref(archive.signedDocumentId)}><FilePdfIcon aria-hidden="true" />PDF assinado</Link></Button>}
      {archive.certificateDocumentId && <Button asChild variant="outline" size="sm" className="max-md:h-11 [&_svg]:size-3.5"><Link href={fileHref(archive.certificateDocumentId)}><ShieldCheckIcon aria-hidden="true" />Certificado</Link></Button>}
    </div>}

    {archive.status === 'pending' && (cases.length
      ? <form noValidate onSubmit={event => void save(event)} className={cn(below, 'flex flex-col gap-1.5')}>
        <label htmlFor={`${id}-case`} className="text-xs text-muted-foreground">Caso do cliente</label>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0 sm:max-w-[320px] sm:flex-1">
            <CaseSelect id={`${id}-case`} cases={cases} value={caseId} disabled={busy} onChange={setCaseId} empty={cases.length > 1 ? 'Escolha o caso' : ''} />
          </div>
          <Button type="submit" disabled={busy || !caseId} className="self-start max-md:h-11 [&_svg]:size-4">
            {busy ? <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <FolderLockIcon aria-hidden="true" />}{busy ? 'Salvando…' : 'Salvar no Cofre'}
          </Button>
        </div>
        {error && <p role="alert" className="flex items-start gap-2 text-[13px] text-destructive"><WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{error}</p>}
      </form>
      : <p className={cn(below, 'text-[13.5px] text-muted-foreground')}>O cliente não tem caso ligado. <Link href={clientHref(clientId)} className="underline underline-offset-4">Ligue um caso na ficha do cliente</Link> e volte aqui.</p>)}
  </section>;
}
