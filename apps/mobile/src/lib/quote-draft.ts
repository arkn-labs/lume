import { amountInput, parseAmount } from '@k5/contracts/honorarios';
import { feeTerms, type FeeComponentKind, type FeeQuote, type FeeTerms } from '@k5/contracts/honorarios-quotes';
import { civilDate, typedDate } from './dates';

/** A component as typed: amounts in reais, hours and percentages with a comma or a dot, as the web's editor. */
export type ComponentDraft = { kind: FeeComponentKind; label: string; due: 'contract' | 'success'; condition: string; amount: string; base: string; quantity: string; percent: string };
export type AllocationDraft = { name: string; percent: string };
/** The fields of the editor besides the client and the case; the service date as typed, dd/mm/aaaa. */
export type QuoteFields = {
  uf: FeeTerms['uf']; referenceId: string; serviceOn: string; scope: string; paymentTerms: string; justification: string;
  components: ComponentDraft[]; allocations: AllocationDraft[]; calculation: FeeTerms['calculation'];
};

export const emptyComponent = (): ComponentDraft => ({ kind: 'fixed', label: 'Contratação', due: 'contract', condition: '', amount: '', base: '', quantity: '1', percent: '20' });

function toDraft(item: FeeTerms['components'][number]): ComponentDraft {
  const base = { ...emptyComponent(), kind: item.kind, label: item.label, due: item.due, condition: item.condition };
  switch (item.kind) {
    case 'fixed': return { ...base, amount: amountInput(item.amountCents) };
    case 'hours': return { ...base, amount: amountInput(item.rateCents), quantity: item.quantity };
    case 'monthly': return { ...base, amount: amountInput(item.amountCents), quantity: String(item.months) };
    case 'percentage': return { ...base, amount: '', base: amountInput(item.baseCents), percent: item.percent };
  }
}

/** The editor's fields for a revision of `seed`, or for a new proposal dated `today`. */
export function initialFields(seed: FeeQuote | null, today: string): QuoteFields {
  const terms = seed?.pricing.terms;
  return {
    uf: terms?.uf ?? 'PE', referenceId: terms?.referenceId ?? '', serviceOn: typedDate(terms?.serviceOn ?? today), scope: terms?.scope ?? '', paymentTerms: terms?.paymentTerms ?? '',
    justification: terms?.justification ?? '', components: terms ? terms.components.map(toDraft) : [emptyComponent()],
    allocations: terms?.allocations ?? [], calculation: terms?.calculation ?? null,
  };
}

const decimal = (text: string) => text.trim().replace(',', '.');

function componentInput(item: ComponentDraft) {
  const shared = { label: item.label, due: item.due, condition: item.condition, kind: item.kind };
  switch (item.kind) {
    case 'percentage': return { ...shared, baseCents: parseAmount(item.base), percent: decimal(item.percent) };
    case 'hours': return { ...shared, rateCents: parseAmount(item.amount), quantity: decimal(item.quantity) };
    case 'monthly': return { ...shared, amountCents: parseAmount(item.amount), months: Number(item.quantity) };
    case 'fixed': return { ...shared, amountCents: parseAmount(item.amount) };
  }
}

/** What the person must fix first, in the words of the web's required fields, or null. */
function missing(title: string, fields: QuoteFields): string | null {
  if (title.trim().length < 3) return 'Informe o título da proposta, com pelo menos 3 caracteres.';
  if (!fields.serviceOn) return 'Informe a data de referência do serviço (dd/mm/aaaa).';
  if (fields.scope.trim().length < 5) return 'Descreva o escopo, os atos e as instâncias, com pelo menos 5 caracteres.';
  if (fields.paymentTerms.trim().length < 5) return 'Descreva as condições de pagamento, com pelo menos 5 caracteres.';
  const component = fields.components.findIndex(item => item.label.trim().length < 2);
  if (component >= 0) return `Componente ${component + 1}: informe a descrição.`;
  const allocation = fields.allocations.findIndex(item => item.name.trim().length < 2 || !item.percent.trim());
  return allocation >= 0 ? `Rateio ${allocation + 1}: informe o profissional e o percentual.` : null;
}

function issueMessage(issue: { code: string; message: string; path: PropertyKey[] }) {
  // The terms' own rules speak Portuguese and sit on the whole object; a field's refine is also 'custom', in zod's words.
  if (issue.code === 'custom' && issue.path.length === 0) return issue.message;
  const [where, index] = issue.path;
  if (where === 'components' && typeof index === 'number') return `Componente ${index + 1}: confira os valores informados.`;
  if (where === 'allocations' && typeof index === 'number') return `Rateio ${index + 1}: confira o percentual, de 0 a 100.`;
  return 'Confira a proposta.';
}

/** The terms the server takes, or the first thing to fix. */
export function quoteTerms(title: string, fields: QuoteFields): { terms: FeeTerms } | { error: string } {
  const serviceOn = civilDate(fields.serviceOn) ?? '';
  const ready = { ...fields, serviceOn };
  const problem = missing(title, ready);
  if (problem) return { error: problem };
  const parsed = feeTerms.safeParse({
    uf: ready.uf, referenceId: ready.referenceId || null, serviceOn, scope: ready.scope, paymentTerms: ready.paymentTerms, justification: ready.justification,
    calculation: ready.calculation, components: ready.components.map(componentInput), allocations: ready.allocations.map(item => ({ name: item.name, percent: decimal(item.percent) })),
  });
  return parsed.success ? { terms: parsed.data } : { error: issueMessage(parsed.error.issues[0] ?? { code: '', message: '', path: [] }) };
}
