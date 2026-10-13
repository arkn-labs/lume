import { z } from 'zod';

export const moneyCents = z.number().int().min(0).max(99_999_999_999);
export const date = z.iso.date().refine(value => value >= '1900-01-01' && value <= '2100-12-31', 'Use uma data entre 1900 e 2100.');
export const rate = z.string().regex(/^\d{1,3}(\.\d{1,6})?$/, 'Informe uma taxa entre 0 e 100, com até seis casas decimais.').refine(value => Number(value) <= 100, 'A taxa não pode exceder 100%.');
export const basis = z.string().trim().min(5).max(2000);
export const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const interest = z.discriminatedUnion('kind', [z.object({ kind: z.literal('none') }), z.object({ kind: z.literal('monthly'), percent: rate }), z.object({ kind: z.literal('legal') })]);
export const index = z.enum(['none', 'ipca', 'inpc']);
export const installment = z.object({ key: z.string().max(80).optional(), description: z.string().trim().min(1).max(120), dueOn: date, interestFrom: date.optional(), amountCents: moneyCents.positive() });
export const payment = z.object({ installment: z.number().int().min(1).max(240), paidOn: date, amountCents: moneyCents.positive() });
