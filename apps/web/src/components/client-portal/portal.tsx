'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { portalViewDto, type PortalView } from '@/lib/client-portal/contracts';
import { clientWorkDto, portalThreadDto, type ClientWork } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { money } from '@/components/honorarios/editor';
import { ArrowLeftIcon, CaretDownIcon, CaretRightIcon, ChatCircleIcon, CheckCircleIcon, DownloadSimpleIcon, FileIcon, FilePdfIcon, PencilLineIcon, UploadSimpleIcon, WalletIcon, type AppIcon } from '@/components/ui/icons';
import { sans } from '@/components/landing/fonts';
import { LumeLogo } from '@/components/lume-logo';
import { cn } from '@/lib/utils';
import { dueLabel, parsePortalLink, portalGet, portalLink, portalPost, toneClass, whenLabel, type PortalItem, type Tone } from './client';
import { PortalSignOut } from './auth-form';
import { SignatureView } from './portal-signatures';
import { EnvelopeView } from './portal-envelope';
import { TaskView, Uploader } from './portal-tasks';
import { Thread } from './thread';

type Access = { id: string; officeName: string; clientName: string };
type Envelope = NonNullable<ClientWork['envelopes']>[number];
type Charge = PortalView['charges'][number];
type Row = { key: string; open: PortalItem | { href: string }; icon: AppIcon; title: string; label: string; detail: { text: string; tone: Tone }; end?: string; date: string | null; at: string;
  /** A sealed envelope's files, downloadable from the list without opening it. */
  downloads?: { signed: string; certificate: string } };

const itemKey = (item: PortalItem) => 'id' in item ? `${item.kind}:${item.id}` : item.kind;
const initials = (name: string) => name.split(/\s+/).filter(word => word.length > 2 || /^[A-Z]/.test(word)).slice(0, 2).map(word => word[0]?.toUpperCase()).join('') || name.slice(0, 1).toUpperCase();
const sectionTitle = 'text-[20px] font-normal tracking-[-0.015em] outline-none';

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
    label: 'Ler e responder', detail: { text: 'Responder', tone: 'pending' }, date: null, at: '' });
  for (const item of work.signatures) if (item.state === 'pending') rows.push({ key: `signature:${item.id}`, open: { kind: 'signature', id: item.id }, icon: PencilLineIcon, title: `Assinar ${item.title}`,
    label: `Assinar ${item.title}`, detail: { text: item.firstViewedAt ? 'Aberto, falta assinar' : 'Falta assinar', tone: 'pending' }, date: null, at: item.requestedAt });
  for (const envelope of work.envelopes ?? []) if (envelopeOpen(envelope)) {
    const day = envelope.expiresAt ? localDate(envelope.expiresAt) : null;
    const due = day ? dueLabel(day) : null;
    rows.push({ key: `signature:${envelope.id}`, open: { kind: 'signature', id: envelope.id }, icon: PencilLineIcon, title: `Assinar ${envelope.title}`,
      label: `Assinar ${envelope.title}`, detail: due ? { text: due.text, tone: due.tone } : { text: 'Falta assinar', tone: 'pending' }, date: day, at: envelope.sentAt });
  }
  for (const task of work.tasks) if (task.state === 'open') {
    const due = task.dueOn ? dueLabel(task.dueOn) : null;
    rows.push({ key: `task:${task.id}`, open: { kind: 'task', id: task.id }, icon: task.wantsFile ? UploadSimpleIcon : CheckCircleIcon, title: task.title, label: task.title,
      detail: task.reviewState === 'returned' ? { text: 'O escritório pediu de novo', tone: 'late' }
        : due ? { text: due.text, tone: task.overdue ? 'late' : due.tone } : { text: task.wantsFile ? 'Falta enviar' : 'Falta fazer', tone: 'pending' }, date: task.dueOn, at: task.createdAt });
  }
  for (const charge of data.charges) if (chargeOpen(charge) && !proofOf(data, charge)) {
    const due = dueLabel(charge.dueOn, 'Vence');
    rows.push({ key: `charge:${charge.id}`, open: { kind: 'charge', id: charge.id }, icon: WalletIcon, title: `Parcela ${charge.number} · ${charge.title}`, label: `Pagar parcela ${charge.number} de ${charge.title}`,
      detail: due, end: money(charge.pendingCents), date: charge.dueOn, at: charge.dueOn });
  }
  return rows.sort((a, b) => a.date && b.date ? a.date.localeCompare(b.date) : a.date ? -1 : b.date ? 1 : a.at.localeCompare(b.at));
}

/** What the office published: files to read and charges already settled or waiting for its check. */
function officeRows(data: PortalView, work: ClientWork): Row[] {
  const signing = new Set(work.signatures.map(item => item.fileId));
  const rows: Row[] = data.files.filter(file => file.kind === 'published' && !signing.has(file.id)).map(file => ({
    key: `file:${file.id}`, open: { href: file.url }, icon: file.mimeType === 'application/pdf' ? FilePdfIcon : FileIcon, title: file.name, label: `Baixar ${file.name}`,
    detail: { text: whenLabel(file.createdAt), tone: 'quiet' }, date: null, at: file.createdAt }));
  // Envelopes that closed without this client's signature stay findable here.
  for (const envelope of work.envelopes ?? []) if (!envelopeOpen(envelope) && !envelopeSigned(envelope)) {
    const detail: Row['detail'] = envelope.status === 'declined' ? { text: 'Recusado', tone: 'late' } : envelope.status === 'expired' ? { text: 'Prazo encerrado', tone: 'late' }
      : envelope.status === 'voided' ? { text: 'Cancelado pelo escritório', tone: 'quiet' } : { text: 'Aguardando outra pessoa', tone: 'pending' };
    rows.push({ key: `signature:${envelope.id}`, open: { kind: 'signature', id: envelope.id }, icon: PencilLineIcon, title: envelope.title, label: envelope.title, detail, date: null, at: envelope.sentAt });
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

/** A file row: the link downloads it. */
function RowLink({ row }: { row: Row & { open: { href: string } } }) {
  const Icon = row.icon;
  return <a href={row.open.href} data-row={row.key} aria-label={`${row.label}, ${row.detail.text}`}
    className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] min-w-0 items-start gap-3 rounded-xl px-2 py-3 text-left outline-none transition-colors duration-150 ease-(--ease) hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
    <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
    <span className="grid min-w-0 flex-1 gap-0.5">
      <span className="break-all text-[15.5px] leading-snug">{row.title}</span>
      <span className={cn('text-[13px]', toneClass[row.detail.tone])}>{row.detail.text}</span>
    </span>
    <DownloadSimpleIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
  </a>;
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
    ...(work.envelopes ?? []).filter(envelopeSigned).map((row): Row => ({ key: `signature:${row.id}`, open: { kind: 'signature', id: row.id }, icon: FilePdfIcon, title: row.title,
      label: row.title, detail: envelopeSignedDetail(row), date: null, at: row.completedAt ?? row.sentAt,
      downloads: row.status === 'completed' ? {
        signed: `${base}/envelopes/${encodeURIComponent(row.id)}/downloads/signed`,
        certificate: `${base}/envelopes/${encodeURIComponent(row.id)}/downloads/recipient-certificate`,
      } : undefined })),
    ...work.signatures.filter(row => row.state === 'signed').map((row): Row => ({ key: `signature:${row.id}`, open: { kind: 'signature', id: row.id }, icon: FilePdfIcon, title: row.title,
      label: row.title, detail: { text: `Assinado ${row.signedAt ? whenLabel(row.signedAt) : ''}`.trim(), tone: 'done' }, date: null, at: row.signedAt ?? '' })),
  ].sort((a, b) => b.at.localeCompare(a.at)) : [];
  const mine: Row[] = ready ? data.files.filter(file => file.kind !== 'published').map(file => ({ key: `file:${file.id}`, open: { href: file.url }, icon: file.mimeType === 'application/pdf' ? FilePdfIcon : FileIcon,
    title: file.name, label: `Baixar ${file.name}`, detail: { text: `${file.kind === 'proof' ? 'Comprovante' : 'Enviado'} ${whenLabel(file.createdAt)}`, tone: 'quiet' }, date: null, at: file.createdAt })) : [];

  // Rows that open an item are links to its URL, so a long press or a new tab works too; a plain click stays on the page.
  const rowList = (id: string, rows: Row[], limit: number) => {
    const shown = showAll[id] ? rows : rows.slice(0, limit);
    return <>
      <ul className="grid" onClick={event => {
        const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[data-item]');
        if (!anchor || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault(); open(JSON.parse(anchor.dataset.item!) as PortalItem);
      }}>
        {shown.map(row => <li key={row.key} className="border-b last:border-b-0">
          {'href' in row.open ? <RowLink row={row as Row & { open: { href: string } }} /> : <ItemLink row={row} accessId={accessId} />}
          {row.downloads && <div className="flex flex-wrap gap-2 pb-3 pl-8">
            <Button asChild variant="outline" size="sm" className="rounded-full max-md:h-11"><a href={row.downloads.signed} download aria-label={`Baixar o PDF assinado de ${row.title}`}><DownloadSimpleIcon className="size-4" />PDF assinado</a></Button>
            <Button asChild variant="outline" size="sm" className="rounded-full max-md:h-11"><a href={row.downloads.certificate} download aria-label={`Baixar o certificado de ${row.title}`}><DownloadSimpleIcon className="size-4" />Certificado</a></Button>
          </div>}
        </li>)}
      </ul>
      {rows.length > limit && !showAll[id] && <Button variant="outline" className="mt-1 min-h-11 rounded-full" onClick={() => setShowAll(state => ({ ...state, [id]: true }))}>Mostrar todos ({rows.length})</Button>}
    </>;
  };

  const wide = view?.kind === 'signature';
  return <div className={cn(sans.className, 'min-h-dvh bg-canvas text-foreground')}>
    <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:border focus:bg-background focus:px-4 focus:py-2">Ir para o conteúdo</a>
    <header className="relative isolate overflow-hidden bg-day-sky text-white">
      <div aria-hidden="true" className="sky-lines pointer-events-none absolute top-0 left-0 -z-10 h-full w-[min(100%,720px)]" />
      <div className={cn('mx-auto w-full px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-14 md:px-10 md:pb-16', wide ? 'max-w-6xl' : 'max-w-3xl')}>
        <div className="flex items-center justify-between gap-3">
          <Link href="/client" className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-[15px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-white">
            <LumeLogo className="h-5" />Justisia
          </Link>
          <div className="flex items-center gap-1">
            <Link href="/client/conta" className="inline-flex min-h-11 items-center rounded-full px-3 text-sm outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white">Sua conta</Link>
            <PortalSignOut className="text-white hover:bg-white/10 hover:text-white" />
          </div>
        </div>
        {officeName && <div className="mt-6 flex min-w-0 items-center gap-4 md:mt-8">
          <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-white text-[17px] font-medium tracking-[-0.01em] text-day-sky">{initials(officeName)}</span>
          <div className="grid min-w-0 gap-0.5">
            {accesses.length > 1 ? <label className="relative inline-flex min-h-11 w-fit max-w-full min-w-0 items-center gap-2 rounded-lg focus-within:ring-2 focus-within:ring-white">
              <span className="sr-only">Trocar de escritório</span>
              <span className="truncate text-[24px] leading-tight tracking-[-0.02em] md:text-[28px]" aria-hidden="true">{officeName}</span>
              <CaretDownIcon className="size-5 shrink-0" />
              <select className="absolute inset-0 cursor-pointer opacity-0" value={accessId} onChange={event => {
                const next = event.target.value;
                setData(null); setWork(null); setLoadError(''); setItem(null); setShowAll({}); pushed.current = false;
                window.history.replaceState(null, '', portalLink(next, null)); setAccessId(next);
              }}>{accesses.map(row => <option key={row.id} value={row.id}>{row.officeName} · {row.clientName}</option>)}</select>
            </label> : <p className="truncate text-[24px] leading-tight tracking-[-0.02em] md:text-[28px]">{officeName}</p>}
            <p className="truncate text-[15px] text-white/80">{clientName}</p>
          </div>
        </div>}
      </div>
    </header>

    <main id="conteudo" tabIndex={-1} className={cn('relative mx-auto -mt-8 w-full min-w-0 px-3 pb-[calc(3rem+env(safe-area-inset-bottom))] outline-none md:px-6', wide ? 'max-w-6xl' : 'max-w-3xl')}>
      <div className="min-w-0 rounded-[24px] bg-card px-5 py-7 shadow-(--shadow-float) md:px-10 md:py-10">
        {!accesses.length ? <div className="grid gap-2">
          <h1 className="text-[22px] font-normal tracking-[-0.015em]">Nenhum acesso ativo</h1>
          <p className="max-w-[52ch] text-[15px] text-muted-foreground">Seu acesso foi desativado ou o convite não foi aceito. Peça um novo link ao escritório.</p>
        </div>
        : loadError ? <div role="alert" className="grid justify-items-start gap-4 py-6">
          <p className="text-[16px]">Não foi possível carregar o portal.</p>
          <p className="text-[14px] text-muted-foreground">{loadError}</p>
          <Button variant="outline" className="min-h-11 rounded-full" onClick={reload}>Tentar novamente</Button>
        </div>
        : !ready ? <Loading />
        : view ? <div className="grid min-w-0 gap-6">
          <Button variant="ghost" className="-ml-3 min-h-11 w-fit rounded-full text-muted-foreground" onClick={close}><ArrowLeftIcon className="size-4" />Para você</Button>
          {view.kind === 'signature' && (isEnvelopeId(view.id)
            ? <EnvelopeView key={view.id} base={base} item={found as Envelope} reload={reload} headingRef={heading} />
            : <SignatureView key={view.id} base={base} item={found as ClientWork['signatures'][number]} reload={reload} headingRef={heading} />)}
          {view.kind === 'task' && <TaskView key={view.id} base={base} task={found as ClientWork['tasks'][number]} reload={reload} headingRef={heading} />}
          {view.kind === 'charge' && <ChargeView key={view.id} base={base} data={data} charge={found as Charge} reload={reload} headingRef={heading} />}
          {view.kind === 'messages' && <section aria-labelledby="portal-messages" className="grid gap-5">
            <h2 id="portal-messages" ref={heading} tabIndex={-1} className="text-[26px] font-normal tracking-[-0.02em] outline-none">Mensagens</h2>
            <Thread mine="client" otherName={data.officeName} load={loadThread} url={`${base}/messages`} send={send} markRead={markRead} onUnread={clearUnread} />
          </section>}
          {view.kind === 'upload' && <section aria-labelledby="portal-upload" className="grid gap-5">
            <h2 id="portal-upload" ref={heading} tabIndex={-1} className="text-[26px] font-normal tracking-[-0.02em] outline-none">Enviar ao escritório</h2>
            <Uploader base={base} onSent={count => { reload(); return count > 1 ? `${count} arquivos enviados ao escritório.` : 'Arquivo enviado ao escritório.'; }} />
          </section>}
        </div>
        : <div className="grid min-w-0 gap-12">
          <section aria-labelledby="para-voce" className="grid gap-3">
            <h2 id="para-voce" ref={listHeading} tabIndex={-1} className={sectionTitle}>Para você</h2>
            {todo.length ? rowList('todo', todo, 50)
              : <div className="flex items-center gap-3 py-4"><CheckCircleIcon className="size-6 text-success" weight="fill" /><p className="text-[16px]">Nada pendente com o escritório agora.</p></div>}
            <div className="flex flex-wrap gap-3 pt-2">
              <Button variant="outline" className="min-h-11 rounded-full" onClick={() => open({ kind: 'messages' })}><ChatCircleIcon className="size-4" />Mensagens</Button>
              <Button variant="outline" className="min-h-11 rounded-full" onClick={() => open({ kind: 'upload' })}><UploadSimpleIcon className="size-4" />Enviar arquivo</Button>
            </div>
          </section>
          {office.length > 0 && <section aria-labelledby="do-escritorio" className="grid gap-3"><h2 id="do-escritorio" className={sectionTitle}>Do escritório</h2>{rowList('office', office, 5)}</section>}
          {signed.length > 0 && <section aria-labelledby="assinados" className="grid gap-3"><h2 id="assinados" className={sectionTitle}>Assinados</h2>{rowList('signed', signed, 5)}</section>}
          {mine.length > 0 && <section aria-labelledby="enviados" className="grid gap-3"><h2 id="enviados" className={sectionTitle}>Enviados por você</h2>{rowList('mine', mine, 3)}</section>}
          {!todo.length && !office.length && !signed.length && !mine.length && <p className="-mt-6 text-[15px] text-muted-foreground">Quando o escritório enviar algo, aparece aqui.</p>}
        </div>}
      </div>
    </main>
  </div>;
}

/** A row that opens an item in place; its href is the item's own link. */
function ItemLink({ row, accessId }: { row: Row; accessId: string }) {
  const item = row.open as PortalItem;
  const Icon = row.icon;
  return <a href={portalLink(accessId, item)} data-row={row.key} data-item={JSON.stringify(item)} aria-label={`${row.label}, ${row.detail.text}${row.end ? `, ${row.end}` : ''}`}
    className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] min-w-0 items-start gap-3 rounded-xl px-2 py-3 text-left outline-none transition-colors duration-150 ease-(--ease) hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
    <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
    <span className="grid min-w-0 flex-1 gap-0.5">
      <span className="break-words text-[15.5px] leading-snug">{row.title}</span>
      <span className={cn('text-[13px]', toneClass[row.detail.tone])}>{row.detail.text}</span>
    </span>
    {row.end && <span className="shrink-0 pt-0.5 text-[15px] tabular-nums">{row.end}</span>}
    <CaretRightIcon className="mt-1 size-4 shrink-0 text-muted-foreground" />
  </a>;
}

function Loading() {
  return <div role="status" aria-label="Carregando o portal" className="grid gap-12">
    {[3, 2].map((count, section) => <div key={section} className="grid gap-4" aria-hidden="true">
      <div className="h-6 w-32 rounded-md bg-muted" />
      {Array.from({ length: count }, (_, index) => <div key={index} className="flex items-start gap-3 py-2">
        <div className="size-5 shrink-0 rounded-md bg-muted" />
        <div className="grid flex-1 gap-2"><div className="h-4 w-3/4 rounded-md bg-muted" /><div className="h-3 w-24 rounded-md bg-muted" /></div>
      </div>)}
    </div>)}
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
      <h2 id={`charge-${charge.id}`} ref={headingRef} tabIndex={-1} className="break-words text-[26px] leading-tight font-normal tracking-[-0.02em] outline-none md:text-[30px]">Parcela {charge.number} · {charge.title}</h2>
      <p className={cn('text-[13.5px]', toneClass[state.tone])}>{state.text}</p>
    </header>
    {chargeOpen(charge) && <p className="text-[36px] leading-none tracking-[-0.02em] tabular-nums">{money(charge.pendingCents)}</p>}
    {charge.message && <p className="max-w-[60ch] break-words whitespace-pre-wrap text-[15px] leading-relaxed text-muted-foreground">{charge.message}</p>}
    {(charge.boletoUrl || charge.pdfUrl) && <div className="flex flex-wrap gap-3">
      {charge.boletoUrl && <Button asChild className="min-h-11 rounded-full"><a href={charge.boletoUrl}><DownloadSimpleIcon className="size-4" />Baixar boleto</a></Button>}
      {charge.pdfUrl && <Button asChild variant="outline" className="min-h-11 rounded-full"><a href={charge.pdfUrl}><FilePdfIcon className="size-4" />Cobrança em PDF</a></Button>}
    </div>}
    {chargeOpen(charge) && charge.pdfUrl && <section aria-labelledby={`proof-${charge.id}`} className="grid gap-3 border-t pt-6">
      <h3 id={`proof-${charge.id}`} className="text-[17px] font-normal">{proof ? 'Enviar outro comprovante' : 'Já pagou? Envie o comprovante'}</h3>
      <Uploader base={base} installmentId={charge.id} multiple={false} label="Escolher comprovante" onSent={() => { reload(); return 'Comprovante enviado. O escritório vai conferir.'; }} />
    </section>}
  </article>;
}
