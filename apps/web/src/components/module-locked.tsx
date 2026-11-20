import Link from 'next/link';
import { CanvasHeader, CanvasPage } from '@/components/canvas/canvas-page';
import { CanvasMeta } from '@/components/shell/shell-context';
import { Button } from '@/components/ui/button';
import type { ModuleAccess } from '@/lib/billing/modules';
import { PLAN_NAME } from '@/lib/billing/plan-copy';

const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const day = (value: string) => new Date(value).toLocaleDateString('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });

/** What an extra module shows while the office does not have it: what it is and where to buy a month. */
export function ModuleLocked({ access, priceCents }: { access: ModuleAccess; priceCents: number | null }) {
  return (
    <CanvasPage>
      <CanvasMeta title={access.label} subject={{ kind: 'module', slug: access.module, title: access.label }} />
      <CanvasHeader eyebrow="Módulo extra" title={access.label} />
      <section aria-label="Contratar módulo" className="flex max-w-[560px] flex-col gap-4 text-[15px] leading-relaxed">
        {access.waitingPlan && access.until
          ? <p>O mês de {access.label} já está pago até {day(access.until)}, mas os módulos extras só funcionam com o {PLAN_NAME} em dia. Pague um mês do plano para voltar a usar.</p>
          : <p>{access.label} não faz parte do {PLAN_NAME}. Contrate um mês{priceCents ? ` por ${money(priceCents)}` : ''} na página Plano, sem assinatura nem renovação automática. Os dados do módulo continuam guardados enquanto ele estiver fechado.</p>}
        <Button asChild className="self-start"><Link href="/app/billing#modulos">{access.waitingPlan ? 'Abrir Plano' : 'Contratar em Plano'}</Link></Button>
      </section>
    </CanvasPage>
  );
}
