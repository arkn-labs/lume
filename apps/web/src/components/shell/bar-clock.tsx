'use client';

import { useNow } from '@/components/inicio/use-minute';

const dayFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });
const timeFormat = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const fullFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeStyle: 'short' });

/** The person's date and time at the bar's end, in their own zone; empty until the browser answers. */
export function BarClock() {
  const now = useNow();
  return (
    <time dateTime={now?.toISOString()} title={now ? fullFormat.format(now) : undefined}
      className="flex h-full flex-none items-center gap-2 pr-5 pl-2 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
      {now && <>
        <span className="max-lg:hidden">{dayFormat.format(now).replace(/\./g, '')}</span>
        <span aria-hidden="true" className="max-lg:hidden">·</span>
        <span className="font-mono text-[12.5px] text-foreground">{timeFormat.format(now)}</span>
      </>}
    </time>
  );
}
