'use client';

import { DownloadSimpleIcon } from '@/components/ui/icons';
import { CanvasSection } from '@/components/canvas/canvas-page';
import { totalComposition } from '@/lib/calc/composition';
import { money, dateLabel } from '@/components/honorarios/editor';
import type { ReactNode } from 'react';
import type { CalculationResult, SavedCalculation } from '@/lib/calc/contracts';
import { cn } from '@/lib/utils';
import { familyLabels } from './family-labels';

const exportLink = 'inline-flex h-11 items-center gap-1.5 rounded-md px-2 text-[13px] text-muted-foreground transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring md:h-8 [&_svg]:size-3.5';

// The same mark in fading tints: the parts of a total are one quantity, not states.
const TINTS = ['', 'opacity-70', 'opacity-[.42]', 'opacity-25'];

/** The total on the view's one panel and, when its parts add up to it, what it is made of. */
function CalcTotal({ result, children }: { result: CalculationResult; children: ReactNode }) {
  const parts = totalComposition(result);
  const label = result.outcome?.kind === 'progression' ? 'Requisito objetivo' : result.outcome?.kind === 'sentence' ? 'Pena após concurso' : 'Total estimado';
  return <section aria-label="Total" className="rounded-4xl bg-canvas px-[26px] pt-[22px] pb-5 max-md:rounded-[24px] max-md:px-5">
    <h2 className="text-[13.5px] font-normal text-muted-foreground">{label}</h2>
    <p className="mt-1 font-heading text-[34px] leading-[1.1] tracking-[-0.025em] tabular-nums" data-testid="calc-total">{children}</p>
    {parts && <>
      <div role="img" aria-label={`Composição do total: ${parts.map(part => `${part.label} ${money(part.cents)}`).join(', ')}`} className="mt-3.5 flex h-2.5 gap-[3px]">
        {parts.map((part, index) => <span key={part.label} className={cn('min-w-2 rounded-full bg-chart-mark', TINTS[index])} style={{ flexGrow: part.cents, flexBasis: 0 }} />)}
      </div>
      <dl className="mt-2.5 flex flex-wrap justify-between gap-x-4 gap-y-2 text-[13px]">
        {parts.map(part => <div key={part.label} className="min-w-0"><dd className="font-medium tabular-nums">{money(part.cents)}</dd><dt className="text-muted-foreground">{part.label}</dt></div>)}
      </dl>
    </>}
  </section>;
}

/** The result of a calculation: the total and what it is made of, the exports, and the full memory as a table. */
export function CalcResult({ result, saved }: { result: CalculationResult; saved?: SavedCalculation }) {
  // Only the columns that say something: Saldo always, the others when a row has a value in them.
  const values = [
    { label: 'Principal', cents: (row: CalculationResult['rows'][number]) => row.principalCents },
    { label: 'Correção', cents: (row: CalculationResult['rows'][number]) => row.correctionCents },
    { label: 'Juros', cents: (row: CalculationResult['rows'][number]) => row.interestCents },
    { label: 'Multa', cents: (row: CalculationResult['rows'][number]) => row.penaltyCents },
    { label: 'Pagamento', cents: (row: CalculationResult['rows'][number]) => row.paidCents },
  ].filter((column) => result.rows.some((row) => !row.unit && column.cents(row) !== 0));
  const dated = result.rows.some((row) => row.date);
  return <section className="flex min-w-0 flex-col gap-6" aria-label="Resultado do cálculo">
    <CalcTotal result={result}>{result.outcome?.kind === 'progression' ? dateLabel(result.outcome.eligibleOn) : result.outcome?.kind === 'sentence' ? `${result.outcome.days} dias` : money(result.totalCents)}</CalcTotal>
    <div className="-ml-2 flex flex-wrap gap-1">{saved ? <>
        <a className={exportLink} href={`/api/calc/${saved.id}/export?version=${saved.version}&format=pdf`}><DownloadSimpleIcon aria-hidden="true" />Baixar memória PDF</a>
        <a className={exportLink} href={`/api/calc/${saved.id}/export?version=${saved.version}&format=csv`}><DownloadSimpleIcon aria-hidden="true" />Baixar planilha CSV</a>
        <a className={exportLink} href={`/api/calc/${saved.id}/export?version=${saved.version}&format=json`}><DownloadSimpleIcon aria-hidden="true" />Baixar dados completos</a>
      </> : <p className="px-2 text-xs text-muted-foreground">Salve uma versão para exportar.</p>}</div>
    {result.outcome && <div className="grid gap-2 text-sm text-muted-foreground">
      {result.outcome.kind === 'plan' && <><p>Capacidade mensal: {money(result.outcome.capacityCents)}. Maior prestação: {money(result.outcome.maxInstallmentCents)}.</p><p>{result.outcome.affordable ? 'O plano cabe na capacidade informada.' : 'O plano excede a capacidade informada. Revise prazo, saldos ou premissas.'}</p></>}
      {result.outcome.kind === 'partition' && <><p>Primeira parte: {money(result.outcome.personACents)}. Segunda parte: {money(result.outcome.personBCents)}.</p><p>Compensação: {money(Math.abs(result.outcome.compensationCents))}, {result.outcome.compensationCents >= 0 ? 'da primeira para a segunda parte' : 'da segunda para a primeira parte'}.</p></>}
      {result.outcome.kind === 'progression' && <p>{result.outcome.requiredDays} dias de requisito objetivo para o regime {result.outcome.regimeTo}. Confira os requisitos subjetivos e a decisão aplicável.</p>}
      {result.outcome.kind === 'sentence' && <p>Multa penal calculada: {money(result.outcome.fineCents)}. O regime inicial depende de decisão fundamentada.</p>}
    </div>}
    <CanvasSection title="Memória de cálculo">
      <div className="-mx-4 max-w-[100vw] overflow-x-auto px-4 md:mx-0 md:px-0" tabIndex={0} role="region" aria-label="Memória de cálculo, role para ver todas as colunas">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-border text-xs text-muted-foreground"><tr>
            <th className="px-3 pb-2 pl-0 font-normal whitespace-nowrap">Parcela / rubrica</th>
            {dated && <th className="px-3 pb-2 font-normal whitespace-nowrap">Data</th>}
            {values.map(column => <th key={column.label} className="px-3 pb-2 text-right font-normal whitespace-nowrap">{column.label}</th>)}
            <th className="px-3 pb-2 pr-0 text-right font-normal whitespace-nowrap">Saldo / valor</th>
          </tr></thead>
          <tbody>{result.rows.map((row, index) => <tr key={index}>
            <td className="min-w-40 py-2.5 pr-3 md:min-w-60"><p>{row.label}</p><p className="mt-0.5 text-xs text-muted-foreground">{row.formula}</p></td>
            {dated && <td className="px-3 py-2.5 text-[13px] whitespace-nowrap tabular-nums">{row.date ? dateLabel(row.date) : ''}</td>}
            {values.map(column => <td key={column.label} className="px-3 py-2.5 text-right text-[13px] whitespace-nowrap tabular-nums">{row.unit ? '' : money(column.cents(row))}</td>)}
            <td className="py-2.5 pl-3 text-right text-[13px] font-medium whitespace-nowrap tabular-nums">{row.unit ? `${row.quantity} ${row.unit === 'days' ? 'dias' : 'unid.'}` : money(row.totalCents)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </CanvasSection>
    {result.schedule && <details className="min-w-0 text-sm"><summary className="min-h-11 cursor-pointer py-2 text-muted-foreground">Cronograma de amortização ({result.schedule.length})</summary><div className="overflow-x-auto" role="region" tabIndex={0} aria-label="Cronograma de amortização"><table className="w-full text-left text-xs"><thead><tr>{['Parcela', 'Data', 'Prestação', 'Juros', 'Amortização', 'Encargos', 'Saldo', 'Alternativa', 'Pagamentos'].map(label => <th className="px-2 py-2 whitespace-nowrap" key={label}>{label}</th>)}</tr></thead><tbody>{result.schedule.map(row => <tr key={row.installment}><td className="px-2 py-2">{row.installment}</td><td className="px-2 py-2 whitespace-nowrap">{row.dueOn ? dateLabel(row.dueOn) : '—'}</td>{[row.paymentCents, row.interestCents, row.amortizationCents, row.chargesCents, row.balanceCents, row.alternativePaymentCents, row.paidCents].map((value, i) => <td className="px-2 py-2 font-mono whitespace-nowrap" key={i}>{money(value)}</td>)}</tr>)}</tbody></table></div></details>}
    {result.references && <details className="text-sm"><summary className="min-h-11 cursor-pointer py-2 text-muted-foreground">Tabelas e regras congeladas ({result.references.length})</summary><div className="grid gap-3">{result.references.map(reference => <div key={reference.id} className="min-w-0"><p>{reference.id} · {reference.edition}</p><pre className="overflow-x-auto text-xs">{JSON.stringify(reference.data, null, 2)}</pre><a href={reference.source} className="break-all underline" target="_blank" rel="noreferrer">Fonte oficial</a></div>)}</div></details>}
    {result.notes.length > 0 && <ul className="flex flex-col gap-2 text-[13.5px] text-muted-foreground">{result.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>}
    {saved && saved.provenance.length > 0 && <details className="min-w-0 text-sm"><summary className="min-h-11 cursor-pointer py-2 text-muted-foreground">Origem dos dados revisados ({saved.provenance.length})</summary><div className="grid min-w-0 gap-4">{saved.provenance.map(receipt => <div key={receipt.reviewId} className="grid min-w-0 gap-2"><p>{receipt.filename} · revisão em {dateLabel(receipt.reviewedAt.slice(0, 10))}</p><p className="break-all text-xs text-muted-foreground">SHA-256 {receipt.sha256}</p>{receipt.fields.map((field, i) => <div key={i} className="grid gap-1 border-l border-border pl-3 text-xs"><p>{field.path.split('.').map(part => familyLabels[part as keyof typeof familyLabels] ?? part).join(' › ')} · {field.reference}</p><p className="break-words text-muted-foreground">“{field.quote}”</p>{field.used === false ? <p>Campo não utilizado nesta versão.</p> : (field.edited || field.changedAfterReview) && <p>Valor ajustado pelo responsável. Os dados completos preservam o valor extraído, o revisado e o utilizado nesta versão.</p>}</div>)}</div>)}</div></details>}
    {result.observations.length > 0 && <details className="text-[13px]"><summary className="cursor-pointer text-muted-foreground hover:text-foreground">Índices utilizados ({result.observations.length})</summary>
      <div className="mt-3 grid gap-1.5 font-mono text-xs">{result.observations.map(item => <p key={`${item.series}:${item.month}`}>{item.series.toUpperCase()} · {item.month} · {item.value}% · consulta em {new Date(item.fetchedAt).toLocaleDateString('pt-BR')}</p>)}</div></details>}
    <section aria-label="Método e fontes" className="grid gap-1.5 text-xs text-muted-foreground"><h3 className="text-[12.5px] font-medium">Método e fontes</h3>{result.sources.map((source, i) => <a key={`${source}:${i}`} href={source} target="_blank" rel="noreferrer" className="break-all underline decoration-border-strong underline-offset-4 hover:text-foreground">Fonte {i + 1}: {source}</a>)}<p>Método {result.engineVersion}. Valores e unidades discriminados na memória; versão preservada.</p></section>
  </section>;
}
