import { calculationInput, historicalCalculationInput, calculationResult, observation, type CalculationInput, type CalculationResult, type Observation } from './contracts';
import { calculationInput as legacyInput } from './legacy-contracts';
import { calculate as legacyCalculate, requiredObservations as legacyNeeds } from './legacy-engine';
import { generatePension, generateRent, preservePayments, preserveInstallmentMetadata, rentIndexNeeds } from './generation';
import { monetaryCalculation, monetaryNeeds, memoryRow } from './monetary';
import { revisionSchedule } from './schedules';
import { D } from './math';
import { expandLabor } from './labor';
import { superDebt, divorce, rmc, inssRefund } from './banking-family';
import { ceilingNeeds, ceiling, pasep, fgtsNeeds, fgts } from './social-family';
import { progression, dosimetry } from './penal-family';

export const ENGINE_VERSION = '2026.10.2';
function prepared(input: CalculationInput, observations: Observation[], forNeeds = false): CalculationInput {
  if ((input.kind === 'pension' || input.kind === 'rent') && input.generation) {
    const entries = preserveInstallmentMetadata(input.entries, input.kind === 'pension' ? generatePension(input.generation) : generateRent(forNeeds ? { ...input.generation, adjustment: { kind: 'fixed', percent: '0' } } : input.generation, observations));
    return { ...input, entries, payments: preservePayments(input.entries, entries, input.payments) };
  }
  return input;
}
export function effectiveInput(input: CalculationInput, observations: Observation[]): CalculationInput { return calculationInput.parse(prepared(input, observations)); }
export function requiredObservations(raw: CalculationInput) {
  const input = prepared(raw, [], true);
  const needs = 'entries' in input ? monetaryNeeds(input) : input.kind === 'tax' ? legacyNeeds(legacyInput.parse(input)) : input.kind === 'contribution-ceiling' ? ceilingNeeds(input) : input.kind === 'fgts-history' ? fgtsNeeds(input) : [];
  if (raw.kind === 'rent' && raw.generation) needs.push(...rentIndexNeeds(raw.generation));
  return [...new Map(needs.map(need => [`${need.series}:${need.month}`, need])).values()];
}
export function calculate(raw: CalculationInput, supplied: Observation[] = [], references?: CalculationResult['references']): CalculationResult {
  const schema = references ? historicalCalculationInput(references) : calculationInput;
  const parsed = schema.parse(raw);
  const observations = observation.array().parse(supplied);
  const used = requiredObservations(parsed).map(need => {
    const matches = observations.filter(item => item.series === need.series && item.month === need.month);
    if (matches.length !== 1 || !new D(matches[0].value).isFinite() || new D(matches[0].value).lte(-100)) throw new Error(`Índice ${need.series.toUpperCase()} ausente ou duplicado em ${need.month}. Não foi concluído o cálculo.`);
    return matches[0];
  });
  const input = schema.parse(prepared(parsed, used));
  switch (input.kind) {
    case 'super-debt': return calculationResult.parse(superDebt(input));
    case 'divorce': return calculationResult.parse(divorce(input));
    case 'rmc': return calculationResult.parse(rmc(input, used));
    case 'inss-refund': return calculationResult.parse(inssRefund(input, used));
    case 'contribution-ceiling': return calculationResult.parse(ceiling(input, used, references));
    case 'pasep': return calculationResult.parse(pasep(input, references));
    case 'fgts-history': return calculationResult.parse(fgts(input, used));
    case 'progression': return calculationResult.parse(progression(input, references));
    case 'dosimetry': return calculationResult.parse(dosimetry(input));
  }
  if ('entries' in input && (input.advanced || input.entries.some(entry => entry.dueOn < '1995-01-01') || ('generation' in input && input.generation))) {
    const result = monetaryCalculation(input, used);
    if (input.kind === 'pension' && input.generation) {
      result.notes.push(...input.generation.periods.map(period => `Vigência ${period.fromMonth} a ${period.untilMonth}, base ${JSON.stringify(period.base)}, piso ${period.floorCents}, desemprego ${period.unemployed}: ${period.unemployedAmountCents} centavos.`));
      result.notes.push(...input.generation.minimumWages.map(wage => `Salário mínimo ${wage.month}: ${wage.amountCents} centavos. ${wage.edition}. ${wage.source}`));
      result.sources.push(...input.generation.minimumWages.map(wage => wage.source));
    }
    return calculationResult.parse(result);
  }
  const result = legacyCalculate(legacyInput.parse(input), used);
  if (input.kind === 'revision' && input.contract) {
    const schedule = revisionSchedule(input);
    return calculationResult.parse({ ...result, engineVersion: ENGINE_VERSION, methodology: 'lume-loans/monthly-fixed/2', schedule,
      rows: schedule.map(row => memoryRow(`Parcela ${row.installment}`, row.paymentCents - row.alternativePaymentCents, `Contratada ${row.paymentCents}; alternativa ${row.alternativePaymentCents}; juros ${row.interestCents}; amortização ${row.amortizationCents}; saldo ${row.balanceCents}; pagamentos ${row.paidCents} centavos`, row.dueOn)),
      totalCents: schedule.reduce((sum, row) => sum + row.paymentCents - row.alternativePaymentCents, 0),
      notes: [input.rateSource, `Contrato ${input.contract.number}, ${input.contract.institution}, ${input.contract.person}; regime mensal fixo ${input.system.toUpperCase()}.`, 'Encargos financiados integram o principal. Encargos mensais são somados à prestação. Carência desloca o primeiro vencimento e capitaliza juros somente se selecionado. Pagamentos são exibidos por parcela, sem amortização extraordinária automática.', 'Não suporta indexação de saldo, vencimentos irregulares, mora, refinanciamento ou CET. Comparação matemática não determina abusividade.'],
    });
  }
  if (input.kind === 'labor' && input.expansion) return calculationResult.parse(expandLabor(input, result));
  return calculationResult.parse(result);
}
export function reproduce(input: CalculationInput, result: CalculationResult): CalculationResult {
  if (result.engineVersion === '2026.10.1') return calculationResult.parse(legacyCalculate(legacyInput.parse(input), result.observations));
  if (result.engineVersion === ENGINE_VERSION) return calculate(input, result.observations, result.references);
  throw new Error(`Motor ${result.engineVersion} indisponível para reprodução. A memória original foi preservada.`);
}
