import type { SavedCalculation } from './contracts';

const money = (value: number) => (value / 100).toFixed(2).replace('.', ',');
const safeCell = (text: string) => text.replace(/[\r\n|]/g, ' ').replace(/[<>]/g, '');
export function resultDescription(value: SavedCalculation['result']) {
  const outcome = value.outcome;
  if (outcome?.kind === 'progression') return `Requisito objetivo em ${outcome.eligibleOn}: ${outcome.requiredDays} dias, regime ${outcome.regimeTo}.`;
  if (outcome?.kind === 'sentence') return `Pena após concurso: ${outcome.days} dias. Multa: R$ ${money(outcome.fineCents)}.`;
  if (outcome?.kind === 'partition') return `Acervo líquido: R$ ${money(value.totalCents)}. Primeira parte: R$ ${money(outcome.personACents)}; segunda: R$ ${money(outcome.personBCents)}. Compensação assinada da primeira à segunda: R$ ${money(outcome.compensationCents)}.`;
  if (outcome?.kind === 'plan') return `Plano total: R$ ${money(value.totalCents)}. Capacidade mensal: R$ ${money(outcome.capacityCents)}; maior parcela: R$ ${money(outcome.maxInstallmentCents)}. ${outcome.affordable ? 'Cabe na capacidade informada.' : 'Excede a capacidade informada.'}`;
  return `Resultado: R$ ${money(value.totalCents)}`;
}
export function calculationMarkdown(value: SavedCalculation) {
  const lines = [`# ${safeCell(value.title)}`, `Cálculo ${value.id} · versão ${value.version} · ${value.createdAt} · método ${value.result.engineVersion}`, resultDescription(value.result), value.notes, '## Premissas', ...value.result.notes,
    '## Memória', ['| Rubrica | Data | Principal | Correção | Juros | Multa | Pagamentos | Saldo / valor |', '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...value.result.rows.map(row => row.unit ? `| ${safeCell(row.label)} | ${row.date} | | | | | | ${row.quantity} ${row.unit === 'days' ? 'dias' : 'unidades da moeda histórica'} |` : `| ${safeCell(row.label)} | ${row.date} | ${money(row.principalCents)} | ${money(row.correctionCents)} | ${money(row.interestCents)} | ${money(row.penaltyCents)} | ${money(row.paidCents)} | ${money(row.totalCents)} |`)].join('\n'),
    '## Fórmulas por linha', ...value.result.rows.map((row, i) => `${i + 1}. ${safeCell(row.label)}: ${safeCell(row.formula)}`),
    '## Índices utilizados', ...value.result.observations.map(item => `${item.series.toUpperCase()} ${item.month}: ${item.value}%. Consulta: ${item.fetchedAt}. Fonte: ${item.source}`),
    '## Tabelas e regras congeladas', ...(value.result.references ?? []).map(reference => `${reference.id}, edição ${reference.edition}: ${JSON.stringify(reference.data)}. Fonte: ${reference.source}`),
    '## Cronograma', ...(value.result.schedule ?? []).map(row => `${row.installment}. ${row.dueOn}: prestação ${money(row.paymentCents)}, juros ${money(row.interestCents)}, amortização ${money(row.amortizationCents)}, encargos ${money(row.chargesCents)}, saldo ${money(row.balanceCents)}, alternativa ${money(row.alternativePaymentCents)}, pagamentos ${money(row.paidCents)}.`),
    '## Origem dos dados revisados', ...value.provenance.flatMap(receipt => [`${safeCell(receipt.filename)} · SHA-256 ${receipt.sha256} · revisão ${receipt.reviewId} em ${receipt.reviewedAt}`, ...receipt.fields.map(field => `${field.path}: ${safeCell(field.reference)}. Citação: ${safeCell(field.quote)}. Valor extraído: ${field.extractedValueJson ?? field.valueJson}; revisado: ${field.valueJson}; utilizado nesta versão: ${field.usedValueJson ?? field.valueJson}.`)]),
    '## Fontes', ...value.result.sources];
  return lines.join('\n\n');
}
export function calculationCsv(value: SavedCalculation) {
  const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
  const lines = [['Cálculo', value.title, 'ID', value.id, 'Versão', String(value.version), 'Método', value.result.engineVersion], ['Rubrica', 'Data', 'Principal', 'Correção', 'Juros', 'Multa', 'Pagamentos', 'Saldo / valor', 'Fórmula', 'Quantidade', 'Unidade'], ...value.result.rows.map(row => [row.label, row.date, ...[row.principalCents, row.correctionCents, row.interestCents, row.penaltyCents, row.paidCents, row.totalCents].map(money), row.formula, String(row.quantity ?? ''), row.unit ?? 'BRL']), ['Resultado', resultDescription(value.result)], ...value.result.notes.map(note => ['Premissa', note]), ...value.result.observations.map(item => ['Índice', item.series, item.month, item.value, item.source, item.fetchedAt]), ...(value.result.references ?? []).map(reference => ['Tabela', reference.id, reference.edition, reference.source, JSON.stringify(reference.data)]), ...(value.result.schedule ?? []).map(row => ['Cronograma', String(row.installment), row.dueOn, ...[row.paymentCents, row.interestCents, row.amortizationCents, row.chargesCents, row.balanceCents, row.alternativePaymentCents, row.paidCents].map(money)]), ...value.result.sources.map(source => ['Fonte', source])];
  lines.push(...value.provenance.flatMap(receipt => receipt.fields.map(field => ['Origem revisada', receipt.filename, receipt.sha256, receipt.reviewedAt, field.path, field.reference, field.quote, field.extractedValueJson ?? field.valueJson, field.valueJson, field.usedValueJson ?? field.valueJson])));
  return '\uFEFF' + lines.map(line => line.map(cell).join(';')).join('\r\n');
}
