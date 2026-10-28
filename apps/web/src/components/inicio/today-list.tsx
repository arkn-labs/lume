'use client';

import type { ReactNode } from 'react';
import { CalendarBlankIcon, CheckSquareIcon, FolderIcon, WalletIcon } from '@/components/ui/icons';
import { CanvasRow } from '@/components/canvas/canvas-page';
import type { AgendaActivity } from '@/lib/capabilities/agenda';
import type { TodayItem, TodayKind } from './today';
import { calendarHref } from '@/lib/office-routes';

const VISIBLE_ROWS = 8;

const icons: Record<Exclude<TodayKind, 'task'>, ReactNode> = {
  meeting: <CalendarBlankIcon />,
  fee: <WalletIcon />,
  'case-task': <FolderIcon />,
};

/** The task's lead: an empty square that completes it, drawn like the prototype's task icon. */
function TaskCheck({ task, checked, disabled, onComplete }: { task: AgendaActivity; checked: boolean; disabled: boolean; onComplete: (task: AgendaActivity) => void }) {
  return (
    <label className="relative -m-2 flex size-8 cursor-pointer items-center justify-center text-muted-foreground transition-colors duration-150 ease-(--ease) hover:text-foreground has-disabled:cursor-default max-md:after:absolute max-md:after:-inset-1.5">
      <input type="checkbox" aria-label={`Concluir ${task.title}`} checked={checked} disabled={disabled} onChange={() => onComplete(task)}
        className="peer absolute inset-0 m-0 cursor-pointer appearance-none rounded-md outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:cursor-default" />
      <CheckSquareIcon aria-hidden="true" className="size-4 [&>path]:opacity-0 [&>path]:transition-opacity peer-checked:[&>path]:opacity-100 peer-hover:[&>path]:opacity-60" />
    </label>
  );
}

function Rows({ items, busy, onComplete }: { items: TodayItem[]; busy: string | null; onComplete: (task: AgendaActivity) => void }) {
  return items.map((item) => (
    <CanvasRow key={item.key} title={item.title} detail={item.detail} urgent={Boolean(item.urgent)} href={item.href}
      {...(item.activity
        ? { control: <TaskCheck task={item.activity} checked={busy === item.activity.id} disabled={busy !== null} onComplete={onComplete} /> }
        : { icon: icons[item.kind as Exclude<TodayKind, 'task'>] })}
      meta={<time dateTime={item.dateTime}>{item.urgent && <span className="sr-only">{item.urgent}, </span>}{item.when}</time>} />
  ));
}

/**
 * The Hoje list: what needs the person today, from the agenda, the cases and the fees. The courts'
 * publications have their own section beside it (`TodayPublications`).
 * What is late leads under its own label; the rest follows in the order the day brings it.
 */
export function TodayList({ items, loading, failed, busy, onComplete, onRetry }: {
  items: TodayItem[]; loading: boolean; failed: boolean; busy: string | null;
  onComplete: (task: AgendaActivity) => void; onRetry: () => void;
}) {
  const late = items.filter((item) => item.urgent);
  const rest = items.filter((item) => !late.includes(item));
  const visibleLate = late.slice(0, VISIBLE_ROWS);
  const visibleRest = rest.slice(0, Math.max(0, VISIBLE_ROWS - visibleLate.length));
  const hidden = items.length - visibleLate.length - visibleRest.length;
  const label = 'px-2 pt-1 pb-0.5 text-xs font-medium text-muted-foreground';
  return (
    <div aria-busy={loading} className="flex flex-col md:gap-0.5">
      {loading && !items.length ? <p role="status" className="py-3 text-sm text-muted-foreground">Carregando o que é para hoje…</p> : <>
        {visibleLate.length > 0 && <>
          <p className={label}>Atrasados</p>
          <Rows items={visibleLate} busy={busy} onComplete={onComplete} />
          {visibleRest.length > 0 && <p className={`${label} pt-3`}>Hoje</p>}
        </>}
        <Rows items={visibleRest} busy={busy} onComplete={onComplete} />
        {hidden > 0 && <CanvasRow href={calendarHref('tasks')} title={`Mais ${hidden} no Calendário`} className="text-muted-foreground" />}
        {!items.length && !failed && <p className="py-3 text-sm text-muted-foreground">Nada para hoje. Nenhuma tarefa, reunião ou parcela pendente.</p>}
      </>}
      {failed && (
        <p role="alert" className="flex flex-wrap items-baseline gap-x-2 py-3 text-sm text-muted-foreground">
          {items.length ? 'Parte do dia não carregou.' : 'Não foi possível carregar o dia.'}
          <button type="button" onClick={onRetry} className="rounded-sm text-foreground underline underline-offset-4 outline-ring focus-visible:outline-2 focus-visible:outline-offset-2">Tentar novamente</button>
        </p>
      )}
    </div>
  );
}
