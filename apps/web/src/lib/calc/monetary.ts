import type { CalculationInput, CalculationResult, Observation, Series } from './contracts';
import { D, cents, monthOf, monthParts, monthRange, nextMonth } from './math';

export type MonetaryInput = Extract<CalculationInput, { entries: unknown }>;
export const memoryRow = (label: string, totalCents: number, formula: string, date = '') => ({ label, date, principalCents: totalCents, correctionCents: 0, interestCents: 0, penaltyCents: 0, paidCents: 0, totalCents, formula });
const correctionIndex = (input: MonetaryInput, month: string) => input.advanced?.correctionPeriods.find(period => period.from <= `${month}-01` && period.until > `${month}-01`)?.index ?? input.index;
const interestRule = (input: MonetaryInput, day: string) => input.advanced?.interestPeriods.find(period => period.from <= day && period.until > day)?.interest ?? input.interest;
export function monetaryNeeds(input: MonetaryInput) {
  const needs: { series: Series; month: string }[] = [];
  for (const entry of input.entries) {
    for (const month of monthRange(nextMonth(monthOf(entry.dueOn)), monthOf(input.asOf)).filter(month => month < monthOf(input.asOf))) {
      const series = correctionIndex(input, month);
      if (series !== 'none') needs.push({ series, month });
    }
    const boundaries = [entry.interestFrom ?? entry.dueOn, ...(input.advanced?.interestPeriods.flatMap(period => [period.from, period.until]) ?? []), input.asOf].filter(day => day >= (entry.interestFrom ?? entry.dueOn) && day <= input.asOf).sort();
    for (let i = 1; i < boundaries.length; i++) if (interestRule(input, boundaries[i - 1]).kind === 'legal') monthParts(boundaries[i - 1], boundaries[i]).forEach(part => needs.push({ series: 'legal', month: part.month }));
  }
  input.advanced?.expenses.forEach(expense => { if (expense.index !== 'none') monthRange(nextMonth(monthOf(expense.dueOn)), monthOf(input.asOf)).filter(month => month < monthOf(input.asOf)).forEach(month => needs.push({ series: expense.index === 'inpc' ? 'inpc' : 'ipca', month })); });
  return needs;
}
export function monetaryCalculation(input: MonetaryInput, observations: Observation[]): CalculationResult {
  const value = (series: Series, month: string) => {
    const found = observations.find(item => item.series === series && item.month === month);
    if (!found) throw new Error(`Índice ${series} indisponível em ${month}.`);
    return new D(found.value);
  };
  const result: CalculationResult = { engineVersion: '2026.10.2', totalCents: 0, rows: [], notes: [
    'Períodos usam início inclusivo e fim exclusivo. Fora dos períodos declarados, valem o índice e os juros gerais. Correção por competências completas após a origem, aplicada na abertura do mês seguinte. Juros simples proporcionais aos dias de cada mês.',
    'Pagamentos quitam juros, multa e principal corrigido, nesta ordem. Multa geral incide uma vez ao iniciar o atraso. Despesas são corrigidas separadamente e não recebem juros. Encargos adicionais são apurados sobre o saldo na data-base, sem nova incidência de juros ou correção.',
    'Decimal de 40 algarismos, HALF_UP em dinheiro. Pro rata da Taxa Legal arredonda o percentual em seis casas com HALF_EVEN (NBR 5891). Principal é arredondado em cada correção; juros conservam precisão até pagamento e saldo final. Encargos são arredondados individualmente em centavos.',
  ], sources: [], observations, methodology: 'lume-monetary/2' };
  let principalBase = 0, interestBase = 0;
  for (const [i, entry] of input.entries.entries()) {
    let principal = new D(entry.amountCents).times(input.kind === 'consumer' && input.restitution === 'double' ? 2 : 1);
    if (input.kind === 'rent' && !input.generation) {
      let anniversaries = 0;
      for (let year = Number(input.anniversary.slice(0, 4)); year <= Number(entry.dueOn.slice(0, 4)); year++) if (`${year}${input.anniversary.slice(4)}` <= entry.dueOn) anniversaries++;
      principal = new D(cents(principal.times(new D(1).plus(new D(input.annualAdjustmentPercent).div(100)).pow(anniversaries))));
    }
    let interest = new D(0), penalty = new D(0);
    let last = entry.dueOn;
    let penalized = false;
    const payments = input.payments.filter(payment => payment.installment === i + 1);
    const dates = new Set([input.asOf, ...payments.map(payment => payment.paidOn), ...monthRange(nextMonth(monthOf(entry.dueOn)), monthOf(input.asOf)).map(month => `${month}-01`), ...(input.advanced?.interestPeriods.flatMap(period => [period.from, period.until]) ?? [])]);
    result.rows.push(memoryRow(`${i + 1}. ${entry.description} · principal`, cents(principal), 'Obrigação conferida na origem', entry.dueOn));
    for (const day of [...dates].filter(day => day >= entry.dueOn && day <= input.asOf).sort()) {
      const opening = principal;
      let increment = new D(0), correction = new D(0), newPenalty = new D(0);
      if (day > last && principal.gt(0)) {
        if (!penalized) { newPenalty = new D(cents(principal.times(input.penaltyPercent).div(100))); penalty = penalty.plus(newPenalty); penalized = true; }
        const start = entry.interestFrom && entry.interestFrom > last ? entry.interestFrom : last;
        const rule = interestRule(input, start);
        for (const part of monthParts(start, day)) {
          const percent = rule.kind === 'none' ? new D(0) : rule.kind === 'legal' ? value('legal', part.month) : new D(rule.percent);
          const proportion = percent.times(part.days).div(part.monthDays);
          increment = increment.plus(principal.times(rule.kind === 'legal' ? proportion.toDecimalPlaces(6, D.ROUND_HALF_EVEN) : proportion).div(100));
        }
      }
      if (day.endsWith('-01')) {
        const preceding = new Date(`${day}T00:00:00Z`); preceding.setUTCDate(0);
        const month = preceding.toISOString().slice(0, 7);
        const index = correctionIndex(input, month);
        if (index !== 'none' && month > monthOf(entry.dueOn)) {
          const factor = value(index, month).div(100);
          const principalCorrection = new D(cents(principal.times(factor)));
          const interestCorrection = interest.plus(increment).times(factor);
          correction = principalCorrection.plus(interestCorrection);
          principal = principal.plus(principalCorrection); interest = interest.plus(interestCorrection);
        }
      }
      interest = interest.plus(increment);
      const paid = payments.filter(payment => payment.paidOn === day).reduce((sum, payment) => sum.plus(payment.amountCents), new D(0));
      if (paid.gt(0)) interest = new D(cents(interest));
      if (paid.gt(principal.plus(interest).plus(penalty))) throw new Error(`payments.${input.payments.findIndex(payment => payment.installment === i + 1 && payment.paidOn === day)}.amountCents: o pagamento excede o saldo da parcela ${i + 1} em ${day}.`);
      let remaining = paid;
      const paidInterest = D.min(remaining, interest); interest = interest.minus(paidInterest); remaining = remaining.minus(paidInterest);
      const paidPenalty = D.min(remaining, penalty); penalty = penalty.minus(paidPenalty); remaining = remaining.minus(paidPenalty);
      principal = principal.minus(remaining);
      if (day > last || paid.gt(0)) result.rows.push({ label: `${i + 1}. ${entry.description}`, date: day, principalCents: cents(opening), correctionCents: cents(correction), interestCents: cents(increment), penaltyCents: cents(newPenalty), paidCents: cents(paid), totalCents: cents(principal.plus(interest).plus(penalty)), formula: `Saldo anterior + correção + juros simples de ${last} a ${day} + multa − pagamentos` });
      last = day;
    }
    principalBase += cents(principal); interestBase += cents(interest);
    result.totalCents += cents(principal.plus(interest).plus(penalty));
  }
  for (const expense of input.advanced?.expenses ?? []) {
    let amount = new D(expense.amountCents);
    if (expense.index !== 'none') for (const month of monthRange(nextMonth(monthOf(expense.dueOn)), monthOf(input.asOf)).filter(month => month < monthOf(input.asOf))) amount = new D(cents(amount.times(new D(1).plus(value(expense.index, month).div(100)))));
    const total = cents(amount);
    result.rows.push({ ...memoryRow(expense.description, total, `Despesa ${expense.amountCents} centavos; correção ${expense.index}, sem juros`, input.asOf), principalCents: expense.amountCents, correctionCents: total - expense.amountCents });
    result.totalCents += total;
  }
  const chargeBalance = result.totalCents;
  for (const charge of input.advanced?.charges ?? []) {
    const base = charge.basis === 'principal' ? principalBase : charge.basis === 'principal-interest' ? principalBase + interestBase : chargeBalance;
    const total = charge.value.kind === 'fixed' ? charge.value.amountCents : cents(new D(base).times(charge.value.percent).div(100));
    result.rows.push(memoryRow(charge.description, total, charge.value.kind === 'fixed' ? 'Valor fixo na data-base' : `${charge.value.percent}% × base ${charge.basis} de ${base} centavos`, input.asOf));
    result.totalCents += total;
  }
  if (input.kind === 'pension') result.notes.push(input.basis);
  if (input.kind === 'rent') result.notes.push(input.contractBasis, input.generation
    ? 'O reajuste contratual já compõe a origem de cada parcela. A atualização por atraso é calculada a partir de cada vencimento.'
    : `Reajuste de ${input.annualAdjustmentPercent.replace('.', ',')}% a cada aniversário desde ${input.anniversary}, arredondado em centavos após acumular os aniversários até o vencimento. Cada valor informado é o aluguel-base anterior ao primeiro aniversário. A atualização por atraso é calculada a partir de cada vencimento.`);
  if (input.kind === 'consumer') result.notes.push(input.legalBasis);
  result.sources = [...new Set(observations.map(item => item.source))];
  return result;
}
