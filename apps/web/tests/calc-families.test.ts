import assert from 'node:assert/strict';
import test from 'node:test';
import { calculate, reproduce, requiredObservations } from '../src/lib/calc/engine';
import { calculationInput, type Observation, type CalculationInput } from '../src/lib/calc/contracts';
import { CONTRIBUTION_TABLES, PASEP_RATES, PENAL_RULES } from '../src/lib/calc/reference-tables';
import { superDebtExample, divorceExample, rmcExample, pasepExample, inssExample, ceilingExample, fgtsExample, progressionExample, dosimetryExample } from './fixtures/calc-families';

const obs = (series: Observation['series'], month: string, value: string): Observation => ({ series, month, value, fetchedAt: '2026-10-13T00:00:00Z', source: 'https://www.bcb.gov.br' });
test('super-debt produces a complete creditor plan and detects capacity overflow', () => {
  const result = calculate(superDebtExample);
  assert.equal(result.totalCents, 1200000); assert.equal(result.schedule?.[0].paymentCents, 100000);
  assert.deepEqual(result.outcome, { kind: 'plan', capacityCents: 150000, maxInstallmentCents: 100000, affordable: true });
  assert.equal(calculate({ ...superDebtExample, protectedCents: 410000, monthlyPercent: '1' }).schedule?.[0].paymentCents, 106619);
  assert.equal(calculationInput.safeParse({ ...superDebtExample, installments: 61 }).success, false);
  assert.equal(calculationInput.safeParse({ ...superDebtExample, mode: 'compulsory', firstDueOn: '2025-07-01' }).success, false);
});
test('partition computes net shares, compensation and nullable separation consistently', () => {
  const result = calculate(divorceExample);
  assert.equal(result.totalCents, 50000000);
  assert.deepEqual(result.outcome, { kind: 'partition', personACents: 25000000, personBCents: 25000000, compensationCents: 17000000 });
  const changed = calculate({ ...divorceExample, regimes: [...divorceExample.regimes, { effectiveOn: '2021-01-01', regime: 'separation', basis: 'Alteração judicial eficaz sem retroatividade' }], items: [{ ...divorceExample.items[0], valueCents: 20000000 }, { ...divorceExample.items[1], acquiredOn: '2022-01-01', valueCents: 30000000, classification: 'b-private' }] });
  assert.equal(changed.outcome?.kind === 'partition' && changed.outcome.personACents, 10000000);
  assert.equal(changed.outcome?.kind === 'partition' && changed.outcome.personBCents, 40000000);
});
test('RMC chronological conversion preserves unpaid balance and only refunds surplus', () => {
  assert.equal(calculate(rmcExample).totalCents, 18590);
  assert.equal(calculate({ ...rmcExample, restitution: 'double', doublingBasis: 'judicial-title' }).totalCents, 37180);
  const restitution = calculate({ ...rmcExample, scenario: { kind: 'restitution', offsetPrincipalCents: 100000 }, restitution: 'double', doublingBasis: 'judicial-title' });
  assert.equal(restitution.totalCents, 140000);
  assert.throws(() => calculate({ ...rmcExample, entries: [rmcExample.entries[1]] }), /conversão exige/);
  assert.throws(() => calculate({ ...rmcExample, entries: [{ ...rmcExample.entries[0], dueOn: '2024-12-20' }] }), /mês seguinte/);
});
test('PASEP multiplies official components and replays frozen rates after catalog changes', () => {
  const result = calculate(pasepExample);
  assert.equal(result.totalCents, 14930); // 1.02267 × 1.06021 × 1.06 × 1,000 = 1,149.30.
  const table = PASEP_RATES.find(row => row.exercise === 1999);
  assert.ok(table); const old = table.update;
  try { table.update = '0'; assert.equal(reproduce(pasepExample, result).totalCents, 14930); }
  finally { table.update = old; }
  assert.equal(calculationInput.safeParse({ ...pasepExample, years: [] }).success, false);
});
test('historical nominal balances preserve centavos beyond the safe integer range', () => {
  const result = calculate({ ...pasepExample, firstExercise: 1986, lastExercise: 1986, initialBalance: '10000000000000001', observedFinalCents: 0, years: [{ ...pasepExample.years[0], exercise: 1986 }] });
  assert.equal(result.rows[0].quantity, '35824480576000003.58'); // 3.37432 × 1.06168 × nominal opening balance.
  assert.equal(result.totalCents, 1302708384); // Nominal transitions truncate in 1989, 1993 and 1994.
});
test('INSS refund reproduces IBGE February/March 2025 with explicit eligibility and partial refunds', () => {
  const observations = [obs('ipca', '2025-02', '1.31'), obs('ipca', '2025-03', '0.56')];
  assert.equal(calculate(inssExample, observations).totalCents, 20244);
  assert.equal(calculate({ ...inssExample, payments: [{ installment: 1, paidOn: '2025-04-01', amountCents: 5000 }] }, observations).totalCents, 15244);
  assert.throws(() => calculate(inssExample), /IPCA ausente/);
  assert.equal(calculationInput.safeParse({ ...inssExample, restitution: 'double' }).success, false);
});
test('RGPS ceiling uses each band, link order, distinct 13th and frozen tables', () => {
  const result = calculate(ceilingExample);
  assert.equal(result.totalCents, 29493); // 1,283.00 actually paid − 988.07 due.
  assert.equal(result.rows[1].principalCents, 34657);
  assert.equal(calculate({ ...ceilingExample, competencies: [ceilingExample.competencies[0], { ...ceilingExample.competencies[0], category: 'thirteenth' }] }).totalCents, 58986);
  const table = CONTRIBUTION_TABLES.at(-1); assert.ok(table); const old = table.limits;
  try { table.limits = [1, 2, 3, 4]; assert.equal(reproduce(ceilingExample, result).totalCents, 29493); } finally { table.limits = old; }
  assert.throws(() => calculate({ ...ceilingExample, window: 'all-documented', competencies: [{ ...ceilingExample.competencies[0], month: '2020-01', paidOn: '2020-01-31' }], asOf: '2020-01-31' }), /tabela oficial indisponível/);
});
test('individual RGPS keeps company withholding and own work at different rates', () => {
  const input = { ...ceilingExample, regime: 'individual-company-and-own', competencies: [{ ...ceilingExample.competencies[0], links: [{ name: 'Empresa', category: 'company-11', salaryCents: 500000, paidCents: 55000 }, { name: 'Próprio', category: 'own-20', salaryCents: 600000, paidCents: 120000 }] }] } satisfies CalculationInput;
  assert.equal(calculate(input).totalCents, 50489);
});
test('FGTS annual equivalent is 3% over 12 months, without presuming retrospective entitlement', () => {
  const observations = requiredObservations(fgtsExample).map(need => obs(need.series, need.month, '0'));
  assert.equal(calculate(fgtsExample, observations).totalCents, 30000);
  assert.throws(() => calculate(fgtsExample), /IPCA ausente/);
  const jam = { ...fgtsExample, method: 'jam-with-bases', deposits: [], jam: [{ month: '2025-01', eligibleBalanceCents: 1000000, creditedCents: 2466, source: 'Saldo-base e coeficiente do extrato conferidos' }] } satisfies CalculationInput;
  assert.equal(calculate(jam, [obs('ipca', '2025-01', '0')]).totalCents, 0);
});
test('progression counts inclusively, handles leap day, remissions and confirmed fault resets', () => {
  assert.deepEqual(calculate(progressionExample).outcome, { kind: 'progression', eligibleOn: '2025-08-28', requiredDays: 240, regimeTo: 'semiaberto' });
  const leap = { ...progressionExample, baseOn: '2024-02-28', sentences: [{ ...progressionExample.sentences[0], remainingDays: 18, rule: 'lep-1984', fraction: { numerator: 1, denominator: 6 } }] } satisfies CalculationInput;
  const leapResult = calculate(leap);
  assert.equal(leapResult.outcome?.kind === 'progression' && leapResult.outcome.eligibleOn, '2024-03-01');
  const fault = calculate({ ...progressionExample, faults: [{ on: '2025-02-01', remainingDays: [1000], basis: 'Falta grave reconhecida, saldo confirmado' }] });
  assert.equal(fault.outcome?.kind === 'progression' && fault.outcome.eligibleOn, '2025-08-19');
  const remitted = calculate({ ...progressionExample, detractionDays: 10, remissions: [{ on: '2025-01-01', workedDays: 30, studyHours: 0, studyDays: 0, completedStudy: false, completionStudyDays: 0, otherRecognizedDays: 0, lostDays: 0, basis: 'Remição judicial de dez dias' }] });
  assert.equal(remitted.outcome?.kind === 'progression' && remitted.outcome.eligibleOn, '2025-08-08');
});
test('new penal editions require their explicit supported rational fractions', () => {
  const input = { ...progressionExample, baseOn: '2026-04-01', sentences: [{ ...progressionExample.sentences[0], crimeOn: '2026-03-25', remainingDays: 1000, rule: 'lei-15358-2026', fraction: { numerator: 7, denominator: 10 } }] } satisfies CalculationInput;
  const result = calculate(input);
  assert.equal(result.outcome?.kind === 'progression' && result.outcome.eligibleOn, '2028-02-29');
  assert.equal(calculationInput.safeParse({ ...input, sentences: [{ ...input.sentences[0], fraction: { numerator: 2, denominator: 5 } }] }).success, false);
});
test('dosimetry preserves three phases, minimum in phase two, contest cap and fine date', () => {
  const result = calculate(dosimetryExample);
  assert.deepEqual(result.outcome, { kind: 'sentence', days: 700, fineCents: 91080 });
  const mitigated = calculate({ ...dosimetryExample, crimes: [{ ...dosimetryExample.crimes[0], baseMethod: 'explicit', secondPhase: [{ type: 'decrease', fraction: { numerator: 1, denominator: 6 }, basis: 'Atenuante reconhecida no título' }] }] });
  assert.equal(mitigated.outcome?.kind === 'sentence' && mitigated.outcome.days, 480);
  const first = { ...dosimetryExample.crimes[0], baseMethod: 'explicit', maximumDays: 720, adverseCircumstances: 0, secondPhase: [], thirdPhase: [], fine: undefined } satisfies Extract<CalculationInput, { kind: 'dosimetry' }>['crimes'][number];
  const contest = calculate({ ...dosimetryExample, contest: { kind: 'formal', fraction: { numerator: 1, denominator: 2 } }, crimes: [first, { ...first, minimumDays: 120, maximumDays: 120, explicitBaseDays: 120 }] });
  assert.equal(contest.outcome?.kind === 'sentence' && contest.outcome.days, 840);
  assert.equal(calculationInput.safeParse({ ...dosimetryExample, crimes: [{ ...dosimetryExample.crimes[0], fine: { ...dosimetryExample.crimes[0].fine, fractionOfMinimumWage: { numerator: 1, denominator: 0 } } }] }).success, false);
});

test('review regressions: negative aquestos remain personal and allocations stay explicit', () => {
  const input = { ...divorceExample, regimes: [{ ...divorceExample.regimes[0], regime: 'aquestos' as const }], items: [{ ...divorceExample.items[2], classification: 'a-aquesto' as const, valueCents: 10000000 }] };
  assert.deepEqual(calculate(input).outcome, { kind: 'partition', personACents: -10000000, personBCents: 0, compensationCents: 0 });
  const positive = { ...input, items: [{ ...input.items[0], type: 'asset' as const, valueCents: 40000000 }, { ...input.items[0], classification: 'b-aquesto' as const, type: 'asset' as const, valueCents: 10000000, allocatedTo: 'b' as const }] };
  assert.deepEqual(calculate(positive).outcome, { kind: 'partition', personACents: 25000000, personBCents: 25000000, compensationCents: 15000000 });
});
test('review regressions: phase two compensates and continued crimes respect material cap', () => {
  const crime = { ...dosimetryExample.crimes[0], minimumDays: 120, maximumDays: 2160, explicitBaseDays: 900, baseMethod: 'explicit' as const, thirdPhase: [], fine: undefined, secondPhase: [{ type: 'increase' as const, fraction: { numerator: 1, denominator: 6 }, basis: 'Agravante compensável reconhecida' }, { type: 'decrease' as const, fraction: { numerator: 1, denominator: 6 }, basis: 'Atenuante compensável reconhecida' }] };
  assert.deepEqual(calculate({ ...dosimetryExample, crimes: [crime] }).outcome, { kind: 'sentence', days: 900, fineCents: 0 });
  assert.deepEqual(calculate({ ...dosimetryExample, crimes: [{ ...crime, secondPhase: [...crime.secondPhase].reverse() }] }).outcome, { kind: 'sentence', days: 900, fineCents: 0 });
  assert.deepEqual(calculate({ ...dosimetryExample, crimes: [{ ...crime, explicitBaseDays: 720, secondPhase: [] }, { ...crime, explicitBaseDays: 120, secondPhase: [] }], contest: { kind: 'continued', fraction: { numerator: 2, denominator: 3 } } }).outcome, { kind: 'sentence', days: 840, fineCents: 0 });
});
test('review regressions: remissions conserve remainders, limit losses and freeze fractions', () => {
  const event = { on: '2025-01-01', workedDays: 32, studyHours: 0, studyDays: 0, completedStudy: false, completionStudyDays: 0, otherRecognizedDays: 0, lostDays: 0, basis: 'Trabalho reconhecido em decisão' };
  const result = calculate({ ...progressionExample, remissions: [event, { ...event, on: '2025-01-02', workedDays: 31 }] });
  assert.equal(result.outcome?.kind === 'progression' && result.outcome.eligibleOn, '2025-08-07');
  assert.throws(() => calculate({ ...progressionExample, remissions: [{ ...event, workedDays: 90, lostDays: 11 }] }), /um terço/);
  const original = calculate(progressionExample), fractions = PENAL_RULES['lei-13964-2019'].fractions;
  try { PENAL_RULES['lei-13964-2019'].fractions = []; assert.deepEqual(reproduce(progressionExample, original), original); }
  finally { PENAL_RULES['lei-13964-2019'].fractions = fractions; }
});
test('review regressions: double refund has explicit time scope; FGTS includes origin month', () => {
  const refundInput = { ...inssExample, regime: 'judicial' as const, restitution: 'double' as const, doublingBasis: 'objective-good-faith-post2021' as const, index: 'none' as const, entries: [{ ...inssExample.entries[0], dueOn: '2021-03-30' }, { ...inssExample.entries[1], dueOn: '2021-03-31' }] };
  assert.equal(calculate(refundInput).totalCents, 30000);
  assert.equal(calculate({ ...refundInput, doublingBasis: 'judicial-title' }).totalCents, 40000);
  const input = { ...fgtsExample, asOf: '2025-02-01' };
  const result = calculate(input, [obs('ipca', '2025-01', '1')]);
  assert.equal(result.totalCents, 12491); // 1,000,000 × 1.01 × 1.03^(1/12) − 1,000,000.
});
