import { z } from 'zod';
import type { pensionGeneration, rentGeneration } from './advanced-contracts';
import type { installment, payment } from './primitives';
import type { Observation, Series } from './contracts';
import { D, cents, monthRange, monthOf } from './math';

export function addMonths(day: string, count: number): string {
  const [year, month, date] = day.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + count, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date, last));
  return target.toISOString().slice(0, 10);
}
const dueOn = (month: string, day: number) => addMonths(`${month}-01`, 0).slice(0, 8) + String(Math.min(day, new Date(`${month}-01T00:00:00Z`).getUTCMonth() === 1 ? new Date(Date.UTC(Number(month.slice(0, 4)), 2, 0)).getUTCDate() : new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate())).padStart(2, '0');
type Entry = z.infer<typeof installment>;
type Payment = z.infer<typeof payment>;
const identity = (entry: Entry) => entry.key ?? `${monthOf(entry.dueOn)}:${entry.description.includes('13º') ? '13' : 'regular'}`;
export function preserveInstallmentMetadata(previous: Entry[], next: Entry[]): Entry[] {
  return next.map(entry => {
    const candidates = previous.filter(old => identity(old) === identity(entry));
    if (candidates.length > 1 && candidates.some(old => old.interestFrom)) throw new Error('Há parcelas ambíguas na mesma competência. Identifique a obrigação antes de regenerar seus juros.');
    return candidates.length === 1 && candidates[0].interestFrom ? { ...entry, interestFrom: candidates[0].interestFrom } : entry;
  });
}

export function preservePayments(previous: Entry[], next: Entry[], payments: Payment[]): Payment[] {
  const positions = new Map(next.map((entry, i) => [identity(entry), i + 1]));
  if (positions.size !== next.length) throw new Error('Há parcelas com chaves repetidas.');
  return payments.map(payment => {
    const old = previous[payment.installment - 1];
    if (old && previous.filter(entry => identity(entry) === identity(old)).length > 1) throw new Error('Há parcelas ambíguas com pagamento na mesma competência. Identifique a obrigação antes de regenerar.');
    const position = old && positions.get(identity(old));
    if (!position) throw new Error('Uma parcela com pagamento foi retirada do período. Realoque ou remova o pagamento explicitamente antes de regenerar.');
    return { ...payment, installment: position };
  });
}

export function generatePension(value: z.infer<typeof pensionGeneration>): Entry[] {
  if (value.firstMonth > value.lastMonth) throw new Error('generation.lastMonth: A última competência não pode vir antes da primeira.');
  const entries: Entry[] = [];
  for (const month of monthRange(value.firstMonth, value.lastMonth)) {
    const periods = value.periods.filter(period => period.fromMonth <= month && period.untilMonth >= month);
    if (periods.length !== 1) throw new Error(`generation.periods: Vigência ausente ou sobreposta em ${month}.`);
    const period = periods[0];
    let amount: number;
    if (period.unemployed) amount = period.unemployedAmountCents;
    else if (period.base.kind === 'fixed') amount = period.base.amountCents;
    else if (period.base.kind === 'income') amount = cents(new D(period.base.incomeCents).times(period.base.percent).div(100));
    else {
      const wages = value.minimumWages.filter(wage => wage.month === month);
      if (wages.length !== 1) throw new Error(`generation.minimumWages: Salário mínimo com fonte e edição indisponível em ${month}.`);
      amount = cents(new D(wages[0].amountCents).times(period.base.percent).div(100));
    }
    amount = Math.max(amount, period.floorCents);
    if (amount <= 0) throw new Error(`generation.periods: O título precisa definir um valor positivo em ${month}.`);
    entries.push({ key: `${month}:regular`, description: `Pensão ${month}`, dueOn: dueOn(month, value.dueDay), amountCents: amount });
    if (value.thirteenth.kind === 'explicit' && Number(month.slice(5)) === value.thirteenth.dueMonth) {
      const amounts = value.thirteenth.amounts.filter(amount => amount.year === Number(month.slice(0, 4)));
      if (amounts.length !== 1) throw new Error(`generation.thirteenth.amounts: Informe expressamente o valor e a base do 13º de ${month.slice(0, 4)}.`);
      entries.push({ key: `${month}:13`, description: `Pensão 13º ${month.slice(0, 4)}`, dueOn: dueOn(month, value.dueDay), amountCents: amounts[0].amountCents });
    }
  }
  if (entries.length > 240) throw new Error('Divida a pensão em até 240 parcelas.');
  return entries;
}

export function rentIndexNeeds(value: z.infer<typeof rentGeneration>): { series: Series; month: string }[] {
  if (value.adjustment.kind === 'fixed') return [];
  const series = value.adjustment.index;
  const months = new Set<string>();
  for (let anniversary = value.firstAdjustment; monthOf(anniversary) <= value.lastMonth; anniversary = addMonths(anniversary, value.intervalMonths)) {
    monthRange(monthOf(addMonths(anniversary, -value.intervalMonths)), monthOf(addMonths(anniversary, -1))).forEach(month => months.add(month));
  }
  return [...months].map(month => ({ series, month }));
}
export function generateRent(value: z.infer<typeof rentGeneration>, observations: Observation[] = []): Entry[] {
  if (value.firstMonth > value.lastMonth || value.firstAdjustment < addMonths(value.contractStart, value.intervalMonths) || `${value.firstMonth}-01` < monthOf(value.contractStart) + '-01') throw new Error('Confira o contrato, o período e a periodicidade mínima do reajuste.');
  const entries: Entry[] = [];
  let amount = value.baseCents;
  let anniversary = value.firstAdjustment;
  for (const month of monthRange(monthOf(value.contractStart), value.lastMonth)) {
    const day = dueOn(month, value.dueDay);
    while (anniversary <= day) {
      let factor = new D(1);
      if (value.adjustment.kind === 'fixed') factor = factor.plus(new D(value.adjustment.percent).div(100));
      else {
        const index = value.adjustment.index;
        for (const competence of monthRange(monthOf(addMonths(anniversary, -value.intervalMonths)), monthOf(addMonths(anniversary, -1)))) {
          const matches = observations.filter(item => item.series === index && item.month === competence);
          if (matches.length !== 1 || new D(matches[0].value).lte(-100)) throw new Error(`Índice contratual ${index} indisponível em ${competence}.`);
          factor = factor.times(new D(1).plus(new D(matches[0].value).div(100)));
        }
        if (value.adjustment.negative === 'floor-zero') factor = D.max(1, factor);
      }
      amount = cents(new D(amount).times(factor));
      anniversary = addMonths(anniversary, value.intervalMonths);
    }
    if (month >= value.firstMonth) entries.push({ key: `${month}:regular`, description: `Aluguel ${month}`, dueOn: day, amountCents: amount });
  }
  if (entries.length > 240) throw new Error('Divida o aluguel em até 240 parcelas.');
  return entries;
}
