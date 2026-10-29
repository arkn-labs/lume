'use client';

import { useState } from 'react';
import { ArrowUpRightIcon, CheckIcon, CircleNotchIcon, WarningCircleIcon } from '@/components/ui/icons';
import { DataTable, type DataColumn } from '@/components/canvas/canvas-controls';
import { CanvasHeader, CanvasPage, CanvasSection } from '@/components/canvas/canvas-page';
import { CanvasMeta } from '@/components/shell/shell-context';
import { Button } from '@/components/ui/button';
import { appNavigation } from '@/lib/navigation';
import { PLAN_INCLUDES, PLAN_NAME } from '@/lib/billing/plan-copy';
import type { BillingCheckoutRow } from '@/lib/billing/office-billing';
import type { UsageMeter } from '@/lib/billing/usage';
import { UsageSection, type ExtraUsageOption } from '@/components/usage-section';
import { ModulesSection, type ModuleOffer } from '@/components/modules-section';

type Overview = { configured: boolean; price: number; paidUntil: string | null; active: boolean; checkouts: BillingCheckoutRow[] };

const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const longDay = (value: string) => new Date(value).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
const shortDay = (value: string) => new Date(value).toLocaleDateString('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });
const moduleNames = Object.fromEntries(appNavigation.map(item => [item.slug, item.label])) as Record<string, string>;
const statuses: Record<BillingCheckoutRow['status'], string> = {
  PENDING: 'Aguardando pagamento', PAID: 'Pago', EXPIRED: 'Expirado', CANCELLED: 'Cancelado', REFUNDED: 'Reembolsado',
};

const paymentColumns: DataColumn<BillingCheckoutRow>[] = [
  { header: 'Data', width: '96px', mono: true, cell: checkout => shortDay(checkout.paidAt ?? checkout.createdAt) },
  { header: 'Situação', width: 'minmax(0, 1fr)', cell: checkout => statuses[checkout.status],
    sub: checkout => checkout.kind === 'CREDITS' ? 'Uso extra' : checkout.kind === 'SUBSCRIPTION' && checkout.status !== 'PAID' ? 'Assinatura mensal' : checkout.module ? `Módulo ${moduleNames[checkout.module]}`
      : checkout.status === 'PAID' && checkout.periodEnd ? `Até ${shortDay(checkout.periodEnd)}` : null },
  { header: 'Valor', width: '120px', align: 'end', mono: true, cell: checkout => money(checkout.amount) },
  { header: 'Ações', width: '120px', align: 'end', interactive: true, cell: checkout =>
    checkout.status === 'PAID' && checkout.receiptUrl ? <RowLink href={checkout.receiptUrl}>Comprovante</RowLink>
      : checkout.status === 'PENDING' ? <RowLink href={checkout.url}>Continuar</RowLink> : null },
];

/**
 * Plano, on the landing's plans block: the Plano Lume with its term, price and what it includes beside
 * the extra modules on a paper panel, then the usage and the payments. Here the price is a fact, so it
 * is set as the landing sets it, in the text face with tabular figures, not in mono.
 */
export function BillingPanel({ overview, meter, extraUsage, returned, hasSubscription = false, modules }: { overview: Overview; meter: UsageMeter; extraUsage: ExtraUsageOption[]; returned: boolean; hasSubscription?: boolean; modules: ModuleOffer[] }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const { configured, price, paidUntil, active, checkouts } = overview;
  const latestStatus = checkouts[0]?.status;

  async function pay() {
    setPending(true);
    setError('');
    try {
      const response = await fetch('/api/billing/checkout', { method: 'POST' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || typeof body.url !== 'string') throw new Error(body.error ?? 'Não foi possível abrir o pagamento.');
      window.location.assign(body.url);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível abrir o pagamento.');
      setPending(false);
    }
  }

  return (
    <CanvasPage className="md:gap-10">
      <CanvasMeta title="Plano" subject={{ kind: 'module', slug: 'billing', title: 'Plano' }} />
      <div className="flex flex-col gap-4 md:gap-6">
        <CanvasHeader eyebrow={active && paidUntil ? `Plano Lume ativo até ${longDay(paidUntil)}` : paidUntil ? `Plano Lume vencido em ${longDay(paidUntil)}` : 'Plano Lume ainda não contratado'} title="Plano" />
        {returned && (
          <p role="status" className="text-[13.5px]">
            {latestStatus === 'PAID' ? 'Pagamento confirmado. Obrigado!' : latestStatus === 'PENDING'
              ? 'Aguardando a confirmação do pagamento. Atualize a página para conferir o novo prazo e o uso.'
              : 'Nenhum novo pagamento confirmado. Confira a situação nos pagamentos abaixo.'}
          </p>
        )}
      </div>

      <div className="@container grid gap-6 rounded-4xl bg-muted p-5 sm:p-8 @4xl:grid-cols-2 @4xl:gap-10">
        <section aria-labelledby="plan-title" className="flex flex-col">
          <h2 id="plan-title" className="text-[17px] tracking-[-0.01em]">{PLAN_NAME}</h2>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
            <span className="text-[40px] leading-none tracking-[-0.03em] tabular-nums">{money(price)}</span>
            <span className="text-sm text-muted-foreground">por mês, por escritório</span>
          </p>
          <dl className="mt-5 border-t border-line text-[15px]">
            <div className="flex items-baseline justify-between gap-4 border-b border-line py-3">
              <dt className="text-muted-foreground">{active ? 'Ativo até' : paidUntil ? 'Venceu em' : 'Prazo'}</dt>
              <dd className="tabular-nums">{paidUntil ? longDay(paidUntil) : 'Ainda não contratado'}</dd>
            </div>
          </dl>
          <p className="mt-4 max-w-[60ch] text-[15px] leading-relaxed text-pretty text-muted-foreground">Cada pagamento soma um mês ao prazo, e cada mês do plano tem seu próprio limite de uso da IA. PIX ou cartão, na página segura do Asaas.</p>
          {hasSubscription && <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-pretty">Assinatura mensal ativa no cartão, com renovação automática. Para gerenciar ou cancelar, fale com a administração do Lume. Um pagamento avulso adiciona um mês além da assinatura.</p>}
          <ul aria-label="O que o plano inclui" className="mt-6 grid gap-x-6 border-t border-line @xl:grid-cols-2">
            {PLAN_INCLUDES.map(item => (
              <li key={item} className="flex items-start gap-2.5 border-b border-line py-3 text-[15px] leading-snug">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{item}
              </li>
            ))}
          </ul>
          {configured ? (
            <Button size="lg" className="mt-6 self-start" disabled={pending} onClick={() => void pay()}>
              {pending && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              {pending ? 'Abrindo pagamento…' : active ? 'Adicionar um mês' : 'Pagar um mês'}
            </Button>
          ) : <p className="mt-6 text-[15px] text-muted-foreground">Os pagamentos ainda não foram configurados neste ambiente.</p>}
          {error && <p role="alert" className="mt-3 flex items-center gap-2 text-[13.5px] text-destructive"><WarningCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />{error}</p>}
        </section>
        <ModulesSection modules={modules} planActive={active} configured={configured} />
      </div>

      <UsageSection meter={meter} options={extraUsage} configured={configured} />

      <CanvasSection title="Pagamentos" label="Pagamentos">
        <DataTable label="Pagamentos" columns={paymentColumns} rows={checkouts} rowKey={checkout => checkout.id}
          tall={checkouts.some(checkout => checkout.kind === 'CREDITS' || checkout.module || (checkout.status === 'PAID' && checkout.periodEnd))} empty="Nenhum pagamento ainda." />
      </CanvasSection>
    </CanvasPage>
  );
}

function RowLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 rounded-sm text-[13px] text-brand-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:min-h-0">
      {children}<ArrowUpRightIcon className="size-3.5" aria-hidden="true" /><span className="sr-only">, abre em nova aba</span>
    </a>
  );
}
