'use client';

import { useState } from 'react';
import { ArrowUpRightIcon, CircleNotchIcon, WarningCircleIcon } from '@/components/ui/icons';
import { StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { CanvasPage, CanvasSection, viewTitle } from '@/components/canvas/canvas-page';
import { CanvasMeta } from '@/components/shell/shell-context';
import { Button } from '@/components/ui/button';
import { appNavigation } from '@/lib/navigation';
import { PLAN_NAME } from '@/lib/billing/plan-copy';
import type { BillingCheckoutRow } from '@/lib/billing/office-billing';
import type { UsageMeter } from '@/lib/billing/usage';
import { UsageSection, type ExtraUsageOption } from '@/components/usage-section';
import { ModulesSection, type ModuleOffer } from '@/components/modules-section';

type Overview = { configured: boolean; price: number; paidUntil: string | null; active: boolean; checkouts: BillingCheckoutRow[] };

const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const shortDay = (value: string) => new Date(value).toLocaleDateString('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });
const moduleNames = Object.fromEntries(appNavigation.map(item => [item.slug, item.label])) as Record<string, string>;
const statuses: Record<BillingCheckoutRow['status'], { label: string; tone: StatusTone }> = {
  PENDING: { label: 'Aguardando pagamento', tone: 'warning' }, PAID: { label: 'Pago', tone: 'success' }, EXPIRED: { label: 'Expirado', tone: 'muted' },
  CANCELLED: { label: 'Cancelado', tone: 'muted' }, REFUNDED: { label: 'Reembolsado', tone: 'muted' },
};
const paymentTitle = (checkout: BillingCheckoutRow) => checkout.kind === 'CREDITS' ? 'Uso extra' : checkout.module ? `Módulo ${moduleNames[checkout.module]}` : checkout.kind === 'SUBSCRIPTION' ? 'Assinatura mensal' : 'Mês do plano';

/** One payment: what it paid for and when, the amount, its situation in color and the way to its receipt or to finish it. */
function PaymentRow({ checkout }: { checkout: BillingCheckoutRow }) {
  const status = statuses[checkout.status];
  const until = checkout.status === 'PAID' && checkout.periodEnd ? `, até ${shortDay(checkout.periodEnd)}` : '';
  return (
    <li className="flex min-h-[54px] items-center gap-3 py-1.5">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[14.5px] leading-[1.3] font-medium">{paymentTitle(checkout)}</span>
        <span className="truncate text-[13px] leading-[1.35] text-muted-foreground tabular-nums">{shortDay(checkout.paidAt ?? checkout.createdAt)}{until}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end text-[13px]">
        <span className="text-sm font-medium tabular-nums">{money(checkout.amount)}</span>
        <StatusText tone={status.tone}>{status.label}</StatusText>
      </span>
      <span className="flex w-[112px] shrink-0 justify-end max-sm:hidden">
        {checkout.status === 'PAID' && checkout.receiptUrl ? <RowLink href={checkout.receiptUrl}>Comprovante</RowLink>
          : checkout.status === 'PENDING' ? <RowLink href={checkout.url}>Continuar</RowLink> : null}
      </span>
    </li>
  );
}

/**
 * Plano: until when it is paid, in color, the price on the view's one panel, then the usage, the
 * extra modules and the payments, each with its situation in color.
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
    <CanvasPage>
      <CanvasMeta title="Plano" subject={{ kind: 'module', slug: 'billing', title: 'Plano' }} />
      <div className="flex flex-col gap-[22px]">
        <header className="flex flex-col gap-2">
          <h1 className={viewTitle}>Plano</h1>
          <StatusText tone={active && paidUntil ? 'success' : paidUntil ? 'danger' : 'muted'} className="text-sm tabular-nums">
            {active && paidUntil ? `Ativo até ${shortDay(paidUntil)}` : paidUntil ? `Venceu em ${shortDay(paidUntil)}` : 'Ainda não contratado'}
          </StatusText>
          {returned && (
            <p role="status" className="text-[13.5px]">
              {latestStatus === 'PAID' ? 'Pagamento confirmado.' : latestStatus === 'PENDING'
                ? 'Aguardando a confirmação do pagamento. Atualize a página para ver o novo prazo.'
                : 'Nenhum pagamento novo. Veja a situação abaixo.'}
            </p>
          )}
        </header>
        <section aria-label={PLAN_NAME} className="flex flex-col gap-3 rounded-4xl bg-canvas px-[26px] py-6 max-md:rounded-[24px] max-md:px-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col">
              <span className="text-[13.5px] text-muted-foreground">{PLAN_NAME}</span>
              <span className="text-[38px] leading-[1.1] tracking-[-0.03em] tabular-nums">{money(price)}</span>
              <span className="text-[13.5px] text-muted-foreground">por mês, por escritório</span>
            </div>
            {configured && (
              <Button disabled={pending} onClick={() => void pay()}>
                {pending && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {pending ? 'Abrindo pagamento…' : active ? 'Adicionar um mês' : 'Pagar um mês'}
              </Button>
            )}
          </div>
          {configured
            ? <p className="text-[13px] text-muted-foreground">Cada pagamento soma um mês ao prazo e renova o limite de uso. PIX ou cartão, na página segura do Asaas.</p>
            : <p className="text-[13.5px] text-muted-foreground">Os pagamentos ainda não foram configurados neste ambiente.</p>}
          {hasSubscription && <p className="text-[13px] text-muted-foreground">Assinatura mensal ativa no cartão, com renovação automática. Para gerenciar ou cancelar, fale com a administração do Tensor Jud.</p>}
          {error && <p role="alert" className="flex items-center gap-2 text-[13.5px] text-destructive"><WarningCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />{error}</p>}
        </section>
      </div>

      <UsageSection meter={meter} options={extraUsage} configured={configured} />

      <ModulesSection modules={modules} planActive={active} configured={configured} />

      <CanvasSection title="Pagamentos" label="Pagamentos">
        {checkouts.length
          ? <ul className="flex flex-col">{checkouts.map(checkout => <PaymentRow key={checkout.id} checkout={checkout} />)}</ul>
          : <p className="text-[13.5px] text-muted-foreground">Nenhum pagamento ainda.</p>}
      </CanvasSection>
    </CanvasPage>
  );
}

function RowLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 rounded-sm text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:min-h-8">
      {children}<ArrowUpRightIcon className="size-3.5" aria-hidden="true" /><span className="sr-only">, abre em nova aba</span>
    </a>
  );
}
