import { z } from 'zod';
import type { FeeQuote } from './pricing';

/*
 * A fee proposal as its client reads it. `feeQuoteContent` keeps only what the client may read:
 * names (never an internal id), the scope, each component with how it is calculated and its value,
 * the totals, the payment conditions, the validity, the office's notes for the client and the OAB
 * table it refers to. The pricing's warnings speak to the lawyer ("Confira…"), and the allocation,
 * the calculation it came from and the internal justification stay in the office.
 *
 * The same content is the Markdown of the branded PDF (`exportPdfcn`) and what the portal shows; it
 * is frozen when a version is sent to the client, so its hash is what the client accepts.
 */

const money = z.number().int().min(0).max(99_999_999_999);
export const proposalContentDto = z.object({
  title: z.string(), clientName: z.string(), caseName: z.string().nullable(),
  issuedOn: z.iso.date(), version: z.number().int().positive(), validUntil: z.iso.date().nullable(),
  scope: z.string(), paymentTerms: z.string(), notes: z.string(),
  components: z.array(z.object({ label: z.string(), method: z.string(), due: z.enum(['contract', 'success']), totalCents: money, condition: z.string() })),
  contractedCents: money, contingentCents: money, totalCents: money,
  reference: z.string().nullable(),
});
export type ProposalContent = z.infer<typeof proposalContentDto>;

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
/** "R$ 3.000,00" with an ordinary space, so a table cell and the portal read the same. */
export const proposalMoney = (cents: number) => brl.format(cents / 100).replace(/ /g, ' ');
export const proposalDay = (iso: string) => { const [year, month, date] = iso.slice(0, 10).split('-'); return `${date}/${month}/${year}`; };
const decimal = (value: string) => value.replace('.', ',');
/** One table cell: no line breaks, and a pipe stays text. */
const cell = (value: string) => value.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
/** A paragraph written by the lawyer, kept as text: a line that starts like Markdown syntax is escaped. */
const prose = (value: string) => value.trim().split(/\r?\n/).map(line => line.replace(/^(\s*)([#>|*+-]|\d+\.|_{3,})/, '$1\\$2')).join('\n');

type Terms = FeeQuote['pricing']['terms'];
/** How a component is calculated, in the client's words, from the same values the pricing used. */
function method(component: Terms['components'][number] | undefined, fallback: string) {
  if (!component) return fallback;
  switch (component.kind) {
    case 'fixed': return 'Valor fixo';
    case 'monthly': return `${component.months} ${component.months === 1 ? 'mensalidade' : 'mensalidades'} de ${proposalMoney(component.amountCents)}`;
    case 'hours': return `${decimal(component.quantity)} ${Number(component.quantity) === 1 ? 'hora' : 'horas'} a ${proposalMoney(component.rateCents)} por hora`;
    case 'percentage': return `${decimal(component.percent)}% sobre ${proposalMoney(component.baseCents)}`;
  }
}

/** The client's copy of one version of a proposal. `issuedAt` is when that version was saved. */
export function feeQuoteContent(quote: Pick<FeeQuote, 'title' | 'version' | 'pricing'>, names: { client: string; caseName?: string | null; issuedAt: string }): ProposalContent {
  const { pricing } = quote;
  const terms = pricing.terms;
  // Proposals saved before "Observações para o cliente" existed printed the justification; they still do.
  const notes = (terms.clientNotes ?? terms.justification).trim();
  return proposalContentDto.parse({
    title: quote.title, clientName: names.client, caseName: names.caseName ?? null,
    issuedOn: names.issuedAt.slice(0, 10), version: quote.version, validUntil: terms.validUntil ?? null,
    scope: terms.scope.trim(), paymentTerms: terms.paymentTerms.trim(), notes,
    components: pricing.components.map((item, index) => ({
      label: item.label, method: method(terms.components[index], item.formula), due: item.due, totalCents: item.totalCents,
      condition: terms.components[index]?.condition.trim() ?? '',
    })),
    contractedCents: pricing.contractedCents, contingentCents: pricing.contingentCents, totalCents: pricing.totalCents,
    reference: pricing.reference
      ? `Tabela de honorários da OAB-${pricing.reference.uf}, edição ${pricing.reference.edition}, item ${pricing.reference.code}: ${pricing.reference.label}.`
      : null,
  });
}

/** The PDF's Markdown: what the client reads and signs. */
export function proposalMarkdown(content: ProposalContent) {
  const rows = content.components.map(item =>
    `| ${cell(item.label)} | ${cell(item.method)} | ${item.due === 'success' ? 'No êxito' : 'Na contratação'} | ${proposalMoney(item.totalCents)} |`);
  const conditions = content.components.filter(item => item.condition);
  const totals = [
    content.contractedCents ? `| **Na contratação** | | | **${proposalMoney(content.contractedCents)}** |` : null,
    content.contingentCents ? `| **Êxito estimado** | | | **${proposalMoney(content.contingentCents)}** |` : null,
    content.contractedCents && content.contingentCents ? `| **Total estimado** | | | **${proposalMoney(content.totalCents)}** |` : null,
  ].filter(Boolean);
  return [
    `# ${content.title}`,
    [
      `- **Cliente:** ${cell(content.clientName)}`,
      ...(content.caseName ? [`- **Caso:** ${cell(content.caseName)}`] : []),
      `- **Proposta emitida em:** ${proposalDay(content.issuedOn)}${content.version > 1 ? `, versão ${content.version}` : ''}`,
      ...(content.validUntil ? [`- **Válida até:** ${proposalDay(content.validUntil)}`] : []),
    ].join('\n'),
    '## Escopo',
    prose(content.scope),
    '## Honorários',
    ['| Componente | Cálculo | Devido | Valor |', '| :-- | :-- | :-- | --: |', ...rows, ...totals].join('\n'),
    ...(conditions.length ? ['### Condições de cada componente', conditions.map(item => `- **${cell(item.label)}:** ${cell(item.condition)}`).join('\n')] : []),
    '## Condições de pagamento',
    prose(content.paymentTerms),
    ...(content.reference || content.notes ? ['## Referência e observações', ...(content.notes ? [prose(content.notes)] : []), ...(content.reference ? [content.reference] : [])] : []),
    '## Aceite',
    `____\n${cell(content.clientName)}\nContratante`,
  ].join('\n\n');
}

export function feeQuoteMarkdown(quote: FeeQuote, names: { client: string; caseName?: string | null; issuedAt: string }) {
  return proposalMarkdown(feeQuoteContent(quote, names));
}

/** The PDF's file name: the proposal's title, without characters a file system refuses. */
export function feeQuoteFileName(quote: Pick<FeeQuote, 'title'>) {
  return `${quote.title.replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Proposta de honorários'}.pdf`;
}
