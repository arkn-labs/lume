import type { CalculationInput, CalculationResult } from './contracts';
import { D, cents } from './math';
import { memoryRow } from './monetary';

export function expandLabor(input: Extract<CalculationInput, { kind: 'labor' }>, result: CalculationResult): CalculationResult {
  const expansion = input.expansion;
  if (!expansion) return result;
  const names = { overtime: 'Horas extras', 'on-call': 'Sobreaviso', night: 'Adicional noturno', 'intra-interval': 'Intervalo intrajornada', 'inter-interval': 'Intervalo interjornada', insalubrity: 'Insalubridade', danger: 'Periculosidade', dsr: 'DSR', art467: 'Multa art. 467', art477: 'Multa art. 477', family: 'Salário-família', food: 'Alimentação', transport: 'Transporte', unemployment: 'Seguro-desemprego', commissions: 'Comissões', other: 'Diversos' };
  const values = expansion.components.map(component => {
    const total = 'hours' in component ? cents(new D(component.salaryCents).div(component.divisor).times(component.hours).times(component.kind === 'on-call' ? new D(1).div(3) : component.kind === 'night' ? new D(component.premiumPercent).div(100) : new D(1).plus(new D(component.premiumPercent).div(100))))
      : 'months' in component ? cents(new D(component.baseCents).times(component.percent).div(100).times(component.months))
      : component.kind === 'dsr' ? cents(new D(component.variableCents).div(component.workDays).times(component.restDays))
      : 'baseCents' in component ? component.kind === 'art467' ? cents(new D(component.baseCents).div(2)) : component.baseCents : component.amountCents;
    const formula = 'hours' in component ? `${component.salaryCents} ÷ ${component.divisor} × ${component.hours} horas; adicional ${component.premiumPercent}%; ${component.basis}` : component.basis;
    result.rows.push(memoryRow(names[component.kind], total, formula, component.periodEnd));
    return total;
  });
  result.rows.push(memoryRow('Férias em dobro + 1/3', cents(new D(input.salaryCents).times(expansion.vacationDoublePeriods).times(8).div(3)), 'Salário × períodos vencidos informados × 2 × 4/3. Não repetir nas férias simples.'));
  for (const reflection of expansion.reflections) {
    const value = values[reflection.component - 1];
    result.rows.push(memoryRow(`Reflexo ${{ thirteenth: '13º', vacation: 'férias', notice: 'aviso', fgts: 'FGTS' }[reflection.kind]} da verba ${reflection.component}`, cents(new D(value).times(reflection.fraction)), `${value} centavos × fração ${reflection.fraction}. ${reflection.basis}`));
  }
  result.notes = [input.basis, 'Verbas e reflexos são selecionados individualmente pelo responsável. Horas noturnas já devem considerar a redução legal quando aplicável. Sobreaviso corresponde a 1/3 da hora normal. Reflexos usam a fração explicitamente informada; não são aplicados em cascata.', 'Intervalos exigem período e fundamento, inclusive a natureza indenizatória após 11/11/2017. INSS, IRRF e regras coletivas não são presumidos. Salário-família, transporte, alimentação e seguro-desemprego usam o valor apurado na norma/documentação informada. Não exporta PJe-Calc.'];
  result.totalCents = result.rows.reduce((sum, row) => sum + row.totalCents, 0); result.engineVersion = '2026.10.2'; result.methodology = 'lume-labor/components/2';
  return result;
}
