'use client';

import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { BellIcon, CaretRightIcon, MagnifyingGlassIcon, PlusIcon } from '@/components/ui/icons';
import { z } from 'zod';
import { CanvasPage, viewTitle } from '@/components/canvas/canvas-page';
import { Field } from '@/components/canvas/canvas-controls';
import { sectionTab, sectionTabRow } from '@/components/section-tabs';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CanvasMeta } from '@/components/shell/shell-context';
import { useCanvasActive } from '@/components/lume/canvas-host';
import { useSearchParams } from '@/components/lume/canvas-navigation';
import { useQuery } from '@tanstack/react-query';
import { WORKSPACE_KEY } from '@/lib/query/workspace-query';
import {
  oabCoverageSchema, oabIdentitySchema, oabJobSchema, oabPublicationPageSchema,
  oabSearchInputSchema, oabStateSchema, oabWatchSchema, ufSchema,
  type OabJob, type OabPublication, type OabState, type OabWatch,
} from '@/lib/judicial/oab-contracts';
import { actLabel, courtLine, formatCnj, groupByProcess, processTitle, type ProcessGroup } from '@/lib/judicial/publication-display';
import { formatDate, formatDateTime } from '@/components/judicial-common';
import { localDate } from '@/lib/calendar-days';
import { cn } from '@/lib/utils';
import { jsonRequest, publicationCall } from './client';

const PAGE_SIZE = 50;
const searchResult = oabPublicationPageSchema.extend({ job: oabJobSchema, coverage: oabCoverageSchema });
const resultPage = oabPublicationPageSchema.extend({ job: oabJobSchema.optional(), coverage: oabCoverageSchema.optional() });
type ResultPage = z.infer<typeof resultPage>;
type Selection = { kind: 'search' | 'watch'; id: string; label: string };
/** "Consultar OAB" searches a period once; "Acompanhar OAB" only asks for the inscription. */
type DialogMode = 'search' | 'watch';
const jobProblems: Partial<Record<OabJob['status'], string>> = {
  failed: 'A última consulta ao DJEN falhou.', cancelled: 'A consulta foi cancelada.', quarantined: 'A resposta do DJEN precisa de revisão.',
};
const watchLabels: Record<OabWatch['status'], string> = { active: 'Ativo', paused: 'Pausado', suspended: 'Suspenso', cancelled: 'Encerrado' };
const sourceLabels = {
  missing: 'O DJEN ainda não foi configurado neste ambiente.', disabled: 'O DJEN está desativado neste ambiente.',
  live_disabled: 'O acesso ao DJEN está desativado neste ambiente.', permission_required: 'A configuração de uso do DJEN precisa ser concluída pela administração.',
};
const waiting = (job: OabJob | null | undefined) => job?.status === 'queued' || job?.status === 'running';
const registration = (value: { oabNumber: string; uf: string }) => `OAB ${value.oabNumber}/${value.uf}`;
const message = (cause: unknown) => cause instanceof Error ? cause.message : 'Não foi possível concluir. Tente novamente.';
const shortDateTime = (value: string | number) => new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const pagePath = (selection: Selection) => selection.kind === 'search'
  ? `oab/search/${encodeURIComponent(selection.id)}` : `oab/watches/${encodeURIComponent(selection.id)}/publications`;
const processAnchor = (key: string) => `processo-${key.replace(/[^\w-]/g, '')}`;
/** The day a publication reached the gazette, which is the day the person reads it by. */
const dayOf = (publication: OabPublication) => publication.madeAvailableOn ?? publication.publishedOn ?? publication.collectedAt.slice(0, 10);

function dayLabel(day: string, today: string) {
  if (day === today) return 'Hoje';
  const yesterday = new Date(`${today}T12:00:00`);
  yesterday.setDate(yesterday.getDate() - 1);
  return day === localDate(yesterday) ? 'Ontem' : formatDate(day);
}

function recentPeriod() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 6);
  return { from: localDate(start), to: localDate(end) };
}

/** Publications by day, and inside each day by proceeding: two acts of one process read as one process. */
function byDay(publications: OabPublication[]) {
  const days = new Map<string, OabPublication[]>();
  for (const publication of publications) days.set(dayOf(publication), [...(days.get(dayOf(publication)) ?? []), publication]);
  return [...days].map(([day, items]) => ({ day, groups: groupByProcess(items) }));
}

export function PublicationsPanel() {
  const active = useCanvasActive();
  const params = useSearchParams();
  const focus = params.get('processo');
  const [chosen, setChosen] = useState<Selection | null>(null);
  const [search, setSearch] = useState<Selection | null>(null);
  const [results, setResults] = useState<ResultPage | null>(null);
  const [error, setError] = useState('');
  const [resultError, setResultError] = useState('');
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [revision, setRevision] = useState(0);
  const [dialog, setDialog] = useState<DialogMode | null>(null);
  const [following, setFollowing] = useState(false);
  const today = localDate(new Date());

  // The searches and watches, cached and polled every 30s while the screen is on view.
  const stateQuery = useQuery({
    queryKey: [...WORKSPACE_KEY, 'oab-state'],
    queryFn: ({ signal }) => publicationCall('oab/state', oabStateSchema, { signal }),
    enabled: active, refetchInterval: 30_000, refetchIntervalInBackground: false,
  });
  const state: OabState | null = stateQuery.data ?? null;
  const loadState = useCallback(async () => { await stateQuery.refetch(); }, [stateQuery]);
  const stateError = !state && stateQuery.error ? message(stateQuery.error) : '';
  const watches = useMemo(() => state?.watches.filter(watch => watch.status !== 'cancelled') ?? [], [state]);

  // The office's first OAB opens on its own; a search the person just ran sits beside it as a choice.
  const choices = useMemo(() => [
    ...watches.map((watch): Selection => ({ kind: 'watch', id: watch.id, label: registration(watch) })),
    ...(search ? [search] : []),
  ], [watches, search]);
  const current = choices.find(choice => choice.kind === chosen?.kind && choice.id === chosen.id) ?? choices[0] ?? null;
  const selectionKey = current ? `${current.kind}:${current.id}` : null;
  const selectionLabel = current?.label ?? '';
  // Rebuilt from its key, so the 30s refresh of the watches does not restart the list's loading.
  const selection = useMemo<Selection | null>(() => {
    if (!selectionKey) return null;
    const split = selectionKey.indexOf(':');
    return { kind: selectionKey.slice(0, split) as Selection['kind'], id: selectionKey.slice(split + 1), label: selectionLabel };
  }, [selectionKey, selectionLabel]);
  const selectedWatch = selection?.kind === 'watch' ? watches.find(watch => watch.id === selection.id) : undefined;
  const currentJob = selection?.kind === 'search' ? results?.job : selectedWatch?.latestJob;
  const pending = waiting(currentJob);

  useEffect(() => {
    if (!active || !selection || expanded) return;
    const controller = new AbortController();
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      void publicationCall(`${pagePath(selection)}?limit=${PAGE_SIZE}`, selection.kind === 'search' ? searchResult : resultPage, { signal: controller.signal }).then(value => {
        if (!controller.signal.aborted) { setResults(value); setResultError(''); }
      }).catch(cause => { if (!controller.signal.aborted) setResultError(message(cause)); });
    };
    const start = window.setTimeout(load, 0);
    const interval = selection.kind === 'watch' || pending ? window.setInterval(load, pending ? 5_000 : 30_000) : undefined;
    return () => { controller.abort(); window.clearTimeout(start); window.clearInterval(interval); };
  }, [active, selection, pending, expanded, revision]);

  function choose(next: Selection) {
    setFollowing(false);
    if (next.kind === selection?.kind && next.id === selection.id) return;
    setChosen(next); setExpanded(false); setResults(null); setResultError('');
  }
  async function change(watch: OabWatch, status: 'active' | 'paused' | 'cancelled') {
    setBusy(true); setError('');
    try {
      await publicationCall(`oab/watches/${encodeURIComponent(watch.id)}`, z.object({ watch: oabWatchSchema }), jsonRequest('PATCH', { status, version: watch.version }));
      await loadState(); setRevision(value => value + 1);
    } catch (cause) { setError(message(cause)); await loadState().catch(() => undefined); }
    finally { setBusy(false); }
  }
  async function more() {
    if (!selection || !results?.nextCursor) return;
    setBusy(true); setExpanded(true); setResultError('');
    try {
      const page = await publicationCall(`${pagePath(selection)}?limit=${PAGE_SIZE}&cursor=${encodeURIComponent(results.nextCursor)}`, resultPage);
      setResults(previous => previous ? { ...page, publications: [...previous.publications, ...page.publications] } : page);
    } catch (cause) { setResultError(message(cause)); }
    finally { setBusy(false); }
  }

  const available = state?.source.kind === 'available';
  const showFollowing = following && watches.length > 0;
  const days = useMemo(() => byDay(results?.publications ?? []), [results]);

  // Arriving from Início with a proceeding in the address: bring it into view once it is listed.
  useEffect(() => {
    if (!focus || !days.length) return;
    document.getElementById(processAnchor(focus))?.scrollIntoView({ block: 'start' });
  }, [focus, days.length]);

  return <CanvasPage width="wide" className="md:gap-5 md:pt-9">
    <CanvasMeta title="Processos" subject={{ kind: 'module', slug: 'publications', title: 'Processos' }} />
    <header className="flex items-center gap-3">
      <h1 className={cn(viewTitle, 'min-w-0 flex-1')}>Processos</h1>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button aria-label="Novo" disabled={!state} className="max-md:size-11 max-md:rounded-full max-md:p-0"><PlusIcon aria-hidden="true" className="size-3.5 max-md:size-4" /><span className="max-md:hidden">Novo</span></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setDialog('search')}><MagnifyingGlassIcon aria-hidden="true" />Consultar OAB</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog('watch')}><BellIcon aria-hidden="true" />Acompanhar OAB</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>

    {(choices.length > 0 || watches.length > 0) && <div role="group" aria-label="Seções de Processos" className={sectionTabRow}>
      {choices.map(choice => {
        const on = !showFollowing && choice.kind === selection?.kind && choice.id === selection.id;
        return <button key={`${choice.kind}:${choice.id}`} type="button" aria-pressed={on} onClick={() => choose(choice)} className={sectionTab(on)}>
          {choice.kind === 'search' ? `Consulta ${choice.label}` : choice.label}
        </button>;
      })}
      {watches.length > 0 && <button type="button" aria-pressed={showFollowing} onClick={() => setFollowing(true)} className={sectionTab(showFollowing)}>Acompanhamento</button>}
    </div>}

    {(error || stateError) && <p role="alert" className="flex flex-wrap items-baseline gap-x-2 text-sm text-destructive">{error || stateError}
      <button type="button" className="rounded-sm text-foreground underline underline-offset-4 outline-ring focus-visible:outline-2 focus-visible:outline-offset-2" onClick={() => { setError(''); setRevision(value => value + 1); void loadState(); }}>Tentar novamente</button></p>}
    {!state && !stateError && <p role="status" className="text-sm text-muted-foreground">Carregando acompanhamentos…</p>}
    {state?.source.kind === 'unavailable' && <p role="status" className="text-sm text-muted-foreground">{sourceLabels[state.source.reason]} Os resultados já coletados continuam disponíveis.</p>}
    {state && !selection && <p className="max-w-[62ch] text-[15px] leading-relaxed text-pretty text-muted-foreground">Nenhuma OAB acompanhada. Em Novo, consulte as publicações de uma inscrição ou acompanhe-a para receber as novas todos os dias.</p>}

    {selection && !showFollowing && <section aria-label={selection.kind === 'search' ? `Publicações da consulta ${selection.label}` : `Publicações da ${selection.label}`} className="flex flex-col gap-5">
      <JobStatus job={currentJob} pending={pending} />
      {resultError && <p role="alert" className="text-sm text-destructive">{resultError}</p>}
      {!results && !resultError && <p role="status" className="text-sm text-muted-foreground">Carregando publicações…</p>}
      {results?.publications.length === 0 && <p className="text-sm text-muted-foreground">{pending ? 'Aguarde a conclusão da coleta para conferir os resultados.' : currentJob?.coverage.complete ? 'Nenhuma publicação encontrada neste período.' : 'Nenhuma publicação coletada ainda para esta OAB.'}</p>}
      <div className="flex flex-col gap-7">{days.map(({ day, groups }) => <section key={day} aria-label={dayLabel(day, today)} className="flex flex-col gap-4">
        <h3 className="text-[13px] text-muted-foreground">{dayLabel(day, today)}</h3>
        {groups.map(group => <ProcessBlock key={group.key} group={group} recent={day === today} open={focus !== null && group.cnjNumber === focus} />)}
      </section>)}</div>
      {results?.nextCursor && <Button variant="outline" disabled={busy} className="self-start" onClick={() => void more()}>Carregar mais publicações</Button>}
      {/* The one note that stays: the DJEN is not the official service of process. */}
      {Boolean(results?.publications.length) && <p className="text-xs text-muted-foreground">Publicação no DJEN não substitui a intimação oficial. Confira os prazos no sistema do tribunal.</p>}
    </section>}

    {showFollowing && <section aria-label="Acompanhamento">
      <ul className="flex flex-col border-t border-line">{watches.map(watch => <li key={watch.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3">
        <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
          <p className="text-sm"><span className="font-medium">{registration(watch)}</span> <span className="text-muted-foreground">· {watchLabels[watch.status]}</span></p>
          <p className="text-[12.5px] text-muted-foreground">{[
            watch.lastSuccessAt ? `Última coleta ${shortDateTime(watch.lastSuccessAt)}` : 'Nenhuma coleta concluída',
            watch.status === 'active' ? `próxima ${shortDateTime(watch.nextRunAt)}` : '',
          ].filter(Boolean).join(' · ')}</p>
          {watch.suspendedReason && <p className="text-[12.5px] text-muted-foreground">{watch.suspendedReason}</p>}
        </div>
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" disabled={busy || (!available && watch.status !== 'active')} aria-label={`${watch.status === 'active' ? 'Pausar' : 'Retomar'} ${registration(watch)}`} onClick={() => void change(watch, watch.status === 'active' ? 'paused' : 'active')}>{watch.status === 'active' ? 'Pausar' : 'Retomar'}</Button>
          <Button variant="ghost" size="sm" disabled={busy} aria-label={`Encerrar ${registration(watch)}`} onClick={() => void change(watch, 'cancelled')}>Encerrar</Button>
        </div>
      </li>)}</ul>
    </section>}

    {dialog && <SearchDialog mode={dialog} available={available} defaultUf={watches[0]?.uf ?? 'SP'} onClose={() => setDialog(null)}
      onSearched={(next, page) => { setSearch(next); setChosen(next); setFollowing(false); setExpanded(false); setResultError(''); setResults(page); }}
      onWatched={async next => { await loadState(); choose(next); }} />}
  </CanvasPage>;
}

/** Only trouble with the collection, in one line: it is running, it failed or it is partial. A finished one says nothing. */
function JobStatus({ job, pending }: { job: OabJob | null | undefined; pending: boolean }) {
  if (!job) return null;
  if (pending) return <p role="status" className="text-sm text-muted-foreground">Consultando o DJEN…</p>;
  const problem = job.errorMessage ?? jobProblems[job.status];
  if (problem) return <p role="alert" className="text-sm text-destructive">{problem}</p>;
  const notes = [
    !job.coverage.complete ? 'Cobertura incompleta: as publicações abaixo podem não ser todas as do período.' : '',
    job.coverage.rejected > 0 ? `${job.coverage.rejected} registro(s) da fonte não puderam ser interpretados.` : '',
  ].filter(Boolean);
  return notes.length ? <p className="text-sm text-muted-foreground">{notes.join(' ')}</p> : null;
}

/** One proceeding: its name, number and court, then each act published for it that day. */
function ProcessBlock({ group, recent, open }: { group: ProcessGroup<OabPublication>; recent: boolean; open: boolean }) {
  const first = group.publications[0];
  const number = formatCnj(group.cnjNumber);
  const court = courtLine(first);
  return <article id={processAnchor(group.key)} className="flex min-w-0 scroll-mt-6 flex-col gap-1">
    <h4 className="flex items-baseline gap-2 text-sm font-medium">
      {recent && <span aria-hidden="true" className="size-1.5 shrink-0 translate-y-[-2px] rounded-full bg-brand" />}
      <span className="min-w-0 wrap-anywhere">{processTitle(first)}</span>
    </h4>
    <p className="text-[12.5px] text-muted-foreground">{number && <span className="font-mono">{number}</span>}{number && court ? ' · ' : ''}{court}</p>
    <ul className="mt-1 flex flex-col">{group.publications.map(publication => <PublicationItem key={publication.id} publication={publication} open={open} />)}</ul>
  </article>;
}

function PublicationItem({ publication, open }: { publication: OabPublication; open: boolean }) {
  const [shown, setShown] = useState(open);
  const id = useId();
  const revision = publication.revisionKind === 'errata' ? 'Errata' : publication.revisionKind === 'republication' ? 'Republicação' : null;
  return <li className="flex flex-col">
    <button type="button" aria-expanded={shown} aria-controls={id} onClick={() => setShown(value => !value)}
      className="-mx-2 flex min-h-11 items-center gap-2 rounded-md px-2 text-left text-sm outline-ring transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:outline-2 md:-mx-3 md:min-h-9 md:px-3">
      <CaretRightIcon aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground', shown && 'rotate-90')} />
      <span className="min-w-0 flex-1 truncate">{actLabel(publication)}{revision && <span className="text-muted-foreground"> · {revision}</span>}</span>
      <span className="shrink-0 text-[12.5px] text-muted-foreground">{shown ? 'Ocultar texto' : 'Ler'}</span>
    </button>
    <div id={id} hidden={!shown} className="flex flex-col gap-2 pt-1 pb-3 pl-6">
      <p className="max-w-[72ch] text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{publication.body}</p>
      <p className="text-xs text-muted-foreground">Disponibilizada em {formatDate(publication.madeAvailableOn)}{publication.publishedOn ? ` · publicada em ${formatDate(publication.publishedOn)}` : ''} · coletada em {formatDateTime(publication.collectedAt)} · DJEN/CNJ</p>
    </div>
  </li>;
}

/** The OAB search or the start of a watch, out of the way of the list until the person asks for them. */
function SearchDialog({ mode, available, defaultUf, onClose, onSearched, onWatched }: {
  mode: DialogMode; available: boolean; defaultUf: string; onClose: () => void;
  onSearched: (selection: Selection, page: ResultPage) => void;
  onWatched: (selection: Selection) => Promise<void>;
}) {
  const id = useId();
  const [oabNumber, setOabNumber] = useState('');
  const [uf, setUf] = useState(defaultUf);
  const [period, setPeriod] = useState(recentPeriod);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === 'watch') { await watch(); return; }
    const parsed = oabSearchInputSchema.safeParse({ oabNumber, uf, ...period, idempotencyKey: crypto.randomUUID() });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Confira a OAB e o período.'); return; }
    setBusy(true); setError('');
    try {
      const value = await publicationCall('oab/search', z.object({ job: oabJobSchema, created: z.boolean() }), jsonRequest('POST', parsed.data));
      onSearched({ kind: 'search', id: value.job.id, label: registration(parsed.data) }, { publications: [], nextCursor: null, job: value.job, coverage: value.job.coverage });
      onClose();
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }
  async function watch() {
    const parsed = oabIdentitySchema.safeParse({ oabNumber, uf });
    if (!parsed.success) { setError('Informe a OAB e a UF para acompanhar.'); return; }
    setBusy(true); setError('');
    try {
      const value = await publicationCall('oab/watches', z.object({ watch: oabWatchSchema, created: z.boolean() }), jsonRequest('POST', parsed.data));
      await onWatched({ kind: 'watch', id: value.watch.id, label: registration(value.watch) });
      onClose();
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent showCloseButton={!busy} className="flex flex-col overflow-hidden">
    <DialogHeader>{mode === 'watch'
      ? <><DialogTitle>Acompanhar OAB</DialogTitle><DialogDescription>O Lume consulta o DJEN algumas vezes ao dia, mesmo fechado, e traz as publicações novas desta inscrição.</DialogDescription></>
      : <><DialogTitle>Consultar OAB</DialogTitle><DialogDescription>Busque as publicações de uma inscrição no DJEN em um período.</DialogDescription></>}</DialogHeader>
    <form onSubmit={search} noValidate className="-mx-6 -mb-5 flex min-h-0 flex-col">
      <fieldset disabled={busy} className="grid min-h-0 min-w-0 gap-4 overflow-y-auto px-6 pt-1 pb-5">
        <div className="grid grid-cols-[minmax(0,1fr)_100px] gap-3">
          <Field label="Número da OAB" htmlFor={`${id}-oab`}><Input id={`${id}-oab`} value={oabNumber} maxLength={20} autoComplete="off" placeholder="Número e letra, se houver" onChange={event => setOabNumber(event.target.value)} required /></Field>
          <Field label="UF" htmlFor={`${id}-uf`}><Select value={uf} onValueChange={setUf}><SelectTrigger id={`${id}-uf`} className="w-full"><SelectValue /></SelectTrigger><SelectContent>{ufSchema.options.map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></Field>
        </div>
        {mode === 'search' && <><div className="grid grid-cols-2 gap-3">
          <Field label="Disponibilizadas de" htmlFor={`${id}-from`}><Input id={`${id}-from`} type="date" value={period.from} onChange={event => setPeriod(value => ({ ...value, from: event.target.value }))} required /></Field>
          <Field label="Até" htmlFor={`${id}-to`}><Input id={`${id}-to`} type="date" value={period.to} onChange={event => setPeriod(value => ({ ...value, to: event.target.value }))} required /></Field>
        </div>
        <p className="text-xs text-muted-foreground">Até 31 dias por busca.</p></>}
        {!available && <p className="text-xs text-muted-foreground">O DJEN não está disponível agora.</p>}
      </fieldset>
      {error && <p role="alert" className="border-t border-border px-6 pt-3 text-[13px] text-destructive">{error}</p>}
      <DialogFooter className={error ? 'mx-0 mb-0 border-t-0' : 'mx-0 mb-0'}>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button type="submit" disabled={busy || !available}>{mode === 'watch' ? busy ? 'Ativando…' : 'Acompanhar esta OAB' : busy ? 'Consultando…' : 'Buscar publicações'}</Button>
      </DialogFooter>
    </form>
  </DialogContent></Dialog>;
}
