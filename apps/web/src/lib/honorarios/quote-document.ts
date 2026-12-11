import type { FeeQuote } from './pricing';

/*
 * A fee proposal as the Markdown the branded PDF renderer (`exportPdfcn`) lays out: what the client
 * reads and signs. It names people and cases by name and never prints an internal id. The pricing's
 * warnings speak to the lawyer ("Confira…") and stay in the office, out of the client's copy.
 */

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const money = (cents: number) => brl.format(cents / 100).replace(/ /g, ' ');
const day = (iso: string) => { const [year, month, date] = iso.slice(0, 10).split('-'); return `${date}/${month}/${year}`; };
/** One table cell: no line breaks, and a pipe stays text. */
const cell = (value: string) => value.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
/** A paragraph written by the lawyer, kept as text: a line that starts like Markdown syntax is escaped. */
const prose = (value: string) => value.trim().split(/\r?\n/).map(line => line.replace(/^(\s*)([#>|*+-]|\d+\.|_{3,})/, '$1\\$2')).join('\n');

export function feeQuoteMarkdown(quote: FeeQuote, names: { client: string; caseName?: string | null; issuedAt: string }) {
  const { pricing } = quote;
  const terms = pricing.terms;
  const rows = pricing.components.map(item =>
    `| ${cell(item.label)} | ${cell(item.formula)} | ${item.due === 'success' ? 'No êxito' : 'Na contratação'} | ${money(item.totalCents)} |`);
  const conditions = pricing.components
    .map((item, index) => ({ label: item.label, condition: terms.components[index]?.condition.trim() ?? '' }))
    .filter(item => item.condition);
  const totals = [
    pricing.contractedCents ? `| **Na contratação** | | | **${money(pricing.contractedCents)}** |` : null,
    pricing.contingentCents ? `| **Êxito estimado** | | | **${money(pricing.contingentCents)}** |` : null,
    pricing.contractedCents && pricing.contingentCents ? `| **Total estimado** | | | **${money(pricing.totalCents)}** |` : null,
  ].filter(Boolean);
  const reference = pricing.reference
    ? `Tabela de honorários da OAB-${pricing.reference.uf}, edição ${pricing.reference.edition}, item ${pricing.reference.code}: ${pricing.reference.label}.`
    : null;
  return [
    `# ${quote.title}`,
    [
      `- **Cliente:** ${cell(names.client)}`,
      ...(names.caseName ? [`- **Caso:** ${cell(names.caseName)}`] : []),
      `- **Data de referência do serviço:** ${day(terms.serviceOn)}`,
      `- **Proposta emitida em:** ${day(names.issuedAt)}${quote.version > 1 ? `, versão ${quote.version}` : ''}`,
    ].join('\n'),
    '## Escopo',
    prose(terms.scope),
    '## Honorários',
    ['| Componente | Cálculo | Devido | Valor |', '| :-- | :-- | :-- | --: |', ...rows, ...totals].join('\n'),
    ...(conditions.length ? ['### Condições de cada componente', conditions.map(item => `- **${cell(item.label)}:** ${cell(item.condition)}`).join('\n')] : []),
    '## Condições de pagamento',
    prose(terms.paymentTerms),
    ...(reference || terms.justification.trim() ? ['## Referência e observações', ...(reference ? [reference] : []), ...(terms.justification.trim() ? [prose(terms.justification)] : [])] : []),
    '## Aceite',
    `____\n${cell(names.client)}\nContratante`,
  ].join('\n\n');
}

/** The PDF's file name: the proposal's title, without characters a file system refuses. */
export function feeQuoteFileName(quote: Pick<FeeQuote, 'title'>) {
  return `${quote.title.replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Proposta de honorários'}.pdf`;
}
