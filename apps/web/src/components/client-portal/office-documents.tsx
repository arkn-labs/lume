'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { type PortalManage } from '@/lib/client-portal/contracts';
import { type OfficeSignature, type PortalWork } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CanvasRow } from '@/components/canvas/canvas-page';
import { EmptyRows } from '@/components/agenda-rows';
import { controlClass, Failure, Field } from '@/components/honorarios/fields';
import { EnvelopeRow } from '@/components/sign/envelope-list';
import type { EnvelopeSummary } from '@/components/sign/office-envelope';
import { newEnvelopeHref } from '@/lib/office-routes';
import { PlusIcon } from '@/components/ui/icons';
import { dateTime, portalCall, portalLink, portalMutation, useAction } from './client';
import { CaseSelect, knownCase, SaveToVault, type PortalCase } from './office-vault';
import { WhatsAppButton, whatsappText, type PortalContact } from './whatsapp';

/** A Cofre PDF opened from a case or the Cofre (`?documento=…&caso=…&assinar=nao`): the form starts on it. `key` changes per request. */
export type DocumentPreset = { key: number; documentId: string | null; name: string | null; caseId: string | null };

type Mode = 'vault' | 'artifact';
const shortHash = (hash: string) => `${hash.slice(0, 12)}…${hash.slice(-6)}`;
const browser = (agent: string | null) => agent ? agent.replace(/\s*\(.*?\)\s*/g, ' ').trim().slice(0, 80) : null;

function signatureStatus(signature: OfficeSignature) {
  if (signature.state === 'signed') return `Assinado por ${signature.signerName} em ${dateTime(signature.signedAt!)}`;
  if (signature.state === 'cancelled') return 'Pedido cancelado';
  return signature.firstViewedAt ? `Aguardando assinatura · o cliente abriu o documento em ${dateTime(signature.firstViewedAt)}` : 'Aguardando assinatura · o cliente ainda não abriu o documento';
}

/**
 * The client's documents: the signature envelopes (B4) and the old simple acceptances, which stay
 * read for history, then the documents published to the portal and the files exchanged. New
 * signature requests are envelopes, prepared on their own page ("Pedir assinatura").
 */
export function DocumentsPanel({ clientId, contact, data, work, cases, preset, envelopes, reload }: {
  clientId: string; contact: PortalContact; data: PortalManage; work: PortalWork; cases: PortalCase[]; preset: DocumentPreset | null;
  envelopes: { items: EnvelopeSummary[] | null; error: string }; reload: () => void;
}) {
  const accessId = data.access && data.access.state !== 'revoked' ? data.access.id : null;
  const [mode, setMode] = useState<Mode>('vault');
  const [itemId, setItemId] = useState(preset?.documentId ?? '');
  const [title, setTitle] = useState(preset?.documentId ? presetTitle(preset, work) : '');
  const [caseId, setCaseId] = useState(knownCase(cases, preset?.caseId));
  const [followed, setFollowed] = useState(preset?.key);
  if (preset && preset.key !== followed) {
    setFollowed(preset.key);
    if (preset.documentId) { setMode('vault'); setItemId(preset.documentId); setTitle(presetTitle(preset, work)); }
    if (preset.caseId) setCaseId(knownCase(cases, preset.caseId));
  }
  const titleField = useRef<HTMLInputElement>(null);
  // A document chosen elsewhere lands with the cursor on its title, the one field left to check.
  useEffect(() => { if (preset?.documentId) titleField.current?.focus(); }, [preset?.key, preset?.documentId]);
  const [file, setFile] = useState<File | null>(null);
  const attempt = useRef(crypto.randomUUID());
  const upload = useRef(crypto.randomUUID());
  const send = useAction();
  const files = useAction();
  // The Cofre list holds the 50 latest PDFs; a document picked in an older case still appears, by the name it came with.
  const vaultItems = preset?.documentId && !work.vaultDocuments.some(item => item.id === preset.documentId)
    ? [{ id: preset.documentId, name: preset.name ?? 'PDF escolhido no Cofre' }, ...work.vaultDocuments] : work.vaultDocuments;
  const items = mode === 'vault' ? vaultItems.map(item => ({ id: item.id, label: item.name, title: item.name.replace(/\.pdf$/i, '') }))
    : data.artifacts.map(item => ({ id: item.id, label: `${item.title} · versão ${item.version}`, title: item.title }));
  const chosen = items.find(item => item.id === itemId) ?? null;
  const empty = mode === 'vault' ? 'Nenhum PDF do Cofre disponível' : 'Nenhum documento disponível';

  function changeMode(next: Mode) { setMode(next); setItemId(''); attempt.current = crypto.randomUUID(); }
  function choose(next: string) {
    setItemId(next); attempt.current = crypto.randomUUID();
    const item = items.find(entry => entry.id === next);
    if (item) setTitle(item.title);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!chosen) return;
    await send.run(async () => {
      const artifact = mode === 'artifact' ? data.artifacts.find(row => row.id === chosen.id) : undefined;
      if (mode === 'artifact' && !artifact) throw new Error('Escolha um documento.');
      const linked = caseId ? { caseId } : {};
      if (mode === 'vault') await portalMutation('publish-vault', { clientId, documentId: chosen.id, idempotencyKey: attempt.current, ...linked });
      else await portalMutation('publish-artifact', { clientId, artifactId: chosen.id, version: artifact!.version, idempotencyKey: attempt.current, ...linked });
      setItemId(''); setTitle(''); attempt.current = crypto.randomUUID(); reload();
      return 'Documento publicado para o cliente.';
    });
  }
  async function publishFile() {
    if (!file) return;
    await files.run(async () => {
      const form = new FormData(); form.set('file', file); form.set('idempotencyKey', upload.current);
      if (caseId) form.set('caseId', caseId);
      await portalCall(`/api/client-portal/manage/${encodeURIComponent(clientId)}/files`, { method: 'POST', body: form });
      setFile(null); upload.current = crypto.randomUUID(); reload();
      return 'PDF publicado para o cliente. Para pedir a assinatura dele, use “Pedir assinatura”.';
    });
  }

  const envelopeItems = envelopes.items ?? [];
  const signatureCount = envelopeItems.length + work.signatures.length;
  return <div className="flex min-w-0 flex-col gap-10">
    <section aria-labelledby={`${clientId}-signatures`} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={`${clientId}-signatures`} className="text-[15px] font-medium">Assinaturas{signatureCount > 0 && <span className="ml-2 font-mono text-[12px] font-normal text-muted-foreground">{signatureCount}</span>}</h3>
        <Button asChild variant="outline" size="sm" className="[&_svg]:size-3.5"><Link href={newEnvelopeHref(clientId, caseId ? { caso: caseId } : {})}><PlusIcon aria-hidden="true" />Pedir assinatura</Link></Button>
      </div>
      {envelopes.error && <p role="alert" className="text-[13.5px] text-destructive">{envelopes.error}</p>}
      {envelopes.items === null && !envelopes.error ? <p role="status" className="text-[13px] text-muted-foreground">Carregando os envelopes…</p>
        : envelopeItems.length > 0 && <ul aria-label="Envelopes de assinatura" className="flex flex-col">{envelopeItems.map(envelope => <EnvelopeRow key={envelope.id} envelope={envelope} />)}</ul>}
      {work.signatures.length > 0 && <div className="flex flex-col gap-1.5 pt-2">
        <h4 className="text-[13px] text-muted-foreground">Aceites simples, de antes dos envelopes</h4>
        <div className="flex flex-col gap-0.5">{work.signatures.map(signature => <SignatureRow key={signature.id} clientId={clientId} accessId={accessId} contact={contact} signature={signature} reload={reload} />)}</div>
      </div>}
      {!signatureCount && envelopes.items !== null && <EmptyRows>Nenhum documento enviado para assinatura. “Pedir assinatura” prepara o PDF, quem assina e onde.</EmptyRows>}
    </section>

    <form className="flex max-w-2xl flex-col gap-4" onSubmit={event => void submit(event)}>
      <h3 className="text-[15px] font-medium">Publicar documento no portal</h3>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="De onde vem o documento">{id => <select id={id} className={controlClass} value={mode} disabled={send.pending} onChange={event => changeMode(event.target.value as Mode)}>
          <option value="vault">Cofre (PDF)</option><option value="artifact">Documento da Justisia</option></select>}</Field>
        <Field label="Documento">{id => <select id={id} className={controlClass} value={itemId} disabled={send.pending || !items.length} onChange={event => choose(event.target.value)}>
          <option value="">{items.length ? 'Escolha um documento' : empty}</option>{items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>}</Field>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Título que o cliente vê">{id => <Input ref={titleField} id={id} className="max-md:h-11" maxLength={200} value={title} disabled={send.pending} onChange={event => setTitle(event.target.value)} />}</Field>
        {cases.length > 0 && <Field label="Caso (opcional)">{id => <CaseSelect id={id} cases={cases} value={caseId} disabled={send.pending} onChange={setCaseId} />}</Field>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" disabled={send.pending || !chosen}>{send.pending ? 'Publicando…' : 'Publicar para o cliente'}</Button>
        <span className="text-[13px] text-muted-foreground">O cliente vê e baixa, sem assinar.</span>
      </div>
      <Failure message={send.error} />{send.notice && <p role="status" className="text-[13.5px]">{send.notice}</p>}
    </form>

    <section aria-label="Arquivos do portal" className="flex min-w-0 flex-col gap-2">
      <h3 className="text-[15px] font-medium">Arquivos trocados</h3>
      {data.files.length ? <div className="flex flex-col gap-0.5">{data.files.map(row => <div key={row.id} className="flex min-w-0 flex-col"><CanvasRow title={<a href={row.url} className="underline decoration-border-strong underline-offset-4 after:absolute after:inset-0">{row.name}</a>} stacked className="relative"
        detail={`${row.kind === 'published' ? 'Publicado pelo escritório' : row.kind === 'proof' ? 'Comprovante para conferência' : row.taskId ? 'Anexo de uma pendência' : 'Enviado pelo cliente'} · ${dateTime(row.createdAt)}`}
        status={row.kind === 'proof' ? <Link className="relative z-[1] underline" href={`/app/honorarios?clientId=${encodeURIComponent(clientId)}`}>Conferir nos honorários</Link> : undefined}
        control={<Button variant="ghost" size="sm" disabled={files.pending} aria-label={`Retirar ${row.name} do portal`}
          onClick={() => void files.run(async () => { await portalMutation('remove-file', { clientId, fileId: row.id }); reload(); return 'Arquivo retirado do portal.'; })}>Retirar</Button>} />
        {row.kind !== 'published' && <div className="pb-2 pl-1"><SaveToVault clientId={clientId} fileId={row.id} fileName={row.name} cases={cases} defaultCaseId={row.caseId} /></div>}
      </div>)}</div>
        : <EmptyRows>Nenhum arquivo publicado ou enviado.</EmptyRows>}
      <form className="mt-2 flex max-w-xl flex-col gap-3 border-t pt-4" onSubmit={event => { event.preventDefault(); void publishFile(); }}>
        <Field label="Publicar PDF do computador (até 20 MB)">{id => <Input id={id} className="max-md:h-11" type="file" accept=".pdf,application/pdf" disabled={files.pending} onChange={event => { setFile(event.target.files?.[0] ?? null); upload.current = crypto.randomUUID(); }} />}</Field>
        <Button type="submit" variant="outline" className="self-start" disabled={files.pending || !file}>Publicar PDF para o cliente</Button>
      </form>
      <p className="text-[12.5px] text-muted-foreground">Cobranças se publicam dentro da parcela, em Honorários. Comprovantes enviados pelo cliente aguardam a sua conferência e não dão baixa automática.</p>
      <Failure message={files.error} />{files.notice && <p role="status" className="text-[13.5px]">{files.notice}</p>}
    </section>
  </div>;
}

function presetTitle(preset: DocumentPreset, work: PortalWork) {
  const name = work.vaultDocuments.find(item => item.id === preset.documentId)?.name ?? preset.name ?? '';
  return name.replace(/\.pdf$/i, '');
}

function SignatureRow({ clientId, accessId, contact, signature, reload }: { clientId: string; accessId: string | null; contact: PortalContact; signature: OfficeSignature; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const action = useAction();
  // The request's own link: the portal opens on it, after the code when the client is signed out.
  const link = accessId && signature.state === 'pending' && typeof window !== 'undefined'
    ? `${window.location.origin}/client${portalLink(accessId, { kind: 'signature', id: signature.id })}` : null;
  return <div className="flex min-w-0 flex-col">
    <CanvasRow stacked title={signature.title} detail={signatureStatus(signature)} meta={dateTime(signature.requestedAt)} urgent={signature.state === 'pending'}
      status={`Aceite simples, ${signature.state === 'signed' ? 'assinado' : signature.state === 'cancelled' ? 'cancelado' : 'pendente'}`} />
    <div className="flex flex-wrap items-center gap-2 pb-2">
      <Button asChild variant="outline" size="sm"><a href={signature.documentUrl}>Baixar documento</a></Button>
      {signature.state === 'signed' && <Button variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? 'Ocultar registro' : 'Ver registro da assinatura'}</Button>}
      {link && <WhatsAppButton variant="outline" size="sm" contact={contact} text={whatsappText.signature(contact, signature.title, link)} />}
      {link && <Button variant="outline" size="sm" disabled={action.pending}
        onClick={() => void action.run(async () => { await navigator.clipboard.writeText(link); return 'Link copiado.'; })}>Copiar link</Button>}
      {signature.state === 'pending' && <Button variant="outline" size="sm" disabled={action.pending}
        onClick={() => void action.run(async () => { await portalMutation('cancel-signature', { clientId, requestId: signature.id }); reload(); })}>Cancelar pedido</Button>}
    </div>
    {action.notice && <p role="status" className="pb-2 text-[13px]">{action.notice}</p>}
    {open && signature.state === 'signed' && <dl className="mb-3 grid min-w-0 gap-x-6 gap-y-2 rounded-xl bg-muted px-4 py-3 text-[13px] sm:grid-cols-[auto_minmax(0,1fr)]">
      <dt className="text-muted-foreground">Assinou</dt><dd className="break-words">{signature.signerName} ({signature.signerEmail})</dd>
      <dt className="text-muted-foreground">Quando</dt><dd>{dateTime(signature.signedAt!)}</dd>
      <dt className="text-muted-foreground">IP</dt><dd className="font-mono">{signature.signerIp ?? 'não registrado'}</dd>
      <dt className="text-muted-foreground">Navegador</dt><dd className="break-words">{browser(signature.signerUserAgent) ?? 'não registrado'}</dd>
      <dt className="text-muted-foreground">Hash SHA-256</dt><dd className="break-all font-mono" title={signature.documentSha256}>{shortHash(signature.documentSha256)}</dd>
      <dt className="text-muted-foreground">Declaração</dt><dd className="break-words">{signature.acceptanceText}</dd>
    </dl>}
    <Failure message={action.error} />
  </div>;
}
