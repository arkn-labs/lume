'use client';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { portalViewDto, type PortalView } from '@/lib/client-portal/contracts';
import { clientWorkDto, portalThreadDto, type ClientWork } from '@/lib/client-portal/work-contracts';
import { textAction } from '@/components/canvas/canvas-controls';
import { viewTitle } from '@/components/canvas/canvas-page';
import { FileTypeTile } from '@/components/casos/file-thumbnail';
import { fileKind, type FileKind } from '@/components/inicio/drive-recents';
import { Button } from '@/components/ui/button';
import { money } from '@/components/honorarios/editor';
import { ArrowLeftIcon, CaretRightIcon, ChatCircleIcon, CheckCircleIcon, DownloadSimpleIcon, FilePdfIcon, FileTextIcon, PencilLineIcon, UploadSimpleIcon, WalletIcon, WarningCircleIcon, type AppIcon } from '@/components/ui/icons';
import { PaperFrame } from '@/components/sign/paper-frame';
import { breakable } from '@/components/sign/sign-outcome';
import { cn } from '@/lib/utils';
import { dueLabel, itemTitle, parsePortalLink, portalGet, portalLink, portalPost, toneClass, whenLabel, type PortalItem, type Tone } from './client';
import { PortalSignOut } from './auth-form';
import { SignatureView } from './portal-signatures';
import { EnvelopeView } from './portal-envelope';
import { TaskView, Uploader } from './portal-tasks';
import { ProposalView, proposalLine } from './portal-proposal';
import { Thread } from './thread';

/*
 * The client portal in the workspace's frame (`PaperFrame`): a quiet bar with the logo, the
 * client's account and "Sair", then one column on the paper. The office's name is the page's title.
 * "Para você" leads with the one thing to do now, in a card with its ink action (sign, send, pay,
 * read), then the rest of what waits as rows. What the office published, what was signed and what
 * the client sent follow as lists. An item opens in place under a trail back to the list.
 */

type Access = { id: string; officeName: string; clientName: string };
type Envelope = NonNullable<ClientWork['envelopes']>[number];
type Charge = PortalView['charges'][number];
type Proposal = ClientWork['proposals'][number];
type Row = { key: string; open: PortalItem | { href: string }; icon: AppIcon; title: string; label: string; detail: { text: string; tone: Tone }; end?: string; date: string | null; at: string;
  /** What the client does with it, as the lead card's button says it ("Assinar", "Enviar documento", "Pagar"). */
  verb?: string;
  /** A file's type, for its colored tile. */
  file?: FileKind;
  /** A sealed envelope's files, downloadable from the list without opening it. */
  downloads?: { signed: string; certificate: string } };

const itemKey = (item: PortalItem) => 'id' in item ? `${item.kind}:${item.id}` : item.kind;
const sectionTitle = 'font-heading text-[20px] leading-tight font-normal tracking-[-0.015em] outline-none';
const kindOf = (name: string, mimeType: string): FileKind => mimeType === 'application/pdf' ? 'pdf' : mimeType.startsWith('image/') ? 'image' : fileKind(name);

/** A row of a list the client acts on: the workspace's row (`CanvasRow`), no lines between rows, an `accent` hover. */
const rowClass = '-mx-2 flex min-h-14 w-[calc(100%+1rem)] min-w-0 items-center gap-3 rounded-[10px] px-2 py-2 text-left outline-offset-[-2px] outline-ring transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:outline-2 md:-mx-3 md:w-[calc(100%+1.5rem)] md:rounded-md md:px-3';

/** A charge's proof already sent: the client's part is done until the office checks it. */
const proofOf = (data: PortalView, charge: Charge) => data.files.find(file => file.kind === 'proof' && file.installmentId === charge.id);
const chargeOpen = (charge: Charge) => charge.status === 'pending' || charge.status === 'partial';

/** Envelopes use `assinatura:env-<uuid>`, the same link kind as the simple acceptance. */
const isEnvelopeId = (id: string) => id.startsWith('env-');
const envelopeOpen = (envelope: Envelope) => (envelope.status === 'sent' || envelope.status === 'in_progress')
  && (envelope.signerStatus === 'pending' || envelope.signerStatus === 'notified');
const envelopeSigned = (envelope: Envelope) => envelope.signerStatus === 'signed' || envelope.status === 'finalizing' || envelope.status === 'completed';
const localDate = (instant: string) => { const date = new Date(instant); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };

function envelopeSignedDetail(envelope: Envelope): Row['detail'] {
  if (envelope.status === 'completed') return { text: `Assinado e selado ${envelope.completedAt ? whenLabel(envelope.completedAt) : ''}`.trim(), tone: 'done' };
  if (envelope.status === 'finalizing') return { text: 'Assinado, selando', tone: 'pending' };
  return { text: 'Assinado, falta outra pessoa', tone: 'pending' };
}

/** What the client has to do, by due date (late first); undated requests after, oldest first. */
function todoRows(data: PortalView, work: ClientWork): Row[] {
  const rows: Row[] = [];
  if (work.unreadMessages > 0) rows.push({ key: 'messages', open: { kind: 'messages' }, icon: ChatCircleIcon, title: work.unreadMessages === 1 ? 'Mensagem nova do escritório' : `${work.unreadMessages} mensagens novas`,
    label: 'Ler e responder', verb: 'Ler e responder', detail: { text: 'Responder', tone: 'pending' }, date: null, at: '' });
  for (const item of work.signatures) if (item.state === 'pending') rows.push({ key: `signature:${item.id}`, open: { kind: 'signature', id: item.id }, icon: PencilLineIcon, title: `Assinar ${item.title}`,
    label: `Assinar ${item.title}`, verb: 'Ler e assinar', detail: { text: item.firstViewedAt ? 'Aberto, falta assinar' : 'Falta assinar', tone: 'pending' }, date: null, at: item.requestedAt });
  for (const envelope of work.envelopes ?? []) if (envelopeOpen(envelope)) {
    const day = envelope.expiresAt ? localDate(envelope.expiresAt) : null;
    const due = day ? dueLabel(day) : null;
    rows.push({ key: `signature:${envelope.id}`, open: { kind: 'signature', id: envelope.id }, icon: PencilLineIcon, title: `Assinar ${envelope.title}`,
      label: `Assinar ${envelope.title}`, verb: 'Ler e assinar',
      // A signature waits on this client: amber until its date makes it red, as the office reads an envelope.
      detail: due ? { text: due.text, tone: due.late ? 'late' : 'pending' } : { text: 'Falta assinar', tone: 'pending' }, date: day, at: envelope.sentAt });
  }
  for (const task of work.tasks) if (task.state === 'open') {
    const due = task.dueOn ? dueLabel(task.dueOn) : null;
    rows.push({ key: `task:${task.id}`, open: { kind: 'task', id: task.id }, icon: task.wantsFile ? UploadSimpleIcon : CheckCircleIcon, title: task.title, label: task.title,
      verb: task.wantsFile ? 'Enviar documento' : 'Abrir pedido',
      detail: task.reviewState === 'returned' ? { text: 'O escritório pediu de novo', tone: 'late' }
        : due ? { text: due.text, tone: task.overdue ? 'late' : due.tone } : { text: task.wantsFile ? 'Falta enviar' : 'Falta fazer', tone: 'quiet' }, date: task.dueOn, at: task.createdAt });
  }
  // A proposal waits on the client while it is with them and still valid: amber, red once its date passes.
  for (const proposal of work.proposals) if (proposal.state === 'sent') {
    rows.push({ key: `proposal:${proposal.id}`, open: { kind: 'proposal', id: proposal.id }, icon: FileTextIcon, title: proposal.title, label: `Ler a proposta ${proposal.title}`,
      verb: 'Ler a proposta', detail: proposalLine(proposal.state, proposal.validUntil), end: money(proposal.totalCents), date: proposal.validUntil, at: proposal.sentAt });
  }
  for (const charge of data.charges) if (chargeOpen(charge) && !proofOf(data, charge)) {
    const due = dueLabel(charge.dueOn, 'Vence');
    rows.push({ key: `charge:${charge.id}`, open: { kind: 'charge', id: charge.id }, icon: WalletIcon, title: `Parcela ${charge.number} · ${charge.title}`, label: `Pagar parcela ${charge.number} de ${charge.title}`,
      verb: 'Ver como pagar', detail: due, end: money(charge.pendingCents), date: charge.dueOn, at: charge.dueOn });
  }
  return rows.sort((a, b) => a.date && b.date ? a.date.localeCompare(b.date) : a.date ? -1 : b.date ? 1 : a.at.localeCompare(b.at));
}

/** What the office published: files to read and charges already settled or waiting for its check. */
function officeRows(data: PortalView, work: ClientWork): Row[] {
  const signing = new Set(work.signatures.map(item => item.fileId));
  const rows: Row[] = data.files.filter(file => file.kind === 'published' && !signing.has(file.id)).map(file => ({
    key: `file:${file.id}`, open: { href: file.url }, icon: FilePdfIcon, file: kindOf(file.name, file.mimeType), title: file.name, label: `Baixar ${file.name}`,
    detail: { text: whenLabel(file.createdAt), tone: 'quiet' }, date: null, at: file.createdAt }));
  // Envelopes that closed without this client's signature stay findable here.
  for (const envelope of work.envelopes ?? []) if (!envelopeOpen(envelope) && !envelopeSigned(envelope)) {
    const detail: Row['detail'] = envelope.status === 'declined' ? { text: 'Recusado', tone: 'late' } : envelope.status === 'expired' ? { text: 'Prazo encerrado', tone: 'late' }
      : envelope.status === 'voided' ? { text: 'Cancelado pelo escritório', tone: 'quiet' } : { text: 'Aguardando outra pessoa', tone: 'pending' };
    rows.push({ key: `signature:${envelope.id}`, open: { kind: 'signature', id: envelope.id }, icon: PencilLineIcon, title: envelope.title, label: envelope.title, detail, date: null, at: envelope.sentAt });
  }
  // The proposals the client already answered, accepted, refused, or that lapsed or were withdrawn.
  for (const proposal of work.proposals) if (proposal.state !== 'sent') {
    rows.push({ key: `proposal:${proposal.id}`, open: { kind: 'proposal', id: proposal.id }, icon: FileTextIcon, title: proposal.title, label: `Proposta ${proposal.title}`,
      detail: proposalLine(proposal.state, proposal.validUntil), end: money(proposal.totalCents), date: null, at: proposal.updatedAt });
  }
  for (const charge of data.charges) {
    const proof = proofOf(data, charge);
    if (chargeOpen(charge) && !proof) continue;
    rows.push({ key: `charge:${charge.id}`, open: { kind: 'charge', id: charge.id }, icon: WalletIcon, title: `Parcela ${charge.number} · ${charge.title}`, label: `Parcela ${charge.number} de ${charge.title}`,
      detail: charge.status === 'received' ? { text: 'Pago', tone: 'done' } : charge.status === 'cancelled' ? { text: 'Cancelada', tone: 'quiet' } : { text: 'Comprovante enviado', tone: 'done' },
      date: null, at: proof?.createdAt ?? `${charge.dueOn}T12:00:00Z` });
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at));
}

/** The lead of a row: a file's type on its colored tile, or the kind of item as a line glyph. */
function RowLead({ row }: { row: Row }) {
  if (row.file) return <FileTypeTile kind={row.file} />;
  const Icon = row.icon;
  return <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center"><Icon className="size-4 text-muted-foreground" /></span>;
}

function RowText({ row }: { row: Row }) {
  return <span className="grid min-w-0 flex-1 gap-0.5">
    <span className="min-w-0 text-[14.5px] leading-snug font-medium [overflow-wrap:anywhere]">{breakable(row.title)}</span>
    <span className={cn('text-[13px]', toneClass[row.detail.tone])}>{row.detail.text}</span>
  </span>;
}

/** A file row: the link downloads it, and its end says so. */
function RowLink({ row }: { row: Row & { open: { href: string } } }) {
  return <a href={row.open.href} data-row={row.key} aria-label={`${row.label}, ${row.detail.text}`} className={rowClass}>
    <RowLead row={row} />
    <RowText row={row} />
    <DownloadSimpleIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
  </a>;
}

/** A row that opens an item in place; its href is the item's own link. */
function ItemLink({ row, accessId }: { row: Row; accessId: string }) {
  const item = row.open as PortalItem;
  return <a href={portalLink(accessId, item)} data-row={row.key} data-item={JSON.stringify(item)} aria-label={`${row.label}, ${row.detail.text}${row.end ? `, ${row.end}` : ''}`} className={rowClass}>
    <RowLead row={row} />
    <RowText row={row} />
    {row.end && <span className="shrink-0 text-[14px] tabular-nums">{row.end}</span>}
    <CaretRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
  </a>;
}

/**
 * The one thing to do now, first in "Para você": the item's state in its color, its name, its value
 * when it has one, and its ink action. The rest of what waits follows as rows.
 */
function Lead({ row, accessId, onOpen }: { row: Row; accessId: string; onOpen: (item: PortalItem, event: React.MouseEvent) => void }) {
  const item = row.open as PortalItem;
  const id = useId();
  return <div className="grid min-w-0 gap-4 rounded-lg border border-border bg-card p-4 md:p-5">
    <div className="grid min-w-0 gap-1">
      <p className={cn('text-[13px]', toneClass[row.detail.tone])}>{row.detail.text}</p>
      <p id={id} className="min-w-0 text-[17px] leading-snug font-medium tracking-[-0.01em] [overflow-wrap:anywhere]">{breakable(row.title)}</p>
      {row.end && <p className="text-[17px] tabular-nums">{row.end}</p>}
    </div>
    {/* `data-row`: closing the item brings the focus back to this button. */}
    <Button asChild size="lg" className="w-full sm:w-fit">
      <a href={portalLink(accessId, item)} data-row={row.key} aria-describedby={id} onClick={event => onOpen(item, event)}>{row.verb ?? 'Abrir'}<CaretRightIcon aria-hidden="true" className="size-4" /></a>
    </Button>
  </div>;
}

export function ClientPortal({ accesses, link = '' }: { accesses: Access[]; link?: string }) {
  const initial = useMemo(() => parsePortalLink(link), [link]);
  const [accessId, setAccessId] = useState(() => accesses.find(item => item.id === initial.access)?.id ?? accesses[0]?.id ?? '');
  const [item, setItem] = useState<PortalItem | null>(initial.item);
  const [data, setData] = useState<PortalView | null>(null);
  const [work, setWork] = useState<ClientWork | null>(null);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});
  const reload = useCallback(() => { setLoadError(''); setRevision(value => value + 1); }, []);
  const heading = useRef<HTMLHeadingElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const returnTo = useRef<string | null>(null);
  const pushed = useRef(false);

  useEffect(() => {
    if (!accessId) return;
    const controller = new AbortController();
    const base = `/api/client-portal/${encodeURIComponent(accessId)}`;
    void Promise.all([portalGet(base, portalViewDto, controller.signal), portalGet(`${base}/work`, clientWorkDto, controller.signal)])
      .then(([view, extra]) => { setData(view); setWork(extra); })
      .catch(cause => { if (!controller.signal.aborted) { setData(null); setWork(null); setLoadError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Não foi possível carregar o portal.'); } });
    return () => controller.abort();
  }, [accessId, revision]);

  // Coming back to the tab shows what changed meanwhile (a signature sealed, a new request), at most every 10 s.
  useEffect(() => {
    let last = Date.now();
    const onReturn = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 10_000) return;
      last = Date.now(); setRevision(value => value + 1);
    };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => { window.removeEventListener('focus', onReturn); document.removeEventListener('visibilitychange', onReturn); };
  }, []);

  // The browser's back button closes an item: the URL is the item (`?item=`), so a link opens it too.
  useEffect(() => {
    const restore = () => { const parsed = parsePortalLink(window.location.search); pushed.current = false; setItem(parsed.item); };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  const open = useCallback((next: PortalItem) => {
    returnTo.current = itemKey(next);
    window.history.pushState(null, '', portalLink(accessId, next));
    pushed.current = true; setItem(next); window.scrollTo({ top: 0 });
  }, [accessId]);
  const close = useCallback(() => {
    if (pushed.current) { window.history.back(); return; }
    window.history.replaceState(null, '', portalLink(accessId, null));
    setItem(null);
  }, [accessId]);
  /** A plain click opens the item on the page; a modified click keeps the browser's own (a new tab). */
  const openFromLink = useCallback((next: PortalItem, event: React.MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault(); open(next);
  }, [open]);

  const base = `/api/client-portal/${encodeURIComponent(accessId)}`;
  const loadThread = useCallback((signal: AbortSignal) => portalGet(`${base}/messages`, portalThreadDto, signal), [base]);
  const send = useCallback((body: string, idempotencyKey: string) => portalPost(`${base}/messages`, { body, idempotencyKey }), [base]);
  const markRead = useCallback(() => portalPost(`${base}/messages`, {}, 'PUT'), [base]);
  const clearUnread = useCallback(() => setWork(current => current && current.unreadMessages ? { ...current, unreadMessages: 0 } : current), []);

  const ready = data && work && data.accessId === accessId;
  // An item the link names but this access does not hold opens the list instead, and the URL says so.
  const found = !ready || !item ? null
    : item.kind === 'signature' ? (isEnvelopeId(item.id) ? work.envelopes?.find(row => row.id === item.id) : work.signatures.find(row => row.id === item.id)) ?? null
    : item.kind === 'task' ? work.tasks.find(row => row.id === item.id && row.state !== 'cancelled') ?? null
    : item.kind === 'charge' ? data.charges.find(row => row.id === item.id) ?? null
    : item.kind === 'proposal' ? work.proposals.find(row => row.id === item.id) ?? null
    : true;
  const view = ready && item && found ? item : null;
  useEffect(() => {
    if (ready && item && !found) window.history.replaceState(null, '', portalLink(accessId, null));
  }, [ready, item, found, accessId]);

  // Focus follows the view: the item's title when it opens, the row it came from when it closes.
  const viewKey = view ? itemKey(view) : null;
  useEffect(() => {
    if (!ready) return;
    if (viewKey) { heading.current?.focus(); return; }
    const from = returnTo.current; returnTo.current = null;
    if (from) (document.querySelector<HTMLElement>(`[data-row="${CSS.escape(from)}"]`) ?? listHeading.current)?.focus();
  }, [viewKey, ready]);

  const access = accesses.find(row => row.id === accessId);
  const officeName = data?.officeName ?? access?.officeName ?? '';
  const clientName = data?.clientName ?? access?.clientName ?? '';
  const todo = ready ? todoRows(data, work) : [];
  const office = ready ? officeRows(data, work) : [];
  const signed: Row[] = ready ? [
    ...(work.envelopes ?? []).filter(envelopeSigned).map((row): Row => ({ key: `signature:${row.id}`, open: { kind: 'signature', id: row.id }, icon: FilePdfIcon, file: 'pdf', title: row.title,
      label: row.title, detail: envelopeSignedDetail(row), date: null, at: row.completedAt ?? row.sentAt,
      downloads: row.status === 'completed' ? {
        signed: `${base}/envelopes/${encodeURIComponent(row.id)}/downloads/signed`,
        certificate: `${base}/envelopes/${encodeURIComponent(row.id)}/downloads/recipient-certificate`,
      } : undefined })),
    ...work.signatures.filter(row => row.state === 'signed').map((row): Row => ({ key: `signature:${row.id}`, open: { kind: 'signature', id: row.id }, icon: FilePdfIcon, file: 'pdf', title: row.title,
      label: row.title, detail: { text: `Assinado ${row.signedAt ? whenLabel(row.signedAt) : ''}`.trim(), tone: 'done' }, date: null, at: row.signedAt ?? '' })),
  ].sort((a, b) => b.at.localeCompare(a.at)) : [];
  const mine: Row[] = ready ? data.files.filter(file => file.kind !== 'published').map(file => ({ key: `file:${file.id}`, open: { href: file.url }, icon: FilePdfIcon, file: kindOf(file.name, file.mimeType),
    title: file.name, label: `Baixar ${file.name}`, detail: { text: `${file.kind === 'proof' ? 'Comprovante' : 'Enviado'} ${whenLabel(file.createdAt)}`, tone: 'quiet' }, date: null, at: file.createdAt })) : [];

  // Rows that open an item are links to its URL, so a long press or a new tab works too; a plain click stays on the page.
  const rowList = (id: string, rows: Row[], limit: number) => {
    const shown = showAll[id] ? rows : rows.slice(0, limit);
    return <div className="grid min-w-0 gap-2">
      <ul className="grid min-w-0" onClick={event => {
        const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[data-item]');
        if (anchor) openFromLink(JSON.parse(anchor.dataset.item!) as PortalItem, event);
      }}>
        {shown.map(row => <li key={row.key} className="min-w-0">
          {'href' in row.open ? <RowLink row={row as Row & { open: { href: string } }} /> : <ItemLink row={row} accessId={accessId} />}
          {/* Under the row's name (its 32px lead and 12px gap), the sealed files to download. */}
          {row.downloads && <div className="flex flex-wrap gap-2 pt-1 pb-3 pl-11">
            <Button asChild variant="outline" size="sm"><a href={row.downloads.signed} download aria-label={`Baixar o PDF assinado de ${row.title}`}><DownloadSimpleIcon aria-hidden="true" className="size-4" />PDF assinado</a></Button>
            <Button asChild variant="outline" size="sm"><a href={row.downloads.certificate} download aria-label={`Baixar o certificado de ${row.title}`}><DownloadSimpleIcon aria-hidden="true" className="size-4" />Certificado</a></Button>
          </div>}
        </li>)}
      </ul>
      {rows.length > limit && !showAll[id] && <button type="button" className={cn(textAction, 'w-fit')} onClick={() => setShowAll(state => ({ ...state, [id]: true }))}>Mostrar todos ({rows.length})</button>}
    </div>;
  };

  const section = (id: string, title: string, rows: Row[], limit: number) => rows.length > 0 && <section aria-labelledby={id} className="grid min-w-0 gap-3">
    <h2 id={id} className={sectionTitle}>{title}</h2>
    {rowList(id, rows, limit)}
  </section>;

  const crumb = !view ? '' : view.kind === 'messages' ? 'Mensagens' : view.kind === 'upload' ? 'Enviar ao escritório'
    : view.kind === 'charge' ? `Parcela ${(found as Charge).number}` : (found as { title: string }).title;
  // The list uses the width of a screen: what waits on the left, the ways to reach the office beside it.
  const wide = !view || view.kind === 'signature';
  const [lead, ...waiting] = todo;

  return <PaperFrame width={wide ? 'wide' : 'narrow'} home="/client" title={view || !accesses.length ? (officeName || 'Portal do cliente') : undefined}
    actions={<>
      <Button asChild variant="ghost"><Link href="/client/conta">Sua conta</Link></Button>
      <PortalSignOut />
    </>}>
    {!accesses.length ? <div className="grid gap-2">
      <h2 className={sectionTitle}>Nenhum acesso ativo</h2>
      <p className="max-w-[52ch] text-[15px] leading-relaxed text-muted-foreground">Seu acesso foi desativado ou o convite não foi aceito. Peça um novo link ao escritório.</p>
    </div>
    : view && ready ? <div className="grid min-w-0 gap-6">
      {/* The way back to the list, as the workspace's trail over a page opened from a module. */}
      <nav aria-label="Trilha" className="-mt-2 flex min-w-0 items-center gap-1.5 text-[13px]">
        <button type="button" onClick={close} className="-ml-2 flex h-11 shrink-0 items-center gap-1.5 rounded-[7px] px-2 text-muted-foreground transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground md:h-8">
          <ArrowLeftIcon aria-hidden="true" className="size-3.5" />Para você
        </button>
        <span aria-hidden="true" className="text-subtle-foreground">/</span>
        <span aria-current="page" className="min-w-0 truncate font-medium">{crumb}</span>
      </nav>
      {view.kind === 'signature' && (isEnvelopeId(view.id)
        ? <EnvelopeView key={view.id} base={base} item={found as Envelope} reload={reload} headingRef={heading} />
        : <SignatureView key={view.id} base={base} item={found as ClientWork['signatures'][number]} reload={reload} headingRef={heading} />)}
      {view.kind === 'task' && <TaskView key={view.id} base={base} task={found as ClientWork['tasks'][number]} reload={reload} headingRef={heading} />}
      {view.kind === 'charge' && <ChargeView key={view.id} base={base} data={data} charge={found as Charge} reload={reload} headingRef={heading} />}
      {view.kind === 'proposal' && <ProposalView key={view.id} base={base} summary={found as Proposal} officeName={data.officeName} reload={reload} headingRef={heading} />}
      {view.kind === 'messages' && <section aria-labelledby="portal-messages" className="grid gap-5">
        <h2 id="portal-messages" ref={heading} tabIndex={-1} className={itemTitle}>Mensagens</h2>
        <Thread mine="client" otherName={data.officeName} load={loadThread} url={`${base}/messages`} send={send} markRead={markRead} onUnread={clearUnread} />
      </section>}
      {view.kind === 'upload' && <section aria-labelledby="portal-upload" className="grid gap-5">
        <h2 id="portal-upload" ref={heading} tabIndex={-1} className={itemTitle}>Enviar ao escritório</h2>
        <Uploader base={base} onSent={count => { reload(); return count > 1 ? `${count} arquivos enviados ao escritório.` : 'Arquivo enviado ao escritório.'; }} />
      </section>}
    </div>
    : <div className="grid min-w-0 gap-10 md:gap-14">
      <header className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1 md:gap-1.5">
          {clientName && <p className="truncate text-[13px] text-muted-foreground">{clientName}</p>}
          <h1 className={cn(viewTitle, '[overflow-wrap:anywhere]')}>{officeName || 'Portal do cliente'}</h1>
        </div>
        {accesses.length > 1 && <label className="grid min-w-0 gap-1.5">
          <span className="text-xs text-muted-foreground">Trocar de escritório</span>
          <select className="h-9 w-full max-w-72 min-w-0 truncate border bg-card text-[13.5px] text-foreground max-md:h-11 max-md:text-[16px]" value={accessId} onChange={event => {
            const next = event.target.value;
            setData(null); setWork(null); setLoadError(''); setItem(null); setShowAll({}); pushed.current = false;
            window.history.replaceState(null, '', portalLink(next, null)); setAccessId(next);
          }}>{accesses.map(row => <option key={row.id} value={row.id}>{row.officeName} · {row.clientName}</option>)}</select>
        </label>}
      </header>

      {loadError ? <div role="alert" className="grid justify-items-start gap-3">
        <p className="flex items-start gap-2 text-[16px]"><WarningCircleIcon aria-hidden="true" className="mt-1 size-4 shrink-0 text-destructive" />Não foi possível carregar o portal.</p>
        <p className="text-[14px] text-muted-foreground">{loadError}</p>
        <Button variant="outline" onClick={reload}>Tentar novamente</Button>
      </div>
      : !ready ? <Loading />
      : <div className="grid min-w-0 gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="grid min-w-0 content-start gap-10 md:gap-12">
        <section aria-labelledby="para-voce" className="grid min-w-0 gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 id="para-voce" ref={listHeading} tabIndex={-1} className={sectionTitle}>Para você</h2>
            {todo.length > 0 && <p className="text-[13px] text-muted-foreground tabular-nums">{todo.length === 1 ? '1 pendência' : `${todo.length} pendências`}</p>}
          </div>
          {lead ? <Lead row={lead} accessId={accessId} onOpen={openFromLink} />
            : <p className="flex items-center gap-2.5 py-2 text-[15px]"><CheckCircleIcon aria-hidden="true" className="size-5 shrink-0 text-success" weight="fill" />Nada pendente com o escritório agora.</p>}
          {waiting.length > 0 && rowList('todo', waiting, 50)}
        </section>
        {section('assinados', 'Assinados', signed, 5)}
        {section('do-escritorio', 'Do escritório', office, 5)}
        {section('enviados', 'Enviados por você', mine, 3)}
        {!todo.length && !office.length && !signed.length && !mine.length && <p className="-mt-4 max-w-[52ch] text-[15px] text-muted-foreground md:-mt-6">Quando o escritório enviar algo, aparece aqui.</p>}
        </div>
        <aside aria-labelledby="portal-office" className="flex min-w-0 flex-col gap-3 lg:border-l lg:border-border lg:pl-8">
          <h2 id="portal-office" className={sectionTitle}>Fale com o escritório</h2>
          <Button variant="outline" className="justify-start" onClick={() => open({ kind: 'messages' })}>
            <ChatCircleIcon aria-hidden="true" className="size-4" />Mensagens
            {work && work.unreadMessages > 0 && <span className="ml-auto text-[12.5px] font-medium text-brand-ink tabular-nums">{work.unreadMessages === 1 ? '1 nova' : `${work.unreadMessages} novas`}</span>}
          </Button>
          <Button variant="outline" className="justify-start" onClick={() => open({ kind: 'upload' })}><UploadSimpleIcon aria-hidden="true" className="size-4" />Enviar arquivo</Button>
        </aside>
      </div>}
    </div>}
  </PaperFrame>;
}

function Loading() {
  return <div role="status" aria-label="Carregando o portal" className="grid gap-10">
    <div className="grid gap-4" aria-hidden="true">
      <div className="h-6 w-32 rounded-md bg-muted" />
      <div className="grid gap-4 rounded-lg border border-border bg-card p-4 md:p-5">
        <div className="flex items-start gap-3"><div className="size-9 shrink-0 rounded-[9px] bg-muted" /><div className="grid flex-1 gap-2"><div className="h-3 w-24 rounded-md bg-muted" /><div className="h-5 w-3/4 rounded-md bg-muted" /></div></div>
        <div className="h-11 w-full rounded-[7px] bg-muted sm:w-40" />
      </div>
    </div>
    <div className="grid gap-3" aria-hidden="true">
      <div className="h-6 w-28 rounded-md bg-muted" />
      {[0, 1].map(index => <div key={index} className="flex items-center gap-3 py-2">
        <div className="size-8 shrink-0 rounded-[7px] bg-muted" />
        <div className="grid flex-1 gap-2"><div className="h-4 w-3/4 rounded-md bg-muted" /><div className="h-3 w-24 rounded-md bg-muted" /></div>
      </div>)}
    </div>
  </div>;
}

/** A published charge: the amount, the due date, the boleto and the proof of payment in one step. */
function ChargeView({ base, data, charge, reload, headingRef }: { base: string; data: PortalView; charge: Charge; reload: () => void; headingRef: React.Ref<HTMLHeadingElement> }) {
  const proof = proofOf(data, charge);
  const due = dueLabel(charge.dueOn, 'Vence');
  const state = charge.status === 'received' ? { text: 'Pago', tone: 'done' as const } : charge.status === 'cancelled' ? { text: 'Cobrança cancelada', tone: 'quiet' as const }
    : proof ? { text: `Comprovante enviado ${whenLabel(proof.createdAt)}`, tone: 'done' as const } : due;
  return <article className="grid min-w-0 gap-6" aria-labelledby={`charge-${charge.id}`}>
    <header className="grid gap-2">
      <h2 id={`charge-${charge.id}`} ref={headingRef} tabIndex={-1} className={itemTitle}>Parcela {charge.number} · {charge.title}</h2>
      <p className={cn('text-[13.5px]', toneClass[state.tone])}>{state.text}</p>
    </header>
    {chargeOpen(charge) && <p className="text-[36px] leading-none tracking-[-0.02em] tabular-nums">{money(charge.pendingCents)}</p>}
    {charge.message && <p className="max-w-[60ch] break-words whitespace-pre-wrap text-[15px] leading-relaxed text-muted-foreground">{charge.message}</p>}
    {(charge.boletoUrl || charge.pdfUrl) && <div className="flex flex-wrap gap-3">
      {charge.boletoUrl && <Button asChild size="lg"><a href={charge.boletoUrl}><DownloadSimpleIcon aria-hidden="true" className="size-4" />Baixar boleto</a></Button>}
      {/* The PDF leads only when there is no boleto to pay with. */}
      {charge.pdfUrl && <Button asChild size="lg" variant={charge.boletoUrl ? 'outline' : 'default'}><a href={charge.pdfUrl}><FilePdfIcon aria-hidden="true" className="size-4" />Cobrança em PDF</a></Button>}
    </div>}
    {chargeOpen(charge) && charge.pdfUrl && <section aria-labelledby={`proof-${charge.id}`} className="grid gap-3 border-t border-border pt-6">
      <h3 id={`proof-${charge.id}`} className="text-[17px] font-normal tracking-[-0.01em]">{proof ? 'Enviar outro comprovante' : 'Já pagou? Envie o comprovante'}</h3>
      <Uploader base={base} installmentId={charge.id} multiple={false} lead={false} label="Escolher comprovante" onSent={() => { reload(); return 'Comprovante enviado. O escritório vai conferir.'; }} />
    </section>}
  </article>;
}
