'use client';

import { useState } from 'react';
import { CircleNotchIcon, WarningCircleIcon } from '@/components/ui/icons';
import { Pill } from '@/components/canvas/canvas-controls';
import { Button } from '@/components/ui/button';
import type { ModuleAccess } from '@/lib/billing/modules';

const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const shortDay = (value: string) => new Date(value).toLocaleDateString('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });

export type ModuleOffer = ModuleAccess & { priceCents: number };

function status(item: ModuleOffer) {
  if (item.open && item.until) return item.source === 'grant' ? `Cortesia até ${shortDay(item.until)}` : `Ativo até ${shortDay(item.until)}`;
  if (item.waitingPlan && item.until) return `Pago até ${shortDay(item.until)}, aguardando o plano em dia`;
  return 'Não contratado';
}

/**
 * Plano → Módulos extras, the paper panel of the landing's plans block: the modules sold apart from
 * the plan as a list of facts, each with its state, its price and the action. Each is bought one month
 * at a time, with no subscription; a month bought early starts when the months already bought end.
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
    <section id="modulos" aria-labelledby="modulos-title" className="flex scroll-mt-6 flex-col rounded-xl bg-card p-5 sm:p-8">
      <h2 id="modulos-title" className="text-[17px] tracking-[-0.01em]">Módulos extras</h2>
      <p className="mt-2 max-w-[52ch] text-[15px] leading-relaxed text-pretty text-muted-foreground">
        Módulos que não fazem parte do Plano Lume. Cada pagamento libera um mês do módulo, sem assinatura nem renovação automática, e funciona enquanto o plano estiver em dia. Os dados ficam guardados quando o mês acaba.
      </p>
      {configured && !planActive && <p className="mt-3 text-[15px]">Pague um mês do plano para contratar módulos extras.</p>}
      {modules.length ? (
        <dl className="mt-6 border-t border-line">
          {modules.map(item => {
            const more = item.open || item.waitingPlan;
            return (
              <div key={item.module} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line py-3.5">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <dt className="flex items-center gap-2 text-[15px]">{item.label}{item.open && <Pill tone="accent">Ativo</Pill>}</dt>
                  <dd className="text-[13px] text-muted-foreground">{status(item)}</dd>
                </div>
                <dd className="flex items-center gap-3">
                  <span className="text-[15px] tabular-nums">{money(item.priceCents)}<span className="ml-1 text-[13px] text-muted-foreground">por mês</span></span>
                  {configured && planActive && (
                    <Button variant="outline" disabled={pending !== null} onClick={() => void buy(item.module)}
                      aria-label={`${more ? 'Adicionar um mês de' : 'Contratar um mês de'} ${item.label}`}>
                      {pending === item.module && <CircleNotchIcon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                      {pending === item.module ? 'Abrindo…' : more ? 'Adicionar mês' : 'Contratar mês'}
                    </Button>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : <p className="mt-6 text-[15px] text-muted-foreground">Nenhum módulo extra disponível.</p>}
      {error && <p role="alert" className="mt-3 flex items-center gap-2 text-[13px] text-destructive"><WarningCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />{error}</p>}
    </section>
  );
}
