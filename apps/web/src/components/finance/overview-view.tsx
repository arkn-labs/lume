'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRightIcon, CreditCardIcon } from '@/components/ui/icons';
import { financeOverviewDto, type CashflowBucket } from '@/lib/finance/contracts';
import { FINANCE_PATH, financeHref } from '@/lib/office-routes';
import { queryErrorMessage, WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { CanvasRow, CanvasSection } from '@/components/canvas/canvas-page';
import { SegmentedBar, StatusText } from '@/components/canvas/canvas-controls';
import { RowsLoading } from '@/components/agenda-rows';
import { Button } from '@/components/ui/button';
import { Failure } from '@/components/honorarios/fields';
import { money } from '@/components/honorarios/editor';
import { accountKindLabels, financeCall, signedMoney } from './client';

function MonthlyBars({ series }: { series: readonly CashflowBucket[] }) {
  const max = Math.max(
    1,
    ...series.flatMap(b => [b.inflowRealizedCents, b.outflowRealizedCents]),
  );
  const hasAny = series.some(b => b.inflowRealizedCents > 0 || b.outflowRealizedCents > 0);

  return (
    <div className="flex flex-col gap-3">
      <div
        role="img"
        aria-label={
          hasAny
            ? `Fluxo de caixa dos últimos ${series.length} meses: ${series.map(b => `${b.label}, entradas ${money(b.inflowRealizedCents)}, saídas ${money(b.outflowRealizedCents)}`).join('; ')}`
            : 'Fluxo de caixa dos últimos meses sem movimentações registradas'
        }
        className="grid h-36 items-end gap-3 pt-2"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, series.length)}, minmax(0, 1fr))` }}
      >
        {series.map(bucket => {
          const inPct = bucket.inflowRealizedCents > 0 ? Math.max(6, Math.round((bucket.inflowRealizedCents / max) * 100)) : 2;
          const outPct = bucket.outflowRealizedCents > 0 ? Math.max(6, Math.round((bucket.outflowRealizedCents / max) * 100)) : 2;
          return (
            <div key={bucket.key} className="flex h-full flex-col items-center justify-end gap-2">
              <div className="flex h-full w-full max-w-14 items-end justify-center gap-1.5">
                <div
                  title={`${bucket.label} — Entradas: ${money(bucket.inflowRealizedCents)}`}
                  className={bucket.inflowRealizedCents > 0 ? 'w-1/2 rounded-t-md bg-success transition-all duration-150 ease-(--ease)' : 'w-1/2 rounded-t-md bg-border'}
                  style={{ height: `${inPct}%` }}
                />
                <div
                  title={`${bucket.label} — Saídas: ${money(bucket.outflowRealizedCents)}`}
                  className={bucket.outflowRealizedCents > 0 ? 'w-1/2 rounded-t-md bg-destructive/80 transition-all duration-150 ease-(--ease)' : 'w-1/2 rounded-t-md bg-border'}
                  style={{ height: `${outPct}%` }}
                />
              </div>
              <span className="text-[12px] text-muted-foreground tabular-nums">{bucket.label}</span>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-muted-foreground">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rounded-full bg-success" />
            Entradas realizadas
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rounded-full bg-destructive/80" />
            Saídas realizadas
          </span>
        </div>
        <Link href={financeHref('reports')} className="inline-flex items-center gap-1 text-foreground underline underline-offset-4">
          Ver relatório completo
          <ArrowRightIcon aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}

export function FinanceOverviewView() {
  const query = useQuery({
    queryKey: [...WORKSPACE_KEY, 'finance-overview'],
    queryFn: ({ signal }) => financeCall('overview', {}, financeOverviewDto, signal),
  });

  if (query.isLoading) {
    return <RowsLoading label="Carregando visão geral financeira" rows={4} />;
  }

  if (query.error || !query.data) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Failure message={queryErrorMessage(query.error, 'Não foi possível carregar o resumo financeiro.')} />
        <Button variant="outline" onClick={() => void query.refetch()}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  const data = query.data;
  const { monthSummary, attention, projection } = data;
  const flowTotal = monthSummary.inflowRealizedCents + monthSummary.outflowRealizedCents;

  const attentionItems = [
    attention.overdueReceivableCount > 0 && {
      key: 'overdue-rec',
      title: `${attention.overdueReceivableCount} ${attention.overdueReceivableCount === 1 ? 'honorário vencido' : 'honorários vencidos'}`,
      detail: 'Parcelas a receber com vencimento anterior a hoje',
      amount: money(attention.overdueReceivableCents),
      tone: 'danger' as const,
      href: financeHref('honorarios'),
    },
    attention.overduePayableCount > 0 && {
      key: 'overdue-pay',
      title: `${attention.overduePayableCount} ${attention.overduePayableCount === 1 ? 'despesa vencida' : 'despesas vencidas'}`,
      detail: 'Contas a pagar em atraso',
      amount: money(attention.overduePayableCents),
      tone: 'danger' as const,
      href: financeHref('entries', { status: 'overdue' }),
    },
    attention.pendingReimbursementsCount > 0 && {
      key: 'reimb',
      title: `${attention.pendingReimbursementsCount} ${attention.pendingReimbursementsCount === 1 ? 'custa a reembolsar' : 'custas a reembolsar'}`,
      detail: 'Adiantamentos de casos aguardando cobrança do cliente',
      amount: money(attention.pendingReimbursementsCents),
      tone: 'warning' as const,
      href: financeHref('entries', { custas: '1' }),
    },
    (attention.next7DaysReceivableCents > 0 || attention.next7DaysPayableCents > 0) && {
      key: 'next7',
      title: 'Próximos 7 dias',
      detail: `A receber ${money(attention.next7DaysReceivableCents)} · A pagar ${money(attention.next7DaysPayableCents)}`,
      amount: signedMoney(attention.next7DaysReceivableCents - attention.next7DaysPayableCents),
      tone: 'muted' as const,
      href: financeHref('entries'),
    },
  ].filter((item): item is Exclude<typeof item, false> => Boolean(item));

  return (
    <div className="flex flex-col gap-10 md:gap-12">
      {/* Visual-first primary panel */}
      <section
        aria-label="Fluxo de caixa e resultado do mês"
        className="flex flex-col gap-6 rounded-4xl bg-canvas px-[26px] py-6 max-md:rounded-[24px] max-md:px-5"
      >
        <dl className="grid grid-cols-3 gap-4 max-sm:grid-cols-1">
          <div>
            <dt className="text-[13px] text-muted-foreground">Entradas no mês</dt>
            <dd className="mt-0.5 text-[24px] leading-[1.2] tracking-[-0.02em] tabular-nums max-md:text-xl">
              {money(monthSummary.inflowRealizedCents)}
            </dd>
            {monthSummary.inflowExpectedCents > 0 && (
              <p className="mt-0.5 text-[12.5px] text-muted-foreground tabular-nums">
                + {money(monthSummary.inflowExpectedCents)} previstos
              </p>
            )}
          </div>

          <div className="sm:text-center">
            <dt className="text-[13px] text-muted-foreground">Saídas no mês</dt>
            <dd className="mt-0.5 text-[24px] leading-[1.2] tracking-[-0.02em] tabular-nums max-md:text-xl">
              {money(monthSummary.outflowRealizedCents)}
            </dd>
            {monthSummary.outflowExpectedCents > 0 && (
              <p className="mt-0.5 text-[12.5px] text-muted-foreground tabular-nums">
                + {money(monthSummary.outflowExpectedCents)} previstos
              </p>
            )}
          </div>

          <div className="sm:text-right">
            <dt className="text-[13px] text-muted-foreground">Resultado realizado</dt>
            <dd className="mt-0.5 text-[24px] leading-[1.2] tracking-[-0.02em] tabular-nums max-md:text-xl">
              <StatusText tone={monthSummary.netRealizedCents > 0 ? 'success' : monthSummary.netRealizedCents < 0 ? 'danger' : 'muted'}>
                {signedMoney(monthSummary.netRealizedCents)}
              </StatusText>
            </dd>
          </div>
        </dl>

        {flowTotal > 0 && (
          <SegmentedBar
            className="h-2"
            label={`Entradas ${money(monthSummary.inflowRealizedCents)} e saídas ${money(monthSummary.outflowRealizedCents)} no mês`}
            parts={[
              { value: monthSummary.inflowRealizedCents, tone: 'success' },
              { value: monthSummary.outflowRealizedCents, tone: 'danger' },
            ]}
          />
        )}

        <MonthlyBars series={data.monthlySeries} />

        <dl className="grid grid-cols-3 gap-3 border-t border-border pt-4 text-[13px] max-sm:grid-cols-1">
          {[
            { label: 'Saldo previsto em 30 dias', balance: projection.days30BalanceCents, net: projection.days30NetCents },
            { label: 'Em 60 dias', balance: projection.days60BalanceCents, net: projection.days60NetCents },
            { label: 'Em 90 dias', balance: projection.days90BalanceCents, net: projection.days90NetCents },
          ].map((item, idx) => (
            <div key={item.label} className={idx === 2 ? 'sm:text-right' : idx === 1 ? 'sm:text-center' : ''}>
              <dt className="text-muted-foreground">{item.label}</dt>
              <dd className="mt-0.5 font-medium tabular-nums">
                {signedMoney(item.balance)}{' '}
                <span className="font-normal text-muted-foreground">({item.net >= 0 ? `+${money(item.net)}` : signedMoney(item.net)})</span>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Immediate attention */}
      <CanvasSection title="Atenção imediata">
        {attentionItems.length ? (
          <div className="flex flex-col gap-0.5">
            {attentionItems.map(item => (
              <CanvasRow
                key={item.key}
                stacked
                href={item.href}
                title={item.title}
                detail={item.detail}
                meta={<span className="text-sm font-medium tabular-nums">{item.amount}</span>}
                status={<StatusText tone={item.tone} className="text-[13px]">Abrir</StatusText>}
              />
            ))}
          </div>
        ) : (
          <p className="text-[14px] text-muted-foreground">
            Nenhuma pendência vencida ou custa aguardando cobrança hoje.
          </p>
        )}
      </CanvasSection>

      {/* Account balances */}
      <CanvasSection
        title="Saldos por conta"
        action={
          <Button variant="ghost" asChild className="h-9 text-[13px] text-muted-foreground max-md:h-11">
            <Link href={`${FINANCE_PATH}/contas`}>Gerenciar contas</Link>
          </Button>
        }
      >
        <div className="flex flex-col gap-0.5">
          {data.accounts.map(account => (
            <CanvasRow
              key={account.id}
              stacked
              href={`${FINANCE_PATH}/contas`}
              icon={<CreditCardIcon />}
              title={account.name}
              detail={[accountKindLabels[account.kind], account.institution, account.isDefault ? 'Conta padrão' : ''].filter(Boolean).join(' · ')}
              meta={
                <span className="text-sm font-medium tabular-nums">
                  {signedMoney(account.balanceCents)}
                </span>
              }
            />
          ))}

          {data.unassignedHonorariosCents > 0 && (
            <CanvasRow
              stacked
              title="Recebimentos anteriores (sem conta vinculada)"
              detail="Honorários recebidos antes da vinculação de contas; mantidos à parte para não alterar o saldo inicial"
              meta={<span className="text-sm font-medium tabular-nums">{money(data.unassignedHonorariosCents)}</span>}
            />
          )}

          <div className="mt-2 flex items-baseline justify-between border-t border-line px-3 pt-3 text-sm">
            <span className="text-muted-foreground">Saldo total nas contas ativas</span>
            <span className="text-base font-medium tabular-nums">{signedMoney(data.totalBalanceCents)}</span>
          </div>
        </div>
      </CanvasSection>
    </div>
  );
}
