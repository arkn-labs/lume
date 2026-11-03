'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { useNewRequest } from '@/components/shell/office-sidebar';
import { cn } from '@/lib/utils';
import { MarkedText } from './marked-text';

/** Puts the roteiro in the composer, or an example of a request, without sending: the person completes it. */
export function StartRequest({ id }: { id: string }) {
  const start = useNewRequest();
  return <Button type="button" className="h-10 px-[18px] max-md:h-11 max-md:w-full" onClick={() => start(`$${id} `)}>Começar pedido</Button>;
}

export function UseExample({ id, text }: { id: string; text: string }) {
  const start = useNewRequest();
  return <button type="button" aria-label={`Usar: ${text}`} onClick={() => start(`$${id} ${text}`)}
    className="min-h-7 shrink-0 rounded-sm px-0.5 text-[13px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11">Usar</button>;
}

export type PickerItem = { name: string; rows: { tone: StatusTone; label: string | null; text: string }[] };

function Criteria({ item }: { item: PickerItem }) {
  return <div className="flex flex-col gap-[18px]">
    {item.rows.map((row) => <div key={row.label ?? row.text} className="flex flex-col gap-0.5 text-[15px] leading-[1.5]">
      {row.label && <StatusText tone={row.tone} className="text-[13.5px]">{row.label}</StatusText>}
      <p><MarkedText text={row.text} /></p>
    </div>)}
  </div>;
}

/** A list of points and what each one means. On a computer the answer sits beside the list; on a phone, under the point chosen. */
export function PointPicker({ items, initial = 0, label }: { items: readonly PickerItem[]; initial?: number; label: string }) {
  const [chosen, setChosen] = useState(Math.min(initial, items.length - 1));
  return <div className="grid gap-8 md:grid-cols-[210px_minmax(0,1fr)]">
    <div role="group" aria-label={label} className="flex flex-col gap-0.5 md:-ml-3">
      {items.map((item, index) => <div key={item.name}>
        <button type="button" aria-pressed={index === chosen} onClick={() => setChosen(index)}
          className={cn('flex min-h-[34px] w-full items-center rounded-[12px] px-3 py-1 text-left text-sm leading-[1.3] outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11',
            index === chosen ? 'bg-selected font-medium text-foreground' : 'text-muted-foreground hover:bg-accent')}>
          {item.name}
        </button>
        {index === chosen && <div className="px-3 pt-2.5 pb-3.5 md:hidden"><Criteria item={item} /></div>}
      </div>)}
    </div>
    <div aria-live="polite" className="pt-1.5 max-md:hidden"><Criteria item={items[chosen]!} /></div>
  </div>;
}
