import assert from 'node:assert/strict';
import test from 'node:test';
import { documentValue } from '../src/lib/calc/document-values';
import { z } from 'zod';
import { calculate as legacyCalculate } from '../src/lib/calc/legacy-engine';
import { laborExpansion } from '../src/lib/calc/advanced-contracts';
import { calculate, reproduce } from '../src/lib/calc/engine';
import { generatePension, generateRent, preservePayments } from '../src/lib/calc/generation';
import { calculationInput, type CalculationInput, type Observation } from '../src/lib/calc/contracts';

const debt = { kind: 'correction', asOf: '2025-03-01', entries: [{ description: 'Principal', dueOn: '2025-01-01', amountCents: 100000 }], payments: [], index: 'none', interest: { kind: 'monthly', percent: '1' }, penaltyPercent: '0' } satisfies CalculationInput;
test('document extraction converts literal currency deterministically and never accepts AI cents', () => {
  assert.equal(documentValue('R$ 1.234,56', 'amountCents', z.toJSONSchema(z.number())), 123456);
  assert.equal(documentValue('0,00', 'amountCents', z.toJSONSchema(z.number())), 0);
  assert.throws(() => documentValue(123456, 'amountCents', z.toJSONSchema(z.number())));
  assert.throws(() => documentValue('1.234,567', 'amountCents', z.toJSONSchema(z.number())));
  const component = { kind: 'insalubrity', baseCents: '1.000,00', percent: '20', months: '2', periodEnd: '2025-01-31', basis: 'Base documental conferida' };
  const converted = documentValue(component, 'expansion.components.0', z.toJSONSchema(laborExpansion.shape.components.element));
  assert.deepEqual(converted, { ...component, baseCents: 100000 });
});
test('advanced Taxa Legal follows BCB pro rata with six decimals and preserves old method', () => {
  const input = { ...debt, asOf: '2024-08-31', entries: [{ ...debt.entries[0], dueOn: '2024-08-30', amountCents: 100000 }], interest: { kind: 'legal' }, advanced: { correctionPeriods: [], interestPeriods: [], expenses: [], charges: [] } } satisfies CalculationInput;
  const observation = { series: 'legal', month: '2024-08', value: '0.605306', source: 'https://www.bcb.gov.br', fetchedAt: '2026-10-13T00:00:00Z' } satisfies Observation;
  assert.equal(calculate(input, [observation]).totalCents, 100020);
  const large = calculate({ ...input, entries: [{ ...input.entries[0], amountCents: 50000000000 }] }, [observation]);
  assert.equal(large.totalCents, 50009763000); // 0.605306 / 31 = 0.019526% after six-place rounding.
  const legacyInput = { ...input, advanced: undefined };
  const legacy = legacyCalculate(legacyInput, [observation]);
  assert.equal(legacy.engineVersion, '2026.10.1');
  assert.deepEqual(reproduce(legacyInput, legacy), legacy);
});
const advanced = { correctionPeriods: [], interestPeriods: [{ from: '2025-02-01', until: '2025-03-01', interest: { kind: 'monthly', percent: '2' } }], expenses: [{ description: 'Custas', dueOn: '2025-01-01', amountCents: 10000, index: 'none' }], charges: [{ description: 'Honorários', type: 'fee', basis: 'principal-interest', value: { kind: 'percent', percent: '10' } }] } satisfies NonNullable<Extract<CalculationInput, { kind: 'correction' }>['advanced']>;
test('advanced periods use the cash timeline and fixed expense/fee bases independently', () => {
  // Jan: 1,000 interest; pay 51,000 on Feb 1 leaves principal 50,000.
  // Feb: 1,000 interest; expense 10,000; fee 10% of 51,000 = 5,100.
  const result = calculate({ ...debt, advanced, payments: [{ installment: 1, paidOn: '2025-02-01', amountCents: 51000 }] });
  assert.equal(result.totalCents, 66100);
  assert.equal(result.rows.at(-1)?.totalCents, 5100);
  assert.deepEqual(reproduce({ ...debt, advanced, payments: [{ installment: 1, paidOn: '2025-02-01', amountCents: 51000 }] }, result), result);
  assert.equal(calculationInput.safeParse({ ...debt, advanced: { ...advanced, interestPeriods: [advanced.interestPeriods[0], advanced.interestPeriods[0]] } }).success, false);
});
test('index switches select the competence, missing series cannot be estimated', () => {
  const input = { ...debt, asOf: '2025-04-01', interest: { kind: 'none' }, advanced: { ...advanced, expenses: [], charges: [], interestPeriods: [], correctionPeriods: [{ from: '2025-02-01', until: '2025-03-01', index: 'ipca' }, { from: '2025-03-01', until: '2025-04-01', index: 'inpc' }] } } satisfies CalculationInput;
  const obs = (series: Observation['series'], month: string, value: string): Observation => ({ series, month, value, fetchedAt: '2025-04-01T00:00:00Z', source: 'https://www.bcb.gov.br' });
  assert.throws(() => calculate(input), /IPCA ausente/);
  assert.equal(calculate(input, [obs('ipca', '2025-02', '1'), obs('inpc', '2025-03', '2')]).totalCents, 103020);
});
test('pension regenerates vigencies, floor, unemployment and explicit 13th without losing payments', () => {
  const generation = { firstMonth: '2024-01', lastMonth: '2024-03', dueDay: 31, periods: [{ fromMonth: '2024-01', untilMonth: '2024-02', base: { kind: 'income', incomeCents: 300000, percent: '30' }, floorCents: 100000, unemployed: false, unemployedAmountCents: 50000 }, { fromMonth: '2024-03', untilMonth: '2024-03', base: { kind: 'fixed', amountCents: 100000 }, floorCents: 40000, unemployed: true, unemployedAmountCents: 50000 }], minimumWages: [], thirteenth: { kind: 'none' } } satisfies NonNullable<Extract<CalculationInput, { kind: 'pension' }>['generation']>;
  const entries = generatePension(generation);
  assert.deepEqual(entries.map(entry => [entry.dueOn, entry.amountCents]), [['2024-01-31', 100000], ['2024-02-29', 100000], ['2024-03-31', 50000]]);
  const payments = [{ installment: 2, paidOn: '2024-03-01', amountCents: 50000 }];
  const regenerated = generatePension({ ...generation, firstMonth: '2024-02' });
  assert.deepEqual(preservePayments(entries, regenerated, payments), [{ ...payments[0], installment: 1 }]);
  assert.throws(() => preservePayments(entries, entries.slice(2), payments), /pagamento foi retirada/);
  assert.throws(() => generatePension({ ...generation, periods: [] }), /Vigência ausente/);
  assert.throws(() => generatePension({ ...generation, periods: [{ ...generation.periods[0], untilMonth: '2024-03', base: { kind: 'minimum-wage', percent: '30' } }] }), /Salário mínimo/);
  const with13 = generatePension({ ...generation, thirteenth: { kind: 'explicit', dueMonth: 3, amounts: [{ year: 2024, amountCents: 70000, basis: 'Valor explícito do título' }] } });
  assert.equal(with13.at(-1)?.key, '2024-03:13'); assert.equal(with13.at(-1)?.amountCents, 70000);
});
test('rent contract adjustment precedes arrears and respects the anniversary', () => {
  const generation = { firstMonth: '2025-01', lastMonth: '2025-02', dueDay: 1, contractStart: '2024-01-01', baseCents: 100000, firstAdjustment: '2025-02-01', intervalMonths: 12, adjustment: { kind: 'fixed', percent: '10' } } satisfies NonNullable<Extract<CalculationInput, { kind: 'rent' }>['generation']>;
  const entries = generateRent(generation);
  assert.deepEqual(entries.map(entry => entry.amountCents), [100000, 110000]);
  const input = { ...debt, kind: 'rent', generation, entries, contractBasis: 'Contrato reajusta em fevereiro', annualAdjustmentPercent: '10', anniversary: '2025-02-01', interest: { kind: 'none' } } satisfies CalculationInput;
  const result = calculate(input);
  assert.equal(result.totalCents, 210000);
  assert.deepEqual(result.rows.filter(row => row.label.endsWith(' · principal')).map(row => row.principalCents), [100000, 110000]);
  assert.ok(result.notes.some(note => note.includes('já compõe a origem')));
  assert.throws(() => generateRent({ ...generation, adjustment: { kind: 'index', index: 'ipca', negative: 'apply' } }), /indisponível/);
});
test('manual advanced rent compounds only anniversaries through each due date and rounds once', () => {
  const input = { ...debt, kind: 'rent', interest: { kind: 'none' }, contractBasis: 'Reajuste fixo anual do aluguel-base', annualAdjustmentPercent: '10', anniversary: '2024-12-01', advanced: { correctionPeriods: [], interestPeriods: [], expenses: [], charges: [] } } satisfies CalculationInput;
  for (const [dueOn, expected] of [['2024-11-30', 100001], ['2024-12-01', 110001], ['2025-11-30', 110001], ['2025-12-01', 121001]] as const) {
    const scenario = { ...input, asOf: dueOn, entries: [{ description: 'Aluguel-base', dueOn, amountCents: 100001 }] };
    const result = calculate(scenario);
    assert.equal(result.totalCents, expected, dueOn);
    assert.equal(result.rows[0].principalCents, expected);
    assert.equal(legacyCalculate(scenario).totalCents, expected);
    assert.deepEqual(reproduce(scenario, result), result);
    assert.ok(result.notes.some(note => note.includes('aluguel-base anterior ao primeiro aniversário')));
    assert.ok(!result.notes.some(note => note.includes('já compõe a origem')));
  }
  assert.equal(calculate({ ...input, annualAdjustmentPercent: '50', asOf: '2025-12-01', entries: [{ description: 'Arredondamento', dueOn: '2025-12-01', amountCents: 101 }] }).totalCents, 227);
});
test('manual advanced rent applies arrears and partial payments to the adjusted principal', () => {
  const input = { ...debt, kind: 'rent', contractBasis: 'Reajuste fixo anual do aluguel-base', annualAdjustmentPercent: '10', anniversary: '2025-01-01', advanced: { correctionPeriods: [], interestPeriods: [], expenses: [], charges: [] }, payments: [{ installment: 1, paidOn: '2025-02-01', amountCents: 56100 }] } satisfies CalculationInput;
  // 110,000 adjusted principal + 1,100 January interest - 56,100 payment
  // leaves 55,000 principal; February interest is 550 cents.
  assert.equal(calculate(input).totalCents, 55550);
});
test('generated legacy installments retain partial payments and an explicit future interest start', () => {
  const generation = { firstMonth: '2025-01', lastMonth: '2025-01', dueDay: 1, periods: [{ fromMonth: '2025-01', untilMonth: '2025-01', base: { kind: 'fixed', amountCents: 100000 }, floorCents: 0, unemployed: false, unemployedAmountCents: 100000 }], minimumWages: [], thirteenth: { kind: 'none' } } satisfies NonNullable<Extract<CalculationInput, { kind: 'pension' }>['generation']>;
  const entries = [{ description: 'Parcela antiga sem chave', dueOn: '2025-01-01', interestFrom: '2025-02-01', amountCents: 100000 }];
  const payments = [{ installment: 1, paidOn: '2025-01-15', amountCents: 20000 }];
  assert.deepEqual(preservePayments(entries, generatePension(generation), payments), payments);
  const result = calculate({ ...debt, kind: 'pension', basis: 'Título informado com citação futura', asOf: '2025-02-01', entries, generation, payments });
  assert.equal(result.totalCents, 80000);
  assert.equal(result.rows.reduce((sum, row) => sum + row.interestCents, 0), 0);
  assert.throws(() => preservePayments([...entries, entries[0]], generatePension(generation), payments), /ambíguas/);
});
test('revision shows charges, capitalized grace and individual amortization', () => {
  const input = { kind: 'revision', principalCents: 100000, contractualMonthlyPercent: '1', alternativeMonthlyPercent: '0', installments: 2, paidInstallments: 0, system: 'sac', rateSource: 'Comparação independente SAC', contract: { number: 'A1', signedOn: '2024-12-01', firstDueOn: '2025-01-31', person: 'PF', institution: 'Banco informado', regime: 'monthly-fixed', graceMonths: 1, graceInterest: 'capitalize', financedChargesCents: 10000, alternativeFinancedChargesCents: 0, monthlyChargeCents: 1000, alternativeMonthlyChargeCents: 0, payments: [] } } satisfies CalculationInput;
  // 110,000 capital + 1% grace = 111,100. SAC interest 1,111 + 556.
  // Total contracted 114,767; alternative 100,000.
  const result = calculate(input);
  assert.equal(result.totalCents, 14767);
  assert.equal(result.schedule?.at(-1)?.balanceCents, 0);
  assert.equal(result.schedule?.[0].dueOn, '2025-02-28');
});
test('labor verbs and reflections are independent of termination basics', () => {
  const base = { kind: 'labor', salaryCents: 300000, salaryDays: 0, thirteenthMonths: 0, vacationMonths: 0, vacationPeriods: 0, noticeDays: 0, fgtsBaseCents: 0, termination: 'dismissal', deductionsCents: 0, basis: 'Bases conferidas no título' } satisfies CalculationInput;
  const components = [
    { kind: 'overtime', salaryCents: 220000, divisor: 220, hours: '10', premiumPercent: '50', periodEnd: '2025-01-31', basis: 'Horas conferidas' },
    { kind: 'on-call', salaryCents: 220000, divisor: 220, hours: '3', premiumPercent: '0', periodEnd: '2025-01-31', basis: 'Sobreaviso conferido' },
    { kind: 'night', salaryCents: 220000, divisor: 220, hours: '10', premiumPercent: '20', periodEnd: '2025-01-31', basis: 'Horas noturnas reduzidas' },
    { kind: 'dsr', variableCents: 15000, workDays: 25, restDays: 5, periodEnd: '2025-01-31', basis: 'Descansos conferidos' },
    { kind: 'art467', baseCents: 100000, periodEnd: '2025-01-31', basis: 'Verba incontroversa' },
  ] satisfies NonNullable<Extract<CalculationInput, { kind: 'labor' }>['expansion']>['components'];
  const result = calculate({ ...base, expansion: { components, vacationDoublePeriods: 0, reflections: [{ component: 1, kind: 'fgts', fraction: '0.08', basis: 'Incidência FGTS conferida' }] } });
  assert.equal(result.totalCents, 72200); // 15,000 + 1,000 + 2,000 + 3,000 + 50,000 + 1,200
  assert.equal(reproduce(base, calculate(base)).totalCents, 0);
});
test('every expanded labor component and each reflection has an independent literal reference', () => {
  const base = { kind: 'labor', salaryCents: 300000, salaryDays: 0, thirteenthMonths: 0, vacationMonths: 0, vacationPeriods: 0, noticeDays: 0, fgtsBaseCents: 0, termination: 'dismissal', deductionsCents: 0, basis: 'Bases e rubricas conferidas individualmente' } satisfies CalculationInput;
  const period = { periodEnd: '2025-01-31', basis: 'Rubrica documental reconhecida no título' };
  type Component = NonNullable<Extract<CalculationInput, { kind: 'labor' }>['expansion']>['components'][number];
  const references: [Component, number][] = [
    [{ ...period, kind: 'overtime', salaryCents: 220000, divisor: 220, hours: '10', premiumPercent: '50' }, 15000],
    [{ ...period, kind: 'on-call', salaryCents: 220000, divisor: 220, hours: '3', premiumPercent: '0' }, 1000],
    [{ ...period, kind: 'night', salaryCents: 220000, divisor: 220, hours: '10', premiumPercent: '20' }, 2000],
    [{ ...period, kind: 'intra-interval', salaryCents: 220000, divisor: 220, hours: '10', premiumPercent: '50' }, 15000],
    [{ ...period, kind: 'inter-interval', salaryCents: 220000, divisor: 220, hours: '10', premiumPercent: '50' }, 15000],
    [{ ...period, kind: 'insalubrity', baseCents: 100000, percent: '20', months: '2' }, 40000],
    [{ ...period, kind: 'danger', baseCents: 100000, percent: '30', months: '2' }, 60000],
    [{ ...period, kind: 'dsr', variableCents: 15000, workDays: 25, restDays: 5 }, 3000],
    [{ ...period, kind: 'art467', baseCents: 100000 }, 50000],
    [{ ...period, kind: 'art477', baseCents: 300000 }, 300000],
    [{ ...period, kind: 'family', amountCents: 5012 }, 5012],
    [{ ...period, kind: 'food', amountCents: 30000 }, 30000],
    [{ ...period, kind: 'transport', amountCents: 12000 }, 12000],
    [{ ...period, kind: 'unemployment', amountCents: 120000 }, 120000],
    [{ ...period, kind: 'commissions', amountCents: 40000 }, 40000],
    [{ ...period, kind: 'other', amountCents: 33333 }, 33333],
  ];
  for (const [component, expected] of references) assert.equal(calculate({ ...base, expansion: { components: [component], reflections: [], vacationDoublePeriods: 0 } }).totalCents, expected, component.kind);
  for (const [kind, fraction, expected] of [['thirteenth', '0.083333', 10000], ['vacation', '0.111111', 13333], ['notice', '0.5', 60000], ['fgts', '0.08', 9600]] as const) {
    const result = calculate({ ...base, expansion: { components: [{ ...period, kind: 'other', amountCents: 120000 }], vacationDoublePeriods: 0, reflections: [{ kind, fraction, component: 1, basis: period.basis }] } });
    assert.equal(result.rows.at(-1)?.totalCents, expected, kind);
  }
  assert.equal(calculate({ ...base, expansion: { components: [], reflections: [], vacationDoublePeriods: 1 } }).totalCents, 800000);
  for (const [component] of references) assert.equal(calculationInput.safeParse({ ...base, expansion: { components: [{ ...component, periodEnd: '2025-02-30' }], reflections: [], vacationDoublePeriods: 0 } }).success, false, component.kind);
});
