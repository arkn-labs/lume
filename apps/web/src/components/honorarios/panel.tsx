'use client';

import { useId, useRef, useState } from 'react';
import { useSearchParams } from '@/components/lume/canvas-navigation';
import { CalendarBlankIcon, CheckIcon, FolderSimpleIcon, UserIcon, WalletIcon, XIcon } from '@/components/ui/icons';
import { honorariosListDto, type HonorarioInstallment, type HonorariosList } from '@/lib/honorarios/contracts';
import { CanvasPage, CanvasRow } from '@/components/canvas/canvas-page';
import { EmptyRows, RowsLoading } from '@/components/agenda-rows';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { honorariosCall } from './client';
import { CreateHonorarioDialog } from './create-dialog';
import { DetailHonorarioDialog } from './detail-dialog';
import { money } from './editor';
import { Failure, quietCaret, quietFilter, ReferenceSelect } from './fields';
import { HonorariosHeader, honorariosTabLabels, honorariosView, type HonorariosView as View } from './header';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { invalidateWorkspaceAreas, WORKSPACE_KEY } from '@/lib/query/workspace-query';

type Load = { kind: 'loading' } | { kind: 'ready'; data: HonorariosList } | { kind: 'error'; message: string };
type DialogState = { kind: 'closed' } | { kind: 'create' } | { kind: 'detail'; agreementId: string; today: string };
type Due = { from: string; to: string };
const empty: Record<View, string> = {
  pending: 'Nenhuma parcela a receber para estes filtros.',
  received: 'Nenhuma parcela recebida para estes filtros.',
  cancelled: 'Nenhuma parcela cancelada para estes filtros.',
};
const pageSize = 30;
const shortDate = (day: string) => day.split('-').reverse().slice(0, 2).join('/');
const fullDate = (day: string) => day.split('-').reverse().join('/');
const saoPauloToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/** One installment as a module row: the client, which installment of what, the amount and when. */
function InstallmentRow({ row, view, onOpen }: { row: HonorarioInstallment; view: View; onOpen: () => void }) {
  const which = row.installmentCount === 1 ? 'Parcela única' : `Parcela ${row.number} de ${row.installmentCount}`;
  const partial = view === 'pending' && row.receivedCents > 0 ? `recebido ${money(row.receivedCents)}` : '';
  const status = view === 'received' ? `recebida · venc. ${shortDate(row.dueOn)}`
    : view === 'cancelled' ? `cancelada · venc. ${shortDate(row.dueOn)}`
    : `${row.overdue ? 'venceu' : 'vence'} ${shortDate(row.dueOn)}`;
  return <CanvasRow stacked icon={view === 'received' ? <CheckIcon /> : view === 'cancelled' ? <XIcon /> : <WalletIcon />}
    title={row.clientName} detail={[which, row.title, row.caseName, partial].filter(Boolean).join(' · ')}
    meta={money(view === 'cancelled' ? row.amountCents : view === 'received' ? row.receivedCents : row.pendingCents)} status={status}
    urgent={view === 'pending' && row.overdue} onClick={onOpen} label={`Abrir ${row.title}, parcela ${row.number} de ${row.installmentCount}`} />;
}

/** The due date range behind a quiet filter: two dates and an apply button in a popover. */
function DueFilter({ value, onChange }: { value: Due; onChange: (value: Due) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState('');
  const id = useId();
  const active = Boolean(value.from || value.to);
  const summary = value.from && value.to ? `${fullDate(value.from)} a ${fullDate(value.to)}` : value.from ? `desde ${fullDate(value.from)}` : value.to ? `até ${fullDate(value.to)}` : '';
  function apply(next: Due) {
    if (next.from && next.to && next.from > next.to) { setError('O vencimento final deve ser igual ou posterior ao inicial.'); return; }
    setError(''); onChange(next); setOpen(false);
  }
  return <Popover open={open} onOpenChange={next => { setOpen(next); if (next) { setDraft(value); setError(''); } }}>
    <PopoverTrigger asChild><button type="button" aria-label={`Vencimento${summary ? `: ${summary}` : ''}`} className={quietFilter(active)}><CalendarBlankIcon aria-hidden="true" /><span className="max-w-56 truncate">{active ? `Vencimento: ${summary}` : 'Vencimento'}</span>{quietCaret}</button></PopoverTrigger>
    <PopoverContent align="start" className="w-72 gap-3 p-3" aria-label="Filtrar por vencimento">
      <form className="grid gap-3" onSubmit={event => { event.preventDefault(); apply(draft); }}>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1.5"><Label htmlFor={`${id}-from`} className="text-xs text-muted-foreground">Vencimento de</Label><Input id={`${id}-from`} type="date" className="max-md:h-11" value={draft.from} onChange={event => setDraft(current => ({ ...current, from: event.target.value }))} /></div>
          <div className="grid gap-1.5"><Label htmlFor={`${id}-to`} className="text-xs text-muted-foreground">Vencimento até</Label><Input id={`${id}-to`} type="date" className="max-md:h-11" value={draft.to} onChange={event => setDraft(current => ({ ...current, to: event.target.value }))} /></div>
        </div>
        <Failure message={error} />
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => apply({ from: '', to: '' })}>Limpar</Button><Button type="submit">Aplicar</Button></div>
      </form>
    </PopoverContent>
  </Popover>;
}

/** Honorários as a canvas module: one row per installment, the situation in the tabs (`?tab=`). */
export function HonorariosPanel() {
  const params = useSearchParams();
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query);
  const [clientId, setClientId] = useState(params.get('clientId') ?? '');
  const [caseId, setCaseId] = useState(params.get('caseId') ?? '');
  const [due, setDue] = useState<Due>({ from: '', to: '' });
  const view = honorariosView(params.get('tab'));
  // A page belongs to its tab: another tab starts at its first page.
  const [page, setPage] = useState<{ view: View; offset: number }>({ view, offset: 0 });
  const offset = page.view === view ? page.offset : 0;
  const setOffset = (next: number | ((value: number) => number)) => setPage({ view, offset: typeof next === 'function' ? next(offset) : next });
  // Each filter is its own cached answer: going back to one shows its rows at once and refreshes them.
  const list = useQuery({
    queryKey: [...WORKSPACE_KEY, 'honorarios-list', { view, search, clientId, caseId, due, offset }],
    queryFn: ({ signal }) => honorariosCall('list', { view, query: search, clientId: clientId || undefined, caseId: caseId || undefined, dueFrom: due.from || undefined, dueTo: due.to || undefined, limit: pageSize, offset }, honorariosListDto, signal),
    placeholderData: keepPreviousData,
  });
  const load: Load = list.data ? { kind: 'ready', data: list.data }
    : list.error ? { kind: 'error', message: list.error instanceof Error && !(list.error instanceof TypeError) ? list.error.message : 'Não foi possível carregar os honorários. Tente novamente.' }
    : { kind: 'loading' };
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<DialogState>(() => {
    const agreementId = params.get('agreementId');
    return agreementId ? { kind: 'detail', agreementId, today: saoPauloToday() } : params.get('novo') === '1' ? { kind: 'create' } : { kind: 'closed' };
  });
  const opener = useRef<HTMLElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  function refresh() { invalidateWorkspaceAreas(['honorarios']); }
  function filter<T>(set: (value: T) => void) { return (value: T) => { set(value); setOffset(0); }; }
  function close() {
    setDialog({ kind: 'closed' });
    requestAnimationFrame(() => { if (opener.current?.isConnected) opener.current.focus(); else titleRef.current?.focus(); });
  }
  const filtered = Boolean(clientId || caseId || due.from || due.to);
  const summary = load.kind === 'ready' ? load.data.summary : null;
  // The sums follow the client, case, search and due filters across every situation; cancelled values stay out.
  const sums: [cents: number, label: string][] = summary ? [[summary.pendingCents, 'a receber'], ...(summary.overdueCents ? [[summary.overdueCents, 'em atraso'] as [number, string]] : []), [summary.receivedCents, 'recebido']] : [];

  return <CanvasPage width="wide" className="md:gap-5 md:pt-9">
    <HonorariosHeader tab={view} titleRef={titleRef} keep={{ clientId, caseId }} query={query} onQuery={filter(setQuery)}
      onNewHonorario={() => { opener.current = null; setDialog({ kind: 'create' }); }}
      filters={<div className="flex flex-wrap items-center gap-x-1 gap-y-2">
        <ReferenceSelect variant="quiet" icon={<UserIcon aria-hidden="true" />} purpose="filter" kind="clients" value={clientId} onChange={filter(setClientId)} optional />
        <ReferenceSelect variant="quiet" icon={<FolderSimpleIcon aria-hidden="true" />} purpose="filter" kind="cases" value={caseId} onChange={filter(setCaseId)} optional />
        <DueFilter value={due} onChange={filter(setDue)} />
        {filtered && <button type="button" className="inline-flex h-[30px] items-center rounded-full px-2.5 text-[12.5px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:h-11"
          onClick={() => { setClientId(''); setCaseId(''); setDue({ from: '', to: '' }); setOffset(0); }}>Limpar filtros</button>}
        {sums.length > 0 && <p className="ml-auto text-[12.5px] text-muted-foreground max-sm:w-full max-sm:px-2.5">
          {sums.map(([cents, label], index) => <span key={label}>{index > 0 && ' · '}<span className="font-mono text-foreground">{money(cents)}</span> {label}</span>)}
        </p>}
      </div>} />
    {notice && <p role="status" className="text-[13px] text-muted-foreground">{notice}</p>}
    <section aria-label={honorariosTabLabels[view]} aria-busy={load.kind === 'loading'} className="flex flex-col gap-3">
      {load.kind === 'loading' ? <RowsLoading label="Carregando honorários" />
        : load.kind === 'error' ? <div className="flex flex-wrap items-center gap-3"><Failure message={load.message} /><Button variant="outline" onClick={refresh}>Tentar novamente</Button></div>
        : <>
          {load.data.installments.length ? <div className="flex flex-col gap-0.5">{load.data.installments.map(row => <InstallmentRow key={row.id} row={row} view={view}
            onOpen={() => { opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setDialog({ kind: 'detail', agreementId: row.agreementId, today: load.data.today }); }} />)}</div>
            : <EmptyRows>{empty[view]}</EmptyRows>}
          {load.data.total > pageSize && <div className="flex items-center justify-between gap-3 pt-2">
            <span className="font-mono text-[12.5px] text-muted-foreground">{offset + 1}–{Math.min(offset + pageSize, load.data.total)} de {load.data.total}</span>
            <div className="flex gap-1"><Button variant="ghost" disabled={offset === 0} onClick={() => setOffset(value => Math.max(0, value - pageSize))}>Anterior</Button><Button variant="ghost" disabled={offset + pageSize >= load.data.total} onClick={() => setOffset(value => value + pageSize)}>Próxima</Button></div>
          </div>}
        </>}
    </section>
    {dialog.kind === 'create' && <CreateHonorarioDialog clientId={clientId} caseId={caseId} close={close} saved={() => { close(); setNotice('Honorário cadastrado.'); setOffset(0); refresh(); }} />}
    {dialog.kind === 'detail' && <DetailHonorarioDialog agreementId={dialog.agreementId} today={dialog.today} close={close} changed={() => { setNotice('Honorário atualizado.'); setOffset(0); refresh(); }} />}
  </CanvasPage>;
}
