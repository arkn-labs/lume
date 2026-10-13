import { z } from 'zod';
import { basis, date, installment, moneyCents, month, rate } from './primitives';
import { monetaryShape } from './monetary-contracts';

const label = z.string().trim().min(1).max(180);
const days = z.number().int().min(0).max(365_000);
const rational = z.object({ numerator: z.number().int().min(0).max(1000), denominator: z.number().int().min(1).max(1000) });
const doublingBasis = z.enum(['judicial-title', 'bad-faith-proven', 'objective-good-faith-post2021']).optional();
export const superDebtInput = z.object({ kind: z.literal('super-debt'), mode: z.enum(['simulation', 'consensual', 'compulsory']), incomeCents: moneyCents.positive(), protectedCents: moneyCents, otherObligationsCents: moneyCents, firstDueOn: date, homologatedOn: date, installments: z.number().int().min(1).max(60), monthlyPercent: rate, basis,
  debts: z.array(z.object({ creditor: label, description: label, category: z.enum(['consumer', 'secured', 'mortgage', 'rural', 'fraud']), balanceCents: moneyCents.positive(), correctedPrincipalCents: moneyCents.positive(), currentMonthlyCents: moneyCents, principalSource: basis })).min(1).max(120),
});
export const divorceInput = z.object({ kind: z.literal('divorce'), personA: label, personB: label, unionOn: date, separatedOn: date.nullable(), asOf: date,
  regimes: z.array(z.object({ effectiveOn: date, regime: z.enum(['partial', 'universal', 'separation', 'aquestos']), basis })).min(1).max(20),
  items: z.array(z.object({ description: label, acquiredOn: date, type: z.enum(['asset', 'debt']), valueCents: moneyCents, classification: z.enum(['common', 'a-private', 'b-private', 'a-aquesto', 'b-aquesto']), percentA: rate, allocatedTo: z.enum(['a', 'b']), basis })).min(1).max(240),
  children: z.array(z.object({ name: label, birthOn: date })).max(30),
  support: z.array(z.object({ payer: label, beneficiary: label, monthlyCents: moneyCents, basis })).max(30),
});
export const rmcInput = z.object({ kind: z.literal('rmc'), ...monetaryShape, credit: z.enum(['rmc-217', 'rcc-268']), signedOn: date, number: label, institution: label, legalBasis: basis, restitution: z.enum(['simple', 'double']), doublingBasis,
  scenario: z.discriminatedUnion('kind', [z.object({ kind: z.literal('restitution'), offsetPrincipalCents: moneyCents }), z.object({ kind: z.literal('conversion'), principalCents: moneyCents.positive(), monthlyPercent: rate, rateSource: basis })]),
  entries: z.array(installment.extend({ amountCents: moneyCents })).min(1).max(240),
});
export const inssRefundInput = z.object({ kind: z.literal('inss-refund'), ...monetaryShape, regime: z.enum(['ordinary', 'judicial', 'administrative-2025']), restitution: z.enum(['simple', 'double']), doublingBasis, legalBasis: basis,
  discountDetails: z.array(z.object({ installment: z.number().int().min(1).max(240), code: label, entity: label, basis })).min(1).max(240),
  agreement: z.object({ offeredPercent: rate, basis }).optional(),
});
export const ceilingInput = z.object({ kind: z.literal('contribution-ceiling'), regime: z.enum(['employee-progressive', 'individual-company-and-own']), asOf: date, requestedOn: date, window: z.enum(['all-documented', 'five-years']), basis,
  competencies: z.array(z.object({ month, category: z.enum(['regular', 'thirteenth']), paidOn: date, links: z.array(z.object({ name: label, category: z.enum(['employee', 'company-11', 'own-20']), salaryCents: moneyCents, paidCents: moneyCents })).min(1).max(30) })).min(1).max(240),
});
export const pasepInput = z.object({ kind: z.literal('pasep'), registration: label, firstExercise: z.number().int().min(1976).max(2019), lastExercise: z.number().int().min(1976).max(2019), initialBalance: z.string().regex(/^\d{1,18}(\.\d{1,4})?$/), observedFinalCents: moneyCents, basis,
  years: z.array(z.object({ exercise: z.number().int().min(1976).max(2019), deposits: z.string().regex(/^\d{1,18}(\.\d{1,4})?$/), withdrawals: z.string().regex(/^\d{1,18}(\.\d{1,4})?$/), contestedWithdrawals: z.string().regex(/^\d{1,18}(\.\d{1,4})?$/), statementSource: basis })).min(1).max(44),
});
export const fgtsInput = z.object({ kind: z.literal('fgts-history'), mode: z.enum(['economic-comparison', 'judicial-title']), method: z.enum(['deposits', 'jam-with-bases']), asOf: date, index: z.enum(['ipca', 'inpc']), annualPercent: z.enum(['3', '4', '5', '6']), basis, observedFinalCents: moneyCents,
  deposits: z.array(z.object({ description: label, dueOn: date, amountCents: moneyCents.positive() })).max(240),
  jam: z.array(z.object({ month, eligibleBalanceCents: moneyCents.positive(), creditedCents: moneyCents, source: basis })).max(240),
});
export const progressionInput = z.object({ kind: z.literal('progression'), baseOn: date, regime: z.enum(['closed', 'semiopen']), strategy: z.enum(['weighted-lapse', 'art76-sequential']), basis, detractionDays: days,
  sentences: z.array(z.object({ description: label, crimeOn: date, remainingDays: days.positive(), rule: z.enum(['lep-1984', 'lei-11464-2007', 'lei-13769-2018', 'lei-13964-2019', 'lei-14994-2024', 'lei-15358-2026', 'lei-15402-2026', 'judicial-title']), fraction: rational, basis })).min(1).max(50),
  suspensions: z.array(z.object({ from: date, until: date, basis })).max(120),
  remissions: z.array(z.object({ on: date, workedDays: days, studyHours: z.number().int().min(0).max(1_000_000), studyDays: days, completedStudy: z.boolean(), completionStudyDays: days.default(0), otherRecognizedDays: days, lostDays: days, basis })).max(120),
  faults: z.array(z.object({ on: date, remainingDays: z.array(days).min(1).max(50), basis })).max(30),
});
const criminalSentence = z.object({ description: label, crimeOn: date, minimumDays: days.positive(), maximumDays: days.positive(), baseMethod: z.enum(['explicit', 'eighth-range', 'sixth-minimum']), explicitBaseDays: days, adverseCircumstances: z.number().int().min(0).max(8),
  secondPhase: z.array(z.object({ type: z.enum(['increase', 'decrease']), fraction: rational, basis })).max(30),
  thirdPhase: z.array(z.object({ type: z.enum(['increase', 'decrease']), fraction: rational, basis })).max(30),
  fine: z.object({ days: z.number().int().min(10).max(360), fractionOfMinimumWage: rational, minimumWageCents: moneyCents.positive(), source: z.url() }).optional(), basis,
});
export const dosimetryInput = z.object({ kind: z.literal('dosimetry'), crimes: z.array(criminalSentence).min(1).max(30), contest: z.discriminatedUnion('kind', [z.object({ kind: z.literal('material') }), z.object({ kind: z.literal('formal'), fraction: rational }), z.object({ kind: z.literal('continued'), fraction: rational })]), basis });
export const familySchemas = [superDebtInput, divorceInput, rmcInput, inssRefundInput, ceilingInput, pasepInput, fgtsInput, progressionInput, dosimetryInput];
