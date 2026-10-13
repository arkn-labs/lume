import { z } from 'zod';
import { basis, date, index, interest, moneyCents, month, rate } from './primitives';

const interval = { from: date, until: date };
export const advanced = z.object({
  correctionPeriods: z.array(z.object({ ...interval, index })).max(120),
  interestPeriods: z.array(z.object({ ...interval, interest })).max(120),
  expenses: z.array(z.object({ description: z.string().min(1).max(120), dueOn: date, amountCents: moneyCents.positive(), index })).max(120),
  charges: z.array(z.object({ description: z.string().min(1).max(120), type: z.enum(['fine', 'fee']), basis: z.enum(['principal', 'principal-interest', 'balance']), value: z.discriminatedUnion('kind', [z.object({ kind: z.literal('fixed'), amountCents: moneyCents }), z.object({ kind: z.literal('percent'), percent: rate })]) })).max(30),
});
const pensionBase = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('fixed'), amountCents: moneyCents.positive() }),
  z.object({ kind: z.literal('income'), percent: rate, incomeCents: moneyCents.positive() }),
  z.object({ kind: z.literal('minimum-wage'), percent: rate }),
]);
export const pensionGeneration = z.object({
  firstMonth: month, lastMonth: month, dueDay: z.number().int().min(1).max(31),
  periods: z.array(z.object({ fromMonth: month, untilMonth: month, base: pensionBase, floorCents: moneyCents, unemployedAmountCents: moneyCents, unemployed: z.boolean() })).min(1).max(120),
  minimumWages: z.array(z.object({ month, amountCents: moneyCents.positive(), source: z.url(), edition: z.string().min(1).max(120) })).max(240),
  thirteenth: z.discriminatedUnion('kind', [z.object({ kind: z.literal('none') }), z.object({ kind: z.literal('explicit'), dueMonth: z.number().int().min(1).max(12), amounts: z.array(z.object({ year: z.number().int().min(1900).max(2100), amountCents: moneyCents.positive(), basis })).max(201) })]),
});
export const rentGeneration = z.object({
  firstMonth: month, lastMonth: month, dueDay: z.number().int().min(1).max(31), contractStart: date,
  baseCents: moneyCents.positive(), firstAdjustment: date, intervalMonths: z.number().int().min(12).max(120),
  adjustment: z.discriminatedUnion('kind', [z.object({ kind: z.literal('fixed'), percent: rate }), z.object({ kind: z.literal('index'), index: z.enum(['ipca', 'inpc']), negative: z.enum(['apply', 'floor-zero']) })]),
});
export const revisionContract = z.object({
  number: z.string().min(1).max(120), signedOn: date, firstDueOn: date, person: z.enum(['PF', 'PJ']), institution: z.string().min(1).max(180),
  regime: z.literal('monthly-fixed'), graceMonths: z.number().int().min(0).max(60),
  graceInterest: z.enum(['capitalize', 'none']), financedChargesCents: moneyCents, alternativeFinancedChargesCents: moneyCents,
  monthlyChargeCents: moneyCents, alternativeMonthlyChargeCents: moneyCents,
  payments: z.array(z.object({ installment: z.number().int().min(1).max(600), amountCents: moneyCents, paidOn: date })).max(600),
});
const quantity = z.string().regex(/^\d{1,5}(\.\d{1,6})?$/);
export const laborComponent = z.discriminatedUnion('kind', [
  z.object({ kind: z.enum(['overtime', 'on-call', 'night', 'intra-interval', 'inter-interval']), hours: quantity, divisor: z.number().int().min(1).max(300), premiumPercent: rate, salaryCents: moneyCents.positive(), periodEnd: date, basis }),
  z.object({ kind: z.enum(['insalubrity', 'danger']), baseCents: moneyCents.positive(), percent: rate, months: quantity, periodEnd: date, basis }),
  z.object({ kind: z.literal('dsr'), variableCents: moneyCents, workDays: z.number().int().min(1).max(31), restDays: z.number().int().min(0).max(31), periodEnd: date, basis }),
  z.object({ kind: z.enum(['art467', 'art477']), baseCents: moneyCents, periodEnd: date, basis }),
  z.object({ kind: z.enum(['family', 'food', 'transport', 'unemployment', 'commissions', 'other']), amountCents: moneyCents, periodEnd: date, basis }),
]);
export const laborExpansion = z.object({
  components: z.array(laborComponent).max(240),
  reflections: z.array(z.object({ component: z.number().int().min(1).max(240), kind: z.enum(['thirteenth', 'vacation', 'notice', 'fgts']), fraction: quantity, basis })).max(480),
  vacationDoublePeriods: z.number().int().min(0).max(10),
});
