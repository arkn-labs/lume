'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CaretLeftIcon, CaretRightIcon, DotsThreeIcon, DownloadSimpleIcon, FunnelIcon, ListChecksIcon } from '@/components/ui/icons';
import { CanvasPage, viewTitle } from '@/components/canvas/canvas-page';
import { CanvasMeta } from '@/components/shell/shell-context';
import { FilterMenu } from '@/components/agenda-filters';
import { sectionTab, sectionTabRow } from '@/components/section-tabs';
import { Button, buttonVariants } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Hint } from '@/components/ui/tooltip';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { datasetTasks, listResponseSchema, type DatasetReviewList, type SavedReview } from '@/lib/dataset-review/contracts';
import {
  exampleTitle, filterQueue, firstPendingId, neighborId, nextPendingId, progressBreakdown, reviewProgress, shortcutFor,
  taskLabels, type QueueFilters,
} from '@/lib/dataset-review/queue';
import { isTypingTarget, message, request } from './api';
import { QueueList } from './review-queue';
import { ReviewPanel, type Draft } from './review-panel';

const subject = { kind: 'module', slug: 'dataset-review', title: 'Revisão de exemplos' } as const;
const exportHref = '/api/dataset-review?export=1';

const taskOptions = [{ value: 'all', label: 'Todas as tarefas' }, ...datasetTasks.map(task => ({ value: task, label: taskLabels[task] }))];

function Shell({ children, menu = false }: { children: React.ReactNode; menu?: boolean }) {
  return <CanvasPage width="wide" className="md:gap-5 md:pt-9">
    <CanvasMeta title="Revisão de exemplos" subject={subject} />
    <header className="flex items-center gap-3">
      <h1 className={cn(viewTitle, 'min-w-0 flex-1')}>Revisão de exemplos</h1>
      {menu && <DropdownMenu modal={false}>
        <Hint label="Mais ações de Revisão de exemplos" side="bottom"><DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground" aria-label="Mais ações de Revisão de exemplos"><DotsThreeIcon aria-hidden="true" /></Button>
        </DropdownMenuTrigger></Hint>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild><a href={exportHref}><DownloadSimpleIcon aria-hidden="true" />Baixar dataset corrigido</a></DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>}
    </header>
    {children}
  </CanvasPage>;
}

function ExportLink() {
  return <Hint label="Baixa só os exemplos aprovados, com a sua versão corrigida.">
    <a className={buttonVariants()} href={exportHref}>
      <DownloadSimpleIcon aria-hidden="true" />Baixar dataset corrigido</a>
  </Hint>;
}

export function DatasetReview() {
  const [data, setData] = useState<DatasetReviewList | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const [filters, setFilters] = useState<QueueFilters>({ task: 'all', status: 'all' });
  const [finished, setFinished] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [drafts] = useState(() => new Map<string, Draft>());
  const [interacted, setInteracted] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void request('/api/dataset-review', listResponseSchema, { signal: controller.signal })
      .then(next => {
        if (controller.signal.aborted) return;
        const reviewed = new Set(next.reviews.map(review => review.exampleId));
        const start = firstPendingId(next.examples.map(example => example.id), reviewed);
        setData(next);
        setSelectedId(start ?? '');
        setFinished(next.examples.length > 0 && next.examples.every(example => reviewed.has(example.id)));
      })
      .catch(cause => { if (!controller.signal.aborted) setError(message(cause)); });
    return () => { controller.abort(); };
  }, [attempt]);

  const reviews = useMemo(() => new Map((data?.reviews ?? []).map(review => [review.exampleId, review])), [data]);
  const reviewedIds = useMemo(() => new Set(reviews.keys()), [reviews]);
  const progress = useMemo(() => reviewProgress(data?.examples ?? [], data?.reviews ?? []), [data]);
  const visible = useMemo(() => filterQueue(data?.examples ?? [], reviewedIds, filters), [data, reviewedIds, filters]);
  const order = useMemo(() => visible.map(example => example.id), [visible]);

  const select = useCallback((id: string | undefined) => {
    if (!id) return;
    setInteracted(true);
    setSelectedId(id); setFinished(false); setQueueOpen(false);
  }, []);

  // J e K trocam de exemplo; as demais teclas pertencem ao painel de revisão.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const action = shortcutFor({ key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, typing: isTypingTarget(event.target) });
      if (action !== 'next' && action !== 'previous') return;
      event.preventDefault();
      select(neighborId(order, selectedId, action === 'next' ? 1 : -1));
    }
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); };
  }, [order, selectedId, select]);

  if (error) return <Shell>
    <div role="alert" className="grid justify-items-start gap-3">
      <p className="text-sm text-muted-foreground">{error}</p>
      <Button variant="outline" onClick={() => { setError(''); setData(null); setAttempt(count => count + 1); }}>Tentar novamente</Button>
    </div></Shell>;

  if (!data) return <Shell>
    <div role="status" aria-label="Carregando exemplos" className="grid gap-5">
      <Skeleton className="h-10 w-full" />
      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="hidden gap-2 lg:grid">{[0, 1, 2, 3, 4].map(row => <Skeleton key={row} className="h-11" />)}</div>
        <div className="grid gap-4"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-24" /><Skeleton className="h-64" /></div>
      </div>
    </div></Shell>;

  if (!data.examples.length) return <Shell>
    <p className="text-sm text-muted-foreground">Não há exemplos para revisar no momento.</p></Shell>;

  const selected = data.examples.find(example => example.id === selectedId) ?? data.examples[0];
  const existing: SavedReview | undefined = reviews.get(selected.id);
  const position = order.indexOf(selected.id);
  const breakdown = progressBreakdown(progress);
  const previousId = neighborId(order, selected.id, -1);
  const nextId = neighborId(order, selected.id, 1);

  function onSaved(review: SavedReview) {
    const nextReviews = [...(data?.reviews ?? []).filter(item => item.exampleId !== review.exampleId), review];
    const done = new Set(nextReviews.map(item => item.exampleId));
    setData(prev => prev ? { ...prev, reviews: nextReviews } : prev);
    setNotice(`Salvo: ${exampleTitle(selected)}.`);
    // Primeiro o próximo pendente da fila filtrada; sem ele, de qualquer exemplo.
    const next = nextPendingId(order, done, selected.id)
      ?? nextPendingId(data?.examples.map(example => example.id) ?? [], done, selected.id);
    if (next) select(next); else { setFinished(true); setSelectedId(selected.id); }
  }

  const queue = <QueueList examples={visible} reviews={reviews} selectedId={selected.id} filters={filters}
    onFilters={setFilters} onSelect={select} />;
  const statusTabs = [
    { value: 'pending', label: 'Pendentes', count: progress.pending },
    { value: 'done', label: 'Revisados', count: progress.reviewed },
    { value: 'all', label: 'Todos', count: progress.total },
  ] as const;

  return <Shell menu>
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="Filtrar por status" className={sectionTabRow}>
        {statusTabs.map(item => <button key={item.value} type="button" aria-pressed={filters.status === item.value}
          onClick={() => { setFilters({ ...filters, status: item.value }); }} className={sectionTab(filters.status === item.value, 'gap-1.5')}>
          {item.label}<span className="font-mono text-[12px] font-normal text-muted-foreground">{item.count}</span></button>)}
      </div>
      <div className="flex flex-wrap items-center gap-1 -ml-2.5">
        <FilterMenu quiet icon={<FunnelIcon aria-hidden="true" />} label="Tarefa" value={filters.task} options={taskOptions}
          onChange={value => { setFilters({ ...filters, task: value as QueueFilters['task'] }); }} />
      </div>
    </div>

    <section aria-label="Progresso" className="grid gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-[15px]"><span className="font-mono text-[13.5px]">{progress.reviewed} de {progress.total}</span> exemplos revisados
          {progress.done && ' · Tudo revisado'}</p>
        <p className="text-[13px] text-muted-foreground">{breakdown ? `${breakdown} · ` : ''}Revisando como {data.reviewer.name}</p>
      </div>
      <div role="progressbar" aria-label="Exemplos revisados" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.reviewed}
        aria-valuetext={`${progress.reviewed} de ${progress.total} revisados`} className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${progress.percent}%` }} />
      </div>
      <p role="status" className="min-h-4 text-xs text-muted-foreground">{notice}</p>
    </section>

    <div className="grid items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)]">
      <aside aria-label="Fila de exemplos" className="hidden lg:sticky lg:top-4 lg:block">{queue}</aside>

      <div className="grid min-w-0 gap-5">
        <nav aria-label="Navegar entre exemplos" className="flex items-center gap-2">
          <Button type="button" variant="outline" className="lg:hidden" onClick={() => { setQueueOpen(true); }}>
            <ListChecksIcon aria-hidden="true" />Fila</Button>
          <p className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">
            {position >= 0 ? `Exemplo ${position + 1} de ${order.length}${order.length !== progress.total ? ' neste filtro' : ''}` : 'Fora do filtro atual'}</p>
          <Hint label="Exemplo anterior (K)"><Button type="button" variant="ghost" size="icon" className="text-muted-foreground" aria-label="Exemplo anterior" aria-keyshortcuts="K"
            disabled={!previousId || previousId === selected.id} onClick={() => { select(previousId); }}><CaretLeftIcon aria-hidden="true" /></Button></Hint>
          <Hint label="Próximo exemplo (J)"><Button type="button" variant="ghost" size="icon" className="text-muted-foreground" aria-label="Próximo exemplo" aria-keyshortcuts="J"
            disabled={!nextId || nextId === selected.id} onClick={() => { select(nextId); }}><CaretRightIcon aria-hidden="true" /></Button></Hint>
        </nav>

        {finished ? <div className="grid justify-items-start gap-3 py-4">
          <h2 className="text-[22px] tracking-[-0.015em]">Tudo revisado</h2>
          <p className="max-w-prose text-sm text-muted-foreground">
            Você revisou os {progress.total} exemplos{breakdown ? `: ${breakdown}` : ''}. Baixe o dataset corrigido ou volte para rever algum exemplo.</p>
          <div className="flex flex-wrap gap-2">
            <ExportLink />
            <Button variant="outline" onClick={() => { setFilters({ task: 'all', status: 'all' }); select(data.examples[0]?.id); }}>Rever exemplos</Button>
          </div>
        </div> : <ReviewPanel key={`${selected.id}:${existing?.version ?? 0}`} example={selected} existing={existing}
          drafts={drafts} focusOnMount={interacted} onSaved={onSaved} />}
      </div>
    </div>

    <Sheet open={queueOpen} onOpenChange={setQueueOpen}>
      <SheetContent side="bottom" className="max-h-[85dvh] gap-3 overflow-y-auto p-4 lg:hidden">
        <SheetHeader className="p-0">
          <SheetTitle className="text-[17px] font-normal">Fila de exemplos</SheetTitle>
          <SheetDescription className="text-[13px]">{progress.pending} pendentes de {progress.total}.</SheetDescription>
        </SheetHeader>
        {queue}
      </SheetContent>
    </Sheet>
  </Shell>;
}
