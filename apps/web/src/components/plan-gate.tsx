'use client';

import { SIGN_IN_PATH } from '@/lib/access-paths';
import { useRouter } from '@/components/lume/canvas-navigation';
import { ArrowUpRightIcon, CircleNotchIcon, DownloadSimpleIcon, WarningCircleIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';
import { PLAN_INCLUDES, PLAN_NAME } from '@/lib/billing/plan-copy';
import { sans } from '@/components/landing/fonts';
import { LumeLogo } from '@/components/lume-logo';
import { cn } from '@/lib/utils';
import { planMoney, planStatus, usePlanAction, type PlanView } from '@/components/plan-actions';

export type PlanGateProps = { plan: PlanView; price: number; configured: boolean; subscriptions: boolean; pendingUrl: string | null };

/**
 * Shown instead of the app while the office has neither a paid month nor its free trial. It is the
 * plan screen in short: subscribe or pay a month, finish a payment already open, or take the
 * office's data out. The office's records stay as they are.
 */
export function PlanGate({ plan, price, configured, subscriptions, pendingUrl }: PlanGateProps) {
  const router = useRouter();
  const { pending, error, run } = usePlanAction(() => router.refresh());
  const status = planStatus(plan);
  return (
    <main className={cn(sans.className, 'landing-day grid min-h-dvh place-items-center bg-background px-5 py-10 text-foreground')}>
      <section aria-labelledby="plan-gate-title" className="w-full max-w-[560px]">
        <LumeLogo className="mb-8 h-9" />
        <h1 id="plan-gate-title" className="mb-3 text-[36px] leading-[1.05] font-normal tracking-[-0.03em] text-balance md:text-[48px]">
          {plan.paidUntil ? 'Seu plano venceu' : 'Seu teste grátis terminou'}
        </h1>
        <p className="mb-6 text-sm text-destructive tabular-nums">{status.text}</p>
        <div className="grid gap-4 text-[16px] leading-relaxed text-pretty">
          <p>Para continuar usando a Justisia, assine o {PLAN_NAME}. Seus casos, clientes e documentos continuam guardados e voltam assim que o pagamento for confirmado.</p>
          <div className="flex flex-col rounded-[24px] bg-canvas px-5 py-5">
            <span className="text-[13.5px] text-muted-foreground">{PLAN_NAME}</span>
            <span className="text-[34px] leading-[1.1] tracking-[-0.03em] tabular-nums">{planMoney(price)}</span>
            <span className="text-[13.5px] text-muted-foreground">por mês, por escritório</span>
            <ul className="mt-3 grid gap-1 text-[13.5px] text-muted-foreground">{PLAN_INCLUDES.map(item => <li key={item}>{item}</li>)}</ul>
          </div>
          {!configured && <p className="text-[13.5px] text-muted-foreground">Os pagamentos ainda não foram configurados neste ambiente.</p>}
          {error && <p role="alert" className="flex items-start gap-2 text-sm text-destructive"><WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{error}</p>}
          <div className="mt-1 flex flex-wrap items-center gap-3">
            {configured && subscriptions && (
              <Button size="lg" className="min-w-56 justify-between text-[15px]" disabled={pending !== null} onClick={() => void run('subscribe')}>
                {pending === 'subscribe' ? 'Abrindo assinatura…' : 'Assinar no cartão'}
                {pending === 'subscribe' && <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              </Button>
            )}
            {configured && (
              <Button size="lg" variant={subscriptions ? 'outline' : 'default'} disabled={pending !== null} onClick={() => void run('month')}>
                {pending === 'month' && <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {pending === 'month' ? 'Abrindo pagamento…' : 'Pagar um mês (PIX ou cartão)'}
              </Button>
            )}
          </div>
          {configured && <p className="text-[13px] text-muted-foreground">A assinatura renova todo mês no cartão e pode ser cancelada em Plano. O pagamento é feito na página segura do Asaas.</p>}
          {pendingUrl && (
            <a href={pendingUrl} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm underline underline-offset-4">
              Continuar o pagamento já aberto<ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
            </a>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Button asChild variant="ghost"><a href="/api/office/export" download><DownloadSimpleIcon className="size-4" aria-hidden="true" />Exportar dados do escritório</a></Button>
            <Button variant="ghost" disabled={pending !== null}
              onClick={async () => {
                try { await authClient.signOut(); } catch { /* the redirect below still runs */ }
                finally { router.replace(SIGN_IN_PATH); router.refresh(); }
              }}>Sair</Button>
          </div>
        </div>
      </section>
    </main>
  );
}
