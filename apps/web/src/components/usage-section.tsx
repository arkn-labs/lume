'use client';

import { useState } from 'react';
import { CircleNotchIcon, WarningCircleIcon } from '@/components/ui/icons';
import { CanvasSection } from '@/components/canvas/canvas-page';
import { UsageMeter } from '@/components/usage-meter';
import { Button } from '@/components/ui/button';
import type { UsageMeter as Meter } from '@/lib/billing/usage';
import type { ExtraUsagePercent } from '@/lib/billing/usage-pricing';

const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export type ExtraUsageOption = { percent: ExtraUsagePercent; priceCents: number };

/** The office's usage on the Plano page: the meter and the extra usage to buy, as shares of the monthly limit. */
export function UsageSection({ meter, options, configured }: { meter: Meter; options: ExtraUsageOption[]; configured: boolean }) {
  const [pending, setPending] = useState<ExtraUsagePercent | null>(null);
  const [error, setError] = useState('');

  async function buy(percent: ExtraUsagePercent) {
    setPending(percent);
    setError('');
    try {
      const response = await fetch('/api/billing/extra-usage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ percent }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || typeof body.url !== 'string') throw new Error(body.error ?? 'Não foi possível abrir o pagamento.');
      window.location.assign(body.url);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível abrir o pagamento.');
      setPending(null);
    }
  }

  return (
    <CanvasSection title={meter.kind === 'plan' ? 'Uso do mês' : 'Uso inicial'} label="Uso">
      <UsageMeter meter={meter} />
      {configured && !meter.exempt && (
        <div className="flex flex-col gap-2">
          <p className="text-[13.5px] font-medium">Uso extra</p>
          <div role="group" aria-label="Comprar uso extra" className="flex flex-wrap gap-2">
            {options.map(({ percent, priceCents }) => (
              <Button key={percent} variant="outline" className="gap-2" disabled={pending !== null} onClick={() => void buy(percent)}>
                +{percent}% do limite
                <span className="text-[12.5px] text-muted-foreground tabular-nums">{pending === percent ? <CircleNotchIcon className="size-3.5 animate-spin motion-reduce:animate-none" aria-label="Abrindo pagamento" /> : money(priceCents)}</span>
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {meter.kind === 'plan' ? 'O uso extra soma ao limite deste mês do plano e vale até a renovação.' : 'O uso extra soma ao uso inicial e vale até você assinar o plano.'}
          </p>
          {error && <p role="alert" className="flex items-center gap-2 text-[13px] text-destructive"><WarningCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />{error}</p>}
        </div>
      )}
    </CanvasSection>
  );
}
