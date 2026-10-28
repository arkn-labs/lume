'use client';

import { CheckIcon, CircleIcon, PencilSimpleLineIcon, XIcon } from '@/components/ui/icons';
import { Chip } from '@/components/canvas/canvas-controls';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { datasetTasks, verdictLabels, type DatasetExample, type SavedReview } from '@/lib/dataset-review/contracts';
import { exampleTitle, taskLabels, type QueueFilters } from '@/lib/dataset-review/queue';

type Verdict = SavedReview['verdict'] | undefined;

/** O estado de um exemplo em palavras (para leitores de tela) e em um ícone discreto. */
export function StatusMark({ verdict }: { verdict: Verdict }) {
  const Icon = !verdict ? CircleIcon : verdict === 'approved' ? CheckIcon : verdict === 'rejected' ? XIcon : PencilSimpleLineIcon;
  return <>
    <Icon aria-hidden="true" className={cn('size-4 shrink-0', !verdict && 'text-subtle-foreground')} />
    <span className="sr-only">{verdict ? verdictLabels[verdict] : 'Pendente'}</span>
  </>;
}

export function QueueList({ examples, reviews, selectedId, filters, counts, onFilters, onSelect }: {
  examples: readonly DatasetExample[];
  reviews: ReadonlyMap<string, SavedReview>;
  selectedId: string;
  filters: QueueFilters;
  counts: { all: number; pending: number; done: number };
  onFilters: (next: QueueFilters) => void;
  onSelect: (id: string) => void;
}) {
  const statusChips = [
    { value: 'pending', label: `Pendentes ${counts.pending}` },
    { value: 'done', label: `Revisados ${counts.done}` },
    { value: 'all', label: `Todos ${counts.all}` },
  ] as const;
  return <div className="grid min-w-0 gap-3">
    <div className="flex gap-2 overflow-x-auto pb-0.5" role="group" aria-label="Filtrar por status">
      {statusChips.map(chip => <Chip key={chip.value} pressed={filters.status === chip.value}
        onClick={() => onFilters({ ...filters, status: chip.value })}>{chip.label}</Chip>)}
    </div>
    <Select value={filters.task} onValueChange={value => onFilters({ ...filters, task: value as QueueFilters['task'] })}>
      <SelectTrigger aria-label="Filtrar por tarefa" className="w-full"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Todas as tarefas</SelectItem>
        {datasetTasks.map(task => <SelectItem key={task} value={task}>{taskLabels[task]}</SelectItem>)}
      </SelectContent>
    </Select>
    <div role="list" aria-label="Exemplos" className="-mx-1 flex max-h-[calc(100dvh-20rem)] min-h-24 flex-col gap-0.5 overflow-y-auto px-1 max-md:max-h-[55dvh]">
      {examples.map(example => {
        const current = example.id === selectedId;
        return <button key={example.id} type="button" role="listitem" aria-current={current ? 'true' : undefined}
          onClick={() => onSelect(example.id)}
          className={cn('flex min-h-11 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors duration-150 ease-(--ease) focus-visible:outline-2 focus-visible:outline-ring',
            current ? 'bg-selected' : 'hover:bg-accent')}>
          <span className="flex shrink-0 text-muted-foreground"><StatusMark verdict={reviews.get(example.id)?.verdict} /></span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className={cn('truncate text-[13.5px]', current && 'font-medium')}>{exampleTitle(example)}</span>
            <span className="truncate text-xs text-muted-foreground">{taskLabels[example.task]}</span>
          </span>
          <span className="shrink-0 font-mono text-[11.5px] text-subtle-foreground">{example.id}</span>
        </button>;
      })}
      {!examples.length && <p className="px-2.5 py-3 text-[13px] text-muted-foreground">Nenhum exemplo neste filtro.</p>}
    </div>
    {!examples.length && (filters.status !== 'all' || filters.task !== 'all') &&
      <button type="button" onClick={() => onFilters({ task: 'all', status: 'all' })}
        className="justify-self-start rounded-full px-2.5 py-1 text-[13px] underline underline-offset-4 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
        Limpar filtros</button>}
  </div>;
}
