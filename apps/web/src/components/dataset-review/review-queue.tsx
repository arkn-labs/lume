'use client';

import { CheckIcon, CircleIcon, PencilSimpleLineIcon, XIcon } from '@/components/ui/icons';
import type { StatusTone } from '@/components/canvas/canvas-controls';
import { cn } from '@/lib/utils';
import { verdictLabels, type DatasetExample, type SavedReview } from '@/lib/dataset-review/contracts';
import { exampleTitle, taskLabels, type QueueFilters } from '@/lib/dataset-review/queue';

type Verdict = SavedReview['verdict'] | undefined;

/** A cor de cada veredito: verde aprovado, âmbar corrigido, vermelho reprovado. */
export const verdictTones: Record<SavedReview['verdict'], StatusTone> = {
  approved: 'success', approved_with_corrections: 'warning', rejected: 'danger',
};

const markColors: Record<SavedReview['verdict'], string> = {
  approved: 'text-success-ink', approved_with_corrections: 'text-warning-ink', rejected: 'text-destructive',
};

/** O estado de um exemplo em palavras (para leitores de tela) e em um ícone na cor do veredito. */
export function StatusMark({ verdict }: { verdict: Verdict }) {
  const Icon = !verdict ? CircleIcon : verdict === 'approved' ? CheckIcon : verdict === 'rejected' ? XIcon : PencilSimpleLineIcon;
  return <>
    <Icon aria-hidden="true" className={cn('size-4 shrink-0', verdict ? markColors[verdict] : 'text-subtle-foreground')} />
    <span className="sr-only">{verdict ? verdictLabels[verdict] : 'Pendente'}</span>
  </>;
}

/** A fila filtrada; o status e a tarefa se escolhem nas abas e no filtro acima dela. */
export function QueueList({ examples, reviews, selectedId, filters, onFilters, onSelect }: {
  examples: readonly DatasetExample[];
  reviews: ReadonlyMap<string, SavedReview>;
  selectedId: string;
  filters: QueueFilters;
  onFilters: (next: QueueFilters) => void;
  onSelect: (id: string) => void;
}) {
  return <div className="grid min-w-0 gap-3">
    <div role="list" aria-label="Exemplos" className="-mx-1 flex max-h-[55dvh] min-h-24 flex-col gap-0.5 overflow-y-auto px-1">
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
