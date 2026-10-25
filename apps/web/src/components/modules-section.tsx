'use client';

import { useState } from 'react';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import { CanvasSection } from '@/components/canvas/canvas-page';
import { DataTable, Pill, type DataColumn } from '@/components/canvas/canvas-controls';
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
 * Plano → Módulos extras: the modules sold apart from the plan, each bought one month at a time,
 * with no subscription. A month bought early starts when the months already bought end.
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

  const columns: DataColumn<ModuleOffer>[] = [
    { header: 'Módulo', width: 'minmax(0, 1fr)', strong: true, cell: item => <span className="inline-flex items-center gap-2">{item.label}{item.open && <Pill tone="accent">Ativo</Pill>}</span>, sub: status },
    { header: 'Por mês', width: '112px', align: 'end', mono: true, cell: item => money(item.priceCents) },
    { header: 'Ações', width: '150px', align: 'end', interactive: true, cell: item => configured && planActive
      ? <Button variant="outline" className="h-11 gap-2 md:h-8" disabled={pending !== null} onClick={() => void buy(item.module)}
          aria-label={`${item.open || item.waitingPlan ? 'Adicionar um mês de' : 'Contratar um mês de'} ${item.label}`}>
          {pending === item.module && <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {pending === item.module ? 'Abrindo…' : item.open || item.waitingPlan ? 'Adicionar mês' : 'Contratar mês'}
        </Button>
      : null },
  ];

  return (
    <CanvasSection title="Módulos extras" label="Módulos extras">
      <div id="modulos" className="flex flex-col gap-3 scroll-mt-6">
        <p className="text-[13.5px] text-muted-foreground">
          Módulos que não fazem parte do Plano Lume. Cada pagamento libera um mês do módulo, sem assinatura nem renovação automática, e funciona enquanto o plano estiver em dia. Os dados ficam guardados quando o mês acaba.
        </p>
        {configured && !planActive && <p className="text-[13.5px]">Pague um mês do plano para contratar módulos extras.</p>}
        <DataTable label="Módulos extras" columns={columns} rows={modules} rowKey={item => item.module} tall empty="Nenhum módulo extra disponível." />
        {error && <p role="alert" className="flex items-center gap-2 text-[13px] text-destructive"><CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />{error}</p>}
      </div>
    </CanvasSection>
  );
}
