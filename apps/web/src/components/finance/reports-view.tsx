'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DownloadSimpleIcon } from '@/components/ui/icons';
import { cashflowDto, dreDto, type DreReport } from '@/lib/finance/contracts';
import { queryErrorMessage, WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { CanvasSection } from '@/components/canvas/canvas-page';
import { ChoiceGroup, StatusText } from '@/components/canvas/canvas-controls';
import { RowsLoading } from '@/components/agenda-rows';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { money } from '@/components/honorarios/editor';
import { controlClass, Failure } from '@/components/honorarios/fields';
import { financeCall, monthBounds, quarterBounds, signedMoney, yearBounds } from './client';
import { useFinanceOptions } from './entry-dialogs';

type ReportTab = 'dre' | 'cashflow';

export function FinanceReportsView() {
  const initialRange = monthBounds();
  const [report, setReport] = useState<ReportTab>('dre');
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [basis, setBasis] = useState<'cash' | 'competence'>('cash');
  const [granularity, setGranularity] = useState<'month' | 'day'>('month');
  const [accountId, setAccountId] = useState('');

  const options = useFinanceOptions(report === 'cashflow');
  const validRange = Boolean(from && to && from <= to);

  const dreQuery = useQuery({
    queryKey: [...WORKSPACE_KEY, 'finance-dre', { from, to, basis }],
    queryFn: ({ signal }) => financeCall('dre', { from, to, basis }, dreDto, signal),
    enabled: report === 'dre' && validRange,
  });

  const cashflowQuery = useQuery({
    queryKey: [...WORKSPACE_KEY, 'finance-cashflow', { from, to, granularity, accountId }],
    queryFn: ({ signal }) =>
      financeCall('cashflow', { from, to, granularity, accountId: accountId || undefined }, cashflowDto, signal),
    enabled: report === 'cashflow' && validRange,
  });

  const exportParams = new URLSearchParams({
    kind: report,
    from,
    to,
    ...(report === 'dre' ? { basis } : { granularity, ...(accountId ? { accountId } : {}) }),
  });

  function applyRange(range: { from: string; to: string }) {
    setFrom(range.from);
    setTo(range.to);
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ChoiceGroup
          label="Relatório"
          value={report}
          onChange={setReport}
          options={[
            { value: 'dre', label: 'DRE Gerencial' },
            { value: 'cashflow', label: 'Fluxo de Caixa' },
          ]}
        />

        <Button variant="outline" asChild className="h-9 text-[13px] max-md:h-11">
          <a href={`/api/finance/export?${exportParams.toString()}`}>
            <DownloadSimpleIcon aria-hidden="true" className="size-3.5" />
            Exportar CSV
          </a>
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>De</span>
            <Input type="date" value={from} onChange={e => setFrom(e.target.value)} className="w-36" />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Até</span>
            <Input type="date" value={to} onChange={e => setTo(e.target.value)} className="w-36" />
          </label>
        </div>

        <div className="flex flex-wrap gap-1">
          <Button type="button" variant="ghost" className="h-9 text-[12.5px] max-md:h-11" onClick={() => applyRange(monthBounds())}>
            Este mês
          </Button>
          <Button type="button" variant="ghost" className="h-9 text-[12.5px] max-md:h-11" onClick={() => applyRange(quarterBounds())}>
            Trimestre
          </Button>
          <Button type="button" variant="ghost" className="h-9 text-[12.5px] max-md:h-11" onClick={() => applyRange(yearBounds())}>
            Este ano
          </Button>
        </div>

        {report === 'dre' ? (
          <ChoiceGroup
            label="Regime da DRE"
            value={basis}
            onChange={setBasis}
            options={[
              { value: 'cash', label: 'Caixa' },
              { value: 'competence', label: 'Competência' },
            ]}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <ChoiceGroup
              label="Agrupamento"
              value={granularity}
              onChange={setGranularity}
              options={[
                { value: 'month', label: 'Mensal' },
                { value: 'day', label: 'Diário' },
              ]}
            />
            <select
              aria-label="Filtrar por conta"
              className={`${controlClass} w-auto min-w-40`}
              value={accountId}
              onChange={e => setAccountId(e.target.value)}
            >
              <option value="">Todas as contas</option>
              {(options.data?.accounts ?? []).map(acc => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {!validRange && <Failure message="A data final deve ser igual ou posterior à inicial." />}

      {validRange && report === 'dre' && (
        dreQuery.isLoading ? (
          <RowsLoading label="Calculando DRE gerencial" rows={5} />
        ) : dreQuery.error || !dreQuery.data ? (
          <Failure message={queryErrorMessage(dreQuery.error, 'Não foi possível gerar a DRE.')} />
        ) : (
          <DreTable data={dreQuery.data} />
        )
      )}

      {validRange && report === 'cashflow' && (
        cashflowQuery.isLoading ? (
          <RowsLoading label="Calculando fluxo de caixa" rows={5} />
        ) : cashflowQuery.error || !cashflowQuery.data ? (
          <Failure message={queryErrorMessage(cashflowQuery.error, 'Não foi possível gerar o fluxo de caixa.')} />
        ) : (
          <CashflowView data={cashflowQuery.data} />
        )
      )}
    </div>
  );
}

function DreTable({ data }: { data: DreReport }) {
  const byGroup = (group: DreReport['lines'][number]['dreGroup']) =>
    data.lines.filter(line => line.dreGroup === group && line.amountCents > 0);

  const rows: Array<{
    key: string;
    label: string;
    value: number;
    subtotal?: boolean;
    signed?: boolean;
    negative?: boolean;
    groups?: DreReport['lines'][number]['dreGroup'][];
  }> = [
    { key: 'gross', label: '(+) Receita de Honorários e Serviços', value: data.grossRevenueCents, groups: ['fee_income', 'other_income'] },
    { key: 'tax', label: '(−) Impostos e Taxas', value: data.taxAndFeesCents, negative: true, groups: ['tax_and_fees'] },
    { key: 'netRev', label: '(=) Receita Líquida', value: data.netRevenueCents, subtotal: true, signed: true },
    { key: 'caseCost', label: '(−) Custas Absorvidas e Despesas de Casos', value: data.caseCostCents, negative: true, groups: ['case_cost'] },
    { key: 'partner', label: '(−) Repasses a Parceiros e Associados', value: data.partnerPayoutCents, negative: true, groups: ['partner_payout'] },
    { key: 'margin', label: '(=) Margem de Contribuição', value: data.contributionMarginCents, subtotal: true, signed: true },
    { key: 'opex', label: '(−) Despesas Operacionais (incl. Pró-labore)', value: data.operatingExpenseCents, negative: true, groups: ['operating_expense'] },
    { key: 'opResult', label: '(=) Resultado Operacional Líquido', value: data.operatingResultCents, subtotal: true, signed: true },
    { key: 'draw', label: '(−) Distribuição de Lucros', value: data.ownerDrawCents, negative: true, groups: ['owner_draw'] },
    { key: 'final', label: '(=) Resultado Após Distribuição', value: data.netAfterDrawCents, subtotal: true, signed: true },
  ];

  return (
    <div className="flex flex-col gap-8">
      <div className="rounded-4xl bg-canvas px-[26px] py-5 max-md:rounded-[24px] max-md:px-5">
        <dl className="grid grid-cols-3 gap-4 max-sm:grid-cols-1">
          <div>
            <dt className="text-[13px] text-muted-foreground">Receita líquida</dt>
            <dd className="mt-0.5 text-[22px] tracking-[-0.015em] tabular-nums">{signedMoney(data.netRevenueCents)}</dd>
          </div>
          <div className="sm:text-center">
            <dt className="text-[13px] text-muted-foreground">Resultado operacional</dt>
            <dd className="mt-0.5 text-[22px] tracking-[-0.015em] tabular-nums">
              <StatusText tone={data.operatingResultCents > 0 ? 'success' : data.operatingResultCents < 0 ? 'danger' : 'muted'}>
                {signedMoney(data.operatingResultCents)}
              </StatusText>
            </dd>
          </div>
          <div className="sm:text-right">
            <dt className="text-[13px] text-muted-foreground">Após distribuição</dt>
            <dd className="mt-0.5 text-[22px] tracking-[-0.015em] tabular-nums">
              <StatusText tone={data.netAfterDrawCents > 0 ? 'success' : data.netAfterDrawCents < 0 ? 'danger' : 'muted'}>
                {signedMoney(data.netAfterDrawCents)}
              </StatusText>
            </dd>
          </div>
        </dl>
      </div>

      <section aria-label="Demonstrativo de resultado gerencial" className="flex flex-col border-t border-line">
        {rows.map(row => {
          const details = (row.groups ?? []).flatMap(byGroup);
          const formatted = row.signed
            ? signedMoney(row.value)
            : row.negative && row.value > 0
              ? `−${money(row.value)}`
              : money(row.value);

          return (
            <div key={row.key} className={`border-b border-line py-3 ${row.subtotal ? 'bg-canvas/60 px-3' : 'px-3'}`}>
              <div className="flex items-baseline justify-between gap-4">
                <span className={row.subtotal ? 'text-sm font-medium' : 'text-sm text-foreground'}>{row.label}</span>
                <span className={`shrink-0 text-sm tabular-nums ${row.subtotal ? 'font-medium' : ''}`}>
                  {row.subtotal ? (
                    <StatusText tone={row.value > 0 ? 'success' : row.value < 0 ? 'danger' : 'muted'}>{formatted}</StatusText>
                  ) : (
                    formatted
                  )}
                </span>
              </div>
              {details.length > 0 && (
                <ul className="mt-1.5 flex flex-col gap-0.5 pl-4 text-[12.5px] text-muted-foreground">
                  {details.map(item => (
                    <li key={`${item.dreGroup}-${item.categoryId}`} className="flex justify-between gap-4">
                      <span>{item.categoryName}</span>
                      <span className="tabular-nums">{money(item.amountCents)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </section>

      <CanvasSection title="Custas adiantadas a reembolsar (fora do resultado)">
        <p className="text-[13.5px] text-muted-foreground">
          Adiantamentos reembolsáveis de clientes e seus reembolsos não entram na receita nem na despesa operacional da DRE.
        </p>
        <dl className="grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
          <div>
            <dt className="text-xs text-muted-foreground">Pagas no período</dt>
            <dd className="mt-0.5 text-sm font-medium tabular-nums">{money(data.reimbursableAdvances.paidInPeriodCents)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Reembolsadas no período</dt>
            <dd className="mt-0.5 text-sm font-medium tabular-nums">{money(data.reimbursableAdvances.reimbursedInPeriodCents)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Absorvidas no período</dt>
            <dd className="mt-0.5 text-sm font-medium tabular-nums">{money(data.reimbursableAdvances.writtenOffInPeriodCents)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Saldo atual a reembolsar</dt>
            <dd className="mt-0.5 text-sm font-medium tabular-nums">{money(data.reimbursableAdvances.openBalanceCents)}</dd>
          </div>
        </dl>
      </CanvasSection>

      <p className="text-xs text-muted-foreground">
        Demonstrativo gerencial interno ({data.basis === 'cash' ? 'regime de caixa' : 'regime de competência'}). Não substitui a escrituração contábil oficial.
      </p>
    </div>
  );
}

function CashflowView({ data }: { data: ReturnType<typeof cashflowDto.parse> }) {
  const hasOverdue = data.overdueBucket.inflowExpectedCents > 0 || data.overdueBucket.outflowExpectedCents > 0;
  const rows = hasOverdue ? [data.overdueBucket, ...data.buckets] : data.buckets;

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-4xl bg-canvas px-[26px] py-5 max-md:rounded-[24px] max-md:px-5">
        <dl className="grid grid-cols-3 gap-4 max-sm:grid-cols-1">
          <div>
            <dt className="text-[13px] text-muted-foreground">Saldo inicial do período</dt>
            <dd className="mt-0.5 text-[22px] tracking-[-0.015em] tabular-nums">{signedMoney(data.openingBalanceCents)}</dd>
          </div>
          <div className="sm:text-center">
            <dt className="text-[13px] text-muted-foreground">Líquido realizado</dt>
            <dd className="mt-0.5 text-[22px] tracking-[-0.015em] tabular-nums">
              <StatusText tone={data.totals.netRealizedCents > 0 ? 'success' : data.totals.netRealizedCents < 0 ? 'danger' : 'muted'}>
                {signedMoney(data.totals.netRealizedCents)}
              </StatusText>
            </dd>
          </div>
          <div className="sm:text-right">
            <dt className="text-[13px] text-muted-foreground">Líquido projetado</dt>
            <dd className="mt-0.5 text-[22px] tracking-[-0.015em] tabular-nums">
              <StatusText tone={data.totals.netProjectedCents > 0 ? 'success' : data.totals.netProjectedCents < 0 ? 'danger' : 'muted'}>
                {signedMoney(data.totals.netProjectedCents)}
              </StatusText>
            </dd>
          </div>
        </dl>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-[13.5px]">
          <thead>
            <tr className="border-b border-border text-xs font-medium text-muted-foreground">
              <th className="px-3 py-2">Período</th>
              <th className="px-3 py-2 text-right">Entradas real.</th>
              <th className="px-3 py-2 text-right">Saídas real.</th>
              <th className="px-3 py-2 text-right">Entradas prev.</th>
              <th className="px-3 py-2 text-right">Saídas prev.</th>
              <th className="px-3 py-2 text-right">Saldo acumulado</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(bucket => (
              <tr key={bucket.key} className="border-b border-border hover:bg-accent/60">
                <td className="px-3 py-2.5 font-medium">
                  {bucket.isOverdueBucket ? <StatusText tone="danger">{bucket.label}</StatusText> : bucket.label}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{money(bucket.inflowRealizedCents)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{money(bucket.outflowRealizedCents)}</td>
                <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">{money(bucket.inflowExpectedCents)}</td>
                <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">{money(bucket.outflowExpectedCents)}</td>
                <td className="px-3 py-2.5 text-right font-medium tabular-nums">{signedMoney(bucket.runningBalanceCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data.unassignedHonorariosCents > 0 && (
        <p className="text-[13px] text-muted-foreground tabular-nums">
          Recebimentos anteriores (sem conta vinculada): {money(data.unassignedHonorariosCents)}.
        </p>
      )}
    </div>
  );
}
