'use client';

import { useState } from 'react';
import { CircleNotchIcon, WarningCircleIcon } from '@/components/ui/icons';
import { StatusText } from '@/components/canvas/canvas-controls';
import type { ModuleAccess } from '@/lib/billing/modules';

const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const shortDay = (value: string) => new Date(value).toLocaleDateString('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });

export type ModuleOffer = ModuleAccess & { priceCents: number };

function Status({ item }: { item: ModuleOffer }) {
  if (item.open && item.until) return <StatusText tone="success">{item.source === 'grant' ? 'Cortesia até' : 'Ativo até'} {shortDay(item.until)}</StatusText>;
  if (item.waitingPlan && item.until) return <StatusText tone="warning">Pago até {shortDay(item.until)}, aguardando o plano em dia</StatusText>;
  return null;
}

/**
 * Plano → Módulos extras: the modules sold apart from the plan, each with its state and the action. Each
 * is bought one month at a time, with no subscription; a month bought early starts when the months
 * already bought end.
 */
export function ModulesSection({ modules, planActive, configured }: { modules: ModuleOffer[]; planActive: boolean; configured: boolean }) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function buy(module: string) {
    setPending(module);
    setError('');
    try {
      const response = await fetch('/api/billing/module', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ module }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || typeof body.url !== 'string') throw new Error(body.error ?? 'Não foi possível abrir o pagamento.');
      window.location.assign(body.url);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível abrir o pagamento.');
      setPending(null);
    }
  }

  return (
    <section id="modulos" aria-label="Módulos extras" className="flex scroll-mt-6 flex-col gap-[18px]">
      <div className="flex flex-col gap-1.5">
        <h2 className="font-heading text-[20px] tracking-[-0.015em]">Módulos extras</h2>
        <p className="max-w-[60ch] text-[13.5px] leading-[1.45] text-pretty text-muted-foreground">Cada pagamento libera um mês do módulo, sem renovação automática, enquanto o plano estiver em dia. Os dados ficam guardados quando o mês acaba.</p>
        {configured && !planActive && <p className="text-[13.5px]">Pague um mês do plano para contratar módulos extras.</p>}
      </div>
      {modules.length ? (
        <ul className="flex flex-col">
          {modules.map(item => {
            const more = item.open || item.waitingPlan;
            return (
              <li key={item.module} className="flex min-h-[54px] items-center gap-3 py-1.5">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[14.5px] leading-[1.3] font-medium">{item.label}</span>
                  <span className="text-[13px] leading-[1.35] text-muted-foreground tabular-nums"><Status item={item} />{more && ', '}{money(item.priceCents)} por mês</span>
                </span>
                {configured && planActive && (
                  <button type="button" disabled={pending !== null} onClick={() => void buy(item.module)} aria-label={`${more ? 'Adicionar um mês de' : 'Contratar um mês de'} ${item.label}`}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-sm text-[13.5px] font-medium whitespace-nowrap underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:min-h-8">
                    {pending === item.module && <CircleNotchIcon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                    {pending === item.module ? 'Abrindo…' : more ? 'Adicionar mês' : 'Contratar mês'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : <p className="text-[13.5px] text-muted-foreground">Nenhum módulo extra disponível.</p>}
      {error && <p role="alert" className="flex items-center gap-2 text-[13px] text-destructive"><WarningCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />{error}</p>}
    </section>
  );
}
