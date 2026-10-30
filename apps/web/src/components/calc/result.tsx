'use client';

import { DownloadSimpleIcon } from '@/components/ui/icons';
import { CanvasSection } from '@/components/canvas/canvas-page';
import { money, dateLabel } from '@/components/honorarios/editor';
import type { CalculationResult, SavedCalculation } from '@/lib/calc/contracts';
import { familyLabels } from './family-labels';

const columns = ['Parcela / rubrica', 'Data', 'Principal', 'Correção', 'Juros', 'Multa', 'Pagamento', 'Saldo / valor'];
const exportLink = 'inline-flex h-11 items-center gap-1.5 rounded-md px-2 text-[13px] text-muted-foreground transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring md:h-8 [&_svg]:size-3.5';

/** The result of a calculation: the total on one line, the exports, and the full memory as a table. */
export function CalcResult({ result, saved }: { result: CalculationResult; saved?: SavedCalculation }) {
  return <section className="flex min-w-0 flex-col gap-6" aria-label="Resultado do cálculo">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[13px] text-muted-foreground">{result.outcome?.kind === 'progression' ? 'Requisito objetivo' : result.outcome?.kind === 'sentence' ? 'Pena após concurso' : 'Resultado'}</h3>
        <p className="font-mono text-[21px] leading-[1.35] tracking-[-0.01em]" data-testid="calc-total">{result.outcome?.kind === 'progression' ? dateLabel(result.outcome.eligibleOn) : result.outcome?.kind === 'sentence' ? `${result.outcome.days} dias` : money(result.totalCents)}</p>
      </div>
      {saved ? <div className="-mr-2 flex flex-wrap gap-1">
        <a className={exportLink} href={`/api/calc/${saved.id}/export?version=${saved.version}&format=pdf`}><DownloadSimpleIcon aria-hidden="true" />Baixar memória PDF</a>
        <a className={exportLink} href={`/api/calc/${saved.id}/export?version=${saved.version}&format=csv`}><DownloadSimpleIcon aria-hidden="true" />Baixar planilha CSV</a>
        <a className={exportLink} href={`/api/calc/${saved.id}/export?version=${saved.version}&format=json`}><DownloadSimpleIcon aria-hidden="true" />Baixar dados completos</a>
      </div> : <p className="text-xs text-muted-foreground">Salve uma versão para exportar.</p>}
    </div>
    {result.outcome && <div className="grid gap-2 text-sm text-muted-foreground">
      {result.outcome.kind === 'plan' && <><p>Capacidade mensal: {money(result.outcome.capacityCents)}. Maior prestação: {money(result.outcome.maxInstallmentCents)}.</p><p>{result.outcome.affordable ? 'O plano cabe na capacidade informada.' : 'O plano excede a capacidade informada. Revise prazo, saldos ou premissas.'}</p></>}
      {result.outcome.kind === 'partition' && <><p>Primeira parte: {money(result.outcome.personACents)}. Segunda parte: {money(result.outcome.personBCents)}.</p><p>Compensação: {money(Math.abs(result.outcome.compensationCents))}, {result.outcome.compensationCents >= 0 ? 'da primeira para a segunda parte' : 'da segunda para a primeira parte'}.</p></>}
      {result.outcome.kind === 'progression' && <p>{result.outcome.requiredDays} dias de requisito objetivo para o regime {result.outcome.regimeTo}. Confira os requisitos subjetivos e a decisão aplicável.</p>}
      {result.outcome.kind === 'sentence' && <p>Multa penal calculada: {money(result.outcome.fineCents)}. O regime inicial depende de decisão fundamentada.</p>}
    </div>}
    <CanvasSection title="Memória de cálculo">
      <div className="-mx-4 max-w-[100vw] overflow-x-auto px-4 md:mx-0 md:px-0" tabIndex={0} role="region" aria-label="Memória de cálculo, role para ver todas as colunas">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-border text-xs text-muted-foreground"><tr>{columns.map(label => <th key={label} className="px-3 pb-2 font-medium whitespace-nowrap first:pl-0">{label}</th>)}</tr></thead>
          <tbody>{result.rows.map((row, index) => <tr key={index}>
            <td className="min-w-60 py-2.5 pr-3"><p>{row.label}</p><p className="mt-0.5 text-xs text-muted-foreground">{row.formula}</p></td>
            <td className="px-3 py-2.5 font-mono text-[12.5px] whitespace-nowrap">{row.date ? dateLabel(row.date) : '—'}</td>
            {[row.principalCents, row.correctionCents, row.interestCents, row.penaltyCents, row.paidCents, row.totalCents].map((value, i) => <td className="px-3 py-2.5 text-right font-mono text-[12.5px] whitespace-nowrap" key={i}>{row.unit ? i === 5 ? `${row.quantity} ${row.unit === 'days' ? 'dias' : 'unid.'}` : '—' : money(value)}</td>)}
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
