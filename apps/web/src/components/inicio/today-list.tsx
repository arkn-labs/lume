'use client';

import type { ReactNode } from 'react';
import { CalendarBlankIcon, FolderIcon, SquareIcon, WalletIcon } from '@/components/ui/icons';
import { StatusText } from '@/components/canvas/canvas-controls';
import { CanvasRow } from '@/components/canvas/canvas-page';
import type { AgendaActivity } from '@/lib/capabilities/agenda';
import type { TodayItem, TodayKind } from './today';
import { calendarHref } from '@k5/contracts/office-routes';

const VISIBLE_ROWS = 8;

const icons: Record<Exclude<TodayKind, 'task'>, ReactNode> = {
  meeting: <CalendarBlankIcon />,
  fee: <WalletIcon />,
  'case-task': <FolderIcon />,
};

/** The task's lead: an empty square that completes it, drawn like the prototype's task icon. */
function TaskCheck({ title, onCheck }: { title: string; onCheck: () => void }) {
  return (
    <label className="relative -m-2 flex size-8 cursor-pointer items-center justify-center text-muted-foreground transition-colors duration-150 ease-(--ease) hover:text-foreground">
      <input type="checkbox" aria-label={`Concluir ${title}`} checked={false} onChange={onCheck}
        className="peer absolute inset-0 m-0 cursor-pointer appearance-none rounded-md outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2" />
      <SquareIcon aria-hidden="true" className="size-4" />
    </label>
  );
}

function Rows({ items, onComplete, onCompleteCaseTask }: { items: TodayItem[]; onComplete: (task: AgendaActivity) => void; onCompleteCaseTask: (task: { id: string; caseId: string }) => void }) {
  return items.map((item) => (
    <CanvasRow key={item.key} title={item.title} detail={item.detail} href={item.href}
      {...(item.activity
        ? { control: <TaskCheck title={item.title} onCheck={() => onComplete(item.activity!)} /> }
        : item.caseTask ? { control: <TaskCheck title={item.title} onCheck={() => onCompleteCaseTask(item.caseTask!)} /> }
        : { icon: icons[item.kind as Exclude<TodayKind, 'task'>] })}
      meta={<time dateTime={item.dateTime}>{item.urgent && <span className="sr-only">{item.urgent}, </span>}<StatusText tone={item.urgent ? 'danger' : 'warning'}>{item.urgent ? `Venceu em ${item.when}` : item.when.charAt(0).toUpperCase() + item.when.slice(1)}</StatusText></time>} />
  ));
}

/**
 * The Hoje list: what needs the person today, from the agenda, the cases and the fees. The courts'
 * publications have their own section beside it (`TodayPublications`).
 * What is late comes first and says so in red; the rest follows in the order the day brings it.
 */
export function TodayList({ items, loading, failed, hasMeetings, onComplete, onCompleteCaseTask, onRetry }: {
  items: TodayItem[]; loading: boolean; failed: boolean; hasMeetings: boolean;
  onComplete: (task: AgendaActivity) => void; onCompleteCaseTask: (task: { id: string; caseId: string }) => void; onRetry: () => void;
}) {
  const ordered = [...items.filter((item) => item.urgent), ...items.filter((item) => !item.urgent)];
  const visible = ordered.slice(0, VISIBLE_ROWS);
  const hidden = ordered.length - visible.length;
  return (
    <div aria-busy={loading} className="flex flex-col md:gap-0.5">
      {loading && !items.length ? <p role="status" className="py-3 text-sm text-muted-foreground">Carregando o que é para hoje…</p> : <>
        <Rows items={visible} onComplete={onComplete} onCompleteCaseTask={onCompleteCaseTask} />
        {hidden > 0 && <CanvasRow href={calendarHref('tasks')} title={`Mais ${hidden} em Tarefas`} className="text-muted-foreground" />}
        {!items.length && !failed && !hasMeetings && <p className="py-3 text-sm text-muted-foreground">Nada para hoje.</p>}
      </>}
      {failed && (
        <p role="alert" className="flex flex-wrap items-baseline gap-x-2 py-3 text-sm text-muted-foreground">
          {items.length ? 'Não foi possível carregar tudo de hoje.' : 'Não foi possível carregar o dia.'}
          <button type="button" onClick={onRetry} className="rounded-sm text-foreground underline underline-offset-4 outline-ring focus-visible:outline-2 focus-visible:outline-offset-2">Tentar novamente</button>
        </p>
      )}
    </div>
  );
}
