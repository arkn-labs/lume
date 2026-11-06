import { z } from 'zod';

const id = z.string().min(1).max(64);
export const civilDate = z.iso.date();
export const cents = z.number().int().min(0).max(99_999_999_999);
const amount = cents.positive();
const key = z.string().min(8).max(128);
const instant = z.iso.datetime({ offset: true });
export const paymentMethod = z.enum(['pix', 'transfer', 'cash', 'card', 'boleto', 'other']);
const reference = { clientId: id, clientName: z.string(), caseId: id.nullable(), caseName: z.string().nullable(), title: z.string() };
const balances = { totalCents: cents, receivedCents: cents, pendingCents: cents };
/** An agreement without its pricing: the web adds the proposal's pricing, which the app does not show. */
export const honorarioAgreementBase = z.object({
  id, ...reference, notes: z.string(), status: z.enum(['active', 'cancelled']), ...balances, canManage: z.boolean(),
  createdAt: instant, cancelledAt: instant.nullable(), cancelReason: z.string().nullable(),
});
export const honorarioInstallmentDto = z.object({
  id, agreementId: id, number: z.number().int().positive(), installmentCount: z.number().int().positive(),
  ...reference, dueOn: civilDate, amountCents: cents, receivedCents: cents, pendingCents: cents,
  status: z.enum(['pending', 'partial', 'received', 'cancelled']), overdue: z.boolean(), canManage: z.boolean(),
});
export const honorarioReceiptDto = z.object({
  id, installmentId: id, amountCents: amount, receivedOn: civilDate, method: paymentMethod,
  notes: z.string(), createdAt: instant, createdByName: z.string(),
  reversal: z.object({ reason: z.string(), createdAt: instant, createdByName: z.string() }).nullable(),
});
export const honorarioDetailBase = z.object({ agreement: honorarioAgreementBase, installments: z.array(honorarioInstallmentDto), receipts: z.array(honorarioReceiptDto) });
const aggregateCents = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const honorariosListDto = z.object({ installments: z.array(honorarioInstallmentDto), total: z.number().int().nonnegative(), summary: z.object({ totalCents: aggregateCents, receivedCents: aggregateCents, pendingCents: aggregateCents, overdueCents: aggregateCents }), today: civilDate });
export const honorariosOptionsDto = z.object({ clients: z.array(z.object({ id, name: z.string() })), cases: z.array(z.object({ id, name: z.string() })) });
export const honorariosViews = ['pending', 'received', 'cancelled'] as const;
export const listHonorariosInput = z.object({
  view: z.enum(honorariosViews).default('pending'), query: z.string().trim().max(180).optional(),
  clientId: id.optional(), caseId: id.optional(), dueFrom: civilDate.optional(), dueTo: civilDate.optional(),
  limit: z.number().int().min(1).max(100).default(50), offset: z.number().int().min(0).max(100000).default(0),
}).refine(v => !v.dueFrom || !v.dueTo || v.dueFrom <= v.dueTo, 'O vencimento final deve ser igual ou posterior ao inicial.');
export const getHonorarioInput = z.object({ agreementId: id });
export const honorariosOptionsInput = z.object({ purpose: z.enum(['create', 'filter']).default('create'), query: z.string().trim().max(180).optional(), clientId: id.optional(), caseId: id.optional(), limit: z.number().int().min(1).max(100).default(50) });
export const createHonorarioInput = z.object({
  clientId: id, caseId: id.nullable().default(null), title: z.string().trim().min(2).max(180), notes: z.string().trim().max(4000).default(''),
  installments: z.array(z.object({ amountCents: amount, dueOn: civilDate })).min(1).max(120), idempotencyKey: key,
}).refine(v => v.installments.reduce((sum, row) => sum + row.amountCents, 0) <= 99_999_999_999, 'O total excede o valor permitido.');
export const receiveHonorarioInput = z.object({ installmentId: id, amountCents: amount, receivedOn: civilDate, method: paymentMethod, notes: z.string().trim().max(2000).default(''), idempotencyKey: key });
export const reverseHonorarioInput = z.object({ receiptId: id, reason: z.string().trim().min(3).max(1000), idempotencyKey: key, approvalId: z.string().uuid().optional() });
export const cancelHonorarioInput = z.object({ agreementId: id, reason: z.string().trim().min(3).max(1000), idempotencyKey: key, approvalId: z.string().uuid().optional() });

export type HonorariosView = (typeof honorariosViews)[number];
export type HonorarioInstallment = z.output<typeof honorarioInstallmentDto>;
export type HonorarioReceipt = z.output<typeof honorarioReceiptDto>;
export type HonorarioDetailBase = z.output<typeof honorarioDetailBase>;
export type HonorariosList = z.output<typeof honorariosListDto>;
export type HonorariosOptions = z.output<typeof honorariosOptionsDto>;
export type PaymentMethod = z.output<typeof paymentMethod>;

/**
 * How a proposal priced an agreement, as the web's "Formação dos honorários" reads it. The web validates the full
 * pricing (with the OAB catalog); this is the part a screen shows, and the web checks its pricing still fits it.
 */
export type HonorarioPricing = {
  contractedCents: number; contingentCents: number; totalCents: number; warnings: string[];
  components: { label: string; formula: string; totalCents: number }[];
  terms: { scope: string; paymentTerms: string; justification: string; allocations: { name: string; percent: string }[] };
  reference: { uf: string; code: string; label: string; fixedCents: number; percent: string; source: string } | null;
};
/** An agreement as `get` answers it, with the proposal's pricing when it came from one. */
export type HonorarioDetailView = Omit<HonorarioDetailBase, 'agreement'> & { agreement: HonorarioDetailBase['agreement'] & { pricing: HonorarioPricing | null } };
/** The case's installments, as `/api/cases/<id>/honorarios` answers them, fifty at a time. */
export type CaseHonorarios = {
  total: number; summary: { totalCents: number; receivedCents: number; pendingCents: number };
  installments: Pick<HonorarioInstallment, 'id' | 'agreementId' | 'title' | 'number' | 'installmentCount' | 'dueOn' | 'amountCents' | 'receivedCents' | 'pendingCents' | 'status' | 'overdue' | 'canManage'>[];
};

/** The web's words for the installments' tabs, the payment methods and an installment's situation. */
export const honorariosViewLabels: Record<HonorariosView, string> = { pending: 'A receber', received: 'Recebidos', cancelled: 'Cancelados' };
export const paymentMethodLabels: Record<PaymentMethod, string> = { pix: 'Pix', transfer: 'Transferência', cash: 'Dinheiro', card: 'Cartão', boleto: 'Boleto', other: 'Outro' };
export const installmentStatusLabels: Record<HonorarioInstallment['status'], string> = { pending: 'A receber', partial: 'Recebida em parte', received: 'Recebida', cancelled: 'Cancelada' };

const MAX_CENTS = 99_999_999_999;
const MAX_INSTALLMENTS = 120;

/** "R$ 1.234,56". */
export const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value / 100);
/** Cents as a person types them: "1234,56". */
export const amountInput = (value: number) => (value / 100).toFixed(2).replace('.', ',');
/** "2026-11-05" as "05/11/2026". */
export const dateLabel = (day: string) => day.split('-').reverse().join('/');

/** "R$ 1.234,5" or "1234,56" as cents, or null when it is not a positive amount within the limit. */
export function parseAmount(text: string): number | null {
  const value = text.trim().replace(/^R\$\s*/, '');
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(value)) return null;
  const [whole = '', fraction = ''] = value.replace(/\./g, '').split(',');
  const total = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(total) && total > 0 && total <= MAX_CENTS ? total : null;
}

export type InstallmentDraft = { amount: string; dueOn: string };

/** The total split month by month from the first due date; the last installment takes the remainder. */
export function monthlySchedule(totalCents: number, count: number, firstDate: string): InstallmentDraft[] {
  if (!Number.isSafeInteger(totalCents) || totalCents < count || totalCents > MAX_CENTS || !Number.isInteger(count) || count < 1 || count > MAX_INSTALLMENTS || !civilDate.safeParse(firstDate).success) return [];
  const [year = 0, month = 0, day = 0] = firstDate.split('-').map(Number);
  if (year * 12 + month - 1 + count - 1 >= 10000 * 12) return [];
  return Array.from({ length: count }, (_, index) => {
    const absoluteMonth = year * 12 + month - 1 + index;
    const nextYear = Math.floor(absoluteMonth / 12);
    const nextMonth = absoluteMonth % 12 + 1;
    const leap = nextYear % 4 === 0 && (nextYear % 100 !== 0 || nextYear % 400 === 0);
    const monthDays = nextMonth === 2 ? leap ? 29 : 28 : [4, 6, 9, 11].includes(nextMonth) ? 30 : 31;
    const dueOn = `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-${String(Math.min(day, monthDays)).padStart(2, '0')}`;
    const value = Math.floor(totalCents / count) + (index === count - 1 ? totalCents % count : 0);
    return { amount: amountInput(value), dueOn };
  });
}
