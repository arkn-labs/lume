'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { CalculatorIcon, CopyIcon, DotsThreeIcon, NotePencilIcon, PlusIcon, SlidersHorizontalIcon } from '@/components/ui/icons';
import { CanvasPage, CanvasRow, CanvasSection, viewTitle } from '@/components/canvas/canvas-page';
import { EmptyRows, RowsLoading } from '@/components/agenda-rows';
import { SearchField } from '@/components/agenda-filters';
import { sectionTab, sectionTabRow } from '@/components/section-tabs';
import { VersionTabs } from '@/components/version-tabs';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Hint } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { Failure } from '@/components/honorarios/fields';
import { money } from '@/components/honorarios/editor';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { calculators, calculationsList, savedCalculation, type CalculationKind, type SavedCalculation } from '@/lib/calc/contracts';
import { CalcBack, CalcForm, calcCall } from './form';
import { CalcResult } from './result';
import { CalcFamilyForm } from './family-form';
import { CalcDocuments, journeyCall } from './journeys';
import { draft, draftList, type CalcDraft } from '@/lib/calc/journey-contracts';
import { resultDescription } from '@/lib/calc/export';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { queryErrorMessage, WORKSPACE_KEY } from '@/lib/query/workspace-query';

const PAGE = 50;
type View = { kind: 'list' } | { kind: 'edit'; calculator: CalculationKind; seed?: SavedCalculation; initialDraft?: CalcDraft; key: number } | { kind: 'detail'; value: SavedCalculation };

const tabs = [{ value: 'saved', label: 'Meus cálculos' }, { value: 'drafts', label: 'Rascunhos' }] as const;

/** Cálculos as a canvas module: the calculators behind "Novo", then the saved calculations and the drafts as tabs of rows. */
export function CalcPanel() {
  const [view, setView] = useState<View>({ kind: 'list' });
  const [tab, setTab] = useState<(typeof tabs)[number]['value']>('saved');
  const [actionError, setError] = useState('');
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query);
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const listQuery = useQuery({ queryKey: [...WORKSPACE_KEY, 'calc-list', { search, offset }], queryFn: ({ signal }) => calcCall('list', { query: search, offset }, calculationsList, signal), placeholderData: keepPreviousData });
  const draftsQuery = useQuery({ queryKey: [...WORKSPACE_KEY, 'calc-drafts'], queryFn: ({ signal }) => journeyCall('draft-list', {}, draftList, signal) });
  const list = listQuery.data ?? null;
  const drafts = draftsQuery.data ?? null;
  const error = actionError || (!list && listQuery.error ? queryErrorMessage(listQuery.error, 'Não foi possível carregar os cálculos.') : '')
    || (!drafts && draftsQuery.error ? queryErrorMessage(draftsQuery.error, 'Não foi possível carregar os rascunhos.') : '');
  async function open(id: string, version?: number) {
    setBusy(true); setError('');
    try { const value = await calcCall('get', { id, version }, savedCalculation); setView({ kind: 'detail', value }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível abrir.'); }
    finally { setBusy(false); }
  }
  const back = () => { setView({ kind: 'list' }); setRevision(value => value + 1); };
  async function resume(id: string) {
    setBusy(true); setError('');
    try {
      const value = await journeyCall('draft-get', { id }, draft);
      const reference = z.object({ id: z.uuid(), version: z.number().int().positive() }).safeParse(value.snapshot.seed);
      const seed = reference.success ? await calcCall('get', reference.data, savedCalculation) : undefined;
      setView({ kind: 'edit', calculator: value.kind, seed, initialDraft: value, key: revision });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível abrir o rascunho.'); }
    finally { setBusy(false); }
  }

  if (view.kind === 'edit') return <CanvasPage className="gap-5 md:gap-6 md:pt-9">
    {['correction', 'pension', 'rent', 'revision', 'labor', 'consumer', 'tax'].includes(view.calculator)
      ? <CalcForm key={view.key} kind={view.calculator} seed={view.seed} initialDraft={view.initialDraft} saved={value => { setView({ kind: 'detail', value }); setRevision(current => current + 1); }} back={back} />
      : <CalcFamilyForm key={view.key} kind={view.calculator} seed={view.seed} initialDraft={view.initialDraft} saved={value => { setView({ kind: 'detail', value }); setRevision(current => current + 1); }} back={back} />}
  </CanvasPage>;

  if (view.kind === 'detail') {
    const value = view.value;
    const kindName = calculators.find(item => item.kind === value.input.kind)?.name;
    return <CanvasPage className="gap-6 md:gap-8 md:pt-9">
      <div className="flex flex-col gap-3">
        <CalcBack onClick={back} />
        <header className="flex flex-col gap-1.5">
          <div className="flex items-start gap-1">
            <h1 className={cn(viewTitle, 'min-w-0 break-words')}>{value.title}</h1>
            <DropdownMenu modal={false}>
              <Hint label="Mais ações do cálculo" side="bottom"><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="mt-0.5 shrink-0 text-muted-foreground md:mt-1" aria-label="Mais ações do cálculo"><DotsThreeIcon aria-hidden="true" /></Button></DropdownMenuTrigger></Hint>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onSelect={() => setView({ kind: 'edit', calculator: value.input.kind, seed: { ...value, id: '', title: `${value.title} (cópia)`, latestVersion: 0 }, key: Date.now() })}><CopyIcon aria-hidden="true" />Duplicar cenário</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setView({ kind: 'edit', calculator: value.input.kind, seed: value, key: Date.now() })}><SlidersHorizontalIcon aria-hidden="true" />Revisar parâmetros</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <p className="text-[13px] text-muted-foreground tabular-nums">{[kindName, `versão ${value.version} de ${value.latestVersion}`, `salvo em ${new Date(value.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`].filter(Boolean).join(', ')}</p>
        </header>
      </div>
      <Failure message={error} />
      {value.latestVersion > 1 && <div className="flex flex-col gap-2">
        <VersionTabs label="Versões do cálculo" latest={value.latestVersion} current={value.version} onSelect={version => void open(value.id, version)} />
        {busy && <span role="status" className="text-[13px] text-muted-foreground">Abrindo versão…</span>}
      </div>}
      <CalcResult result={value.result} saved={value} />
      <CalcDocuments key={`${value.id}:${value.version}`} value={value} />
      {value.result.totalCents > 0 && value.input.kind !== 'dosimetry' && value.input.kind !== 'progression' && <Link className="inline-flex min-h-11 items-center self-start rounded-sm text-[13.5px] text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring md:min-h-8" href={`/app/honorarios/propostas?calculationId=${value.id}&version=${value.version}`}>Usar resultado como base de honorários</Link>}
      <CanvasSection title="Observações">
        <p className="max-w-[68ch] text-[14.5px] leading-relaxed whitespace-pre-wrap text-muted-foreground">{value.notes || 'Sem observações.'}</p>
        {value.version > 1 && <Comparison id={value.id} version={value.version - 1} current={value.result} />}
      </CanvasSection>
    </CanvasPage>;
  }

  const needle = query.trim().toLocaleLowerCase('pt-BR');
  const shownDrafts = drafts?.items.filter(item => !needle || item.title.toLocaleLowerCase('pt-BR').includes(needle)) ?? null;
  return <CanvasPage width="wide" className="md:gap-5 md:pt-9">
    <header className="flex items-center gap-3">
      <h1 className={cn(viewTitle, 'min-w-0 flex-1')}>Cálculos</h1>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button aria-label="Novo" className="max-md:size-11 max-md:rounded-full max-md:p-0"><PlusIcon aria-hidden="true" className="size-3.5 max-md:size-4" /><span className="max-md:hidden">Novo</span></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-[min(70dvh,32rem)] overflow-y-auto">
          {calculators.map(item => <DropdownMenuItem key={item.kind} onSelect={() => setView({ kind: 'edit', calculator: item.kind, key: Date.now() })}><CalculatorIcon aria-hidden="true" />{item.name}</DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
    </header>

    <div className="flex items-center gap-2 shadow-[inset_0_-1px_0_var(--border)] max-sm:flex-col-reverse max-sm:items-stretch max-sm:shadow-none">
      <nav aria-label="Seções de Cálculos" className={cn(sectionTabRow, 'min-w-0 flex-1 shadow-none max-sm:shadow-[inset_0_-1px_0_var(--border)]')}>
        {tabs.map(item => <button key={item.value} type="button" aria-current={tab === item.value ? 'page' : undefined} onClick={() => setTab(item.value)}
          className={sectionTab(tab === item.value)}>{item.label}</button>)}
      </nav>
      <div className="flex shrink-0 items-center justify-end gap-2 pb-1.5 max-sm:pb-0">
        <SearchField label="Procurar aqui" value={query} onChange={value => { setQuery(value); setOffset(0); }} className="max-sm:w-full md:w-52" />
      </div>
    </div>

    {error && <div className="flex flex-wrap items-center gap-3"><Failure message={error} /><Button variant="outline" onClick={() => { setError(''); void listQuery.refetch(); void draftsQuery.refetch(); }}>Tentar novamente</Button></div>}
    {tab === 'drafts' ? <section aria-label="Rascunhos" className="flex flex-col">
      {!shownDrafts ? !error && <RowsLoading label="Carregando rascunhos" rows={3} />
        : shownDrafts.length === 0 ? <EmptyRows>{needle ? 'Nenhum rascunho para esta busca.' : 'Nenhum rascunho salvo ainda.'}</EmptyRows>
        : <div className="flex flex-col gap-0.5">{shownDrafts.map(item => <CanvasRow key={item.id} stacked icon={<NotePencilIcon />} title={item.title}
          detail={`Revisão ${item.revision} · ${new Date(item.updatedAt).toLocaleDateString('pt-BR')}`} label={`Retomar rascunho ${item.title}`} onClick={busy ? undefined : () => void resume(item.id)} />)}</div>}
    </section> : <section aria-label="Meus cálculos" className="flex flex-col">
      {!list ? !error && <RowsLoading label="Carregando cálculos" rows={3} />
        : list.items.length === 0 ? <EmptyRows>{search ? 'Nenhum cálculo salvo para esta busca.' : 'Nenhum cálculo salvo ainda.'}</EmptyRows>
        : <div className="flex flex-col gap-0.5">{list.items.map(item => <CanvasRow key={item.id} stacked icon={<CalculatorIcon />} title={item.title}
          detail={`Versão ${item.version} · atualizado em ${new Date(item.updatedAt).toLocaleDateString('pt-BR')}`} meta={item.kind === 'progression' || item.kind === 'dosimetry' ? 'Memória penal' : money(item.totalCents)}
          onClick={busy ? undefined : () => void open(item.id)} label={item.title} />)}</div>}
      {list && list.total > PAGE && <div className="flex items-center justify-between gap-3 pt-2">
        <span className="font-mono text-[12.5px] text-muted-foreground">{offset + 1}–{Math.min(offset + PAGE, list.total)} de {list.total}</span>
        <div className="flex gap-1"><Button variant="ghost" disabled={offset === 0} onClick={() => setOffset(value => Math.max(0, value - PAGE))}>Anterior</Button><Button variant="ghost" disabled={offset + PAGE >= list.total} onClick={() => setOffset(value => value + PAGE)}>Próxima</Button></div>
      </div>}
    </section>}
  </CanvasPage>;
}

function Comparison({ id, version, current }: { id: string; version: number; current: SavedCalculation['result'] }) {
  const [previous, setPrevious] = useState<SavedCalculation['result'] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { const controller = new AbortController(); void calcCall('get', { id, version }, savedCalculation, controller.signal).then(value => setPrevious(value.result)).catch(() => { if (!controller.signal.aborted) setError('Não foi possível comparar as versões.'); }); return () => controller.abort(); }, [id, version]);
  return <p className="text-[13.5px] text-muted-foreground">{error || (previous === null ? 'Carregando comparação…' : previous.outcome || current.outcome ? <>Versão {version}: {resultDescription(previous)} Versão atual: {resultDescription(current)}</> : <>Versão {version}: <span className="font-mono text-[12.5px] text-foreground">{money(previous.totalCents)}</span>. Diferença desta versão: <span className="font-mono text-[12.5px] text-foreground">{money(current.totalCents - previous.totalCents)}</span>.</>)}</p>;
}
