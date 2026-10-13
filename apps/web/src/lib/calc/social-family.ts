import { z } from 'zod';
import type { CalculationInput, CalculationResult, Observation } from './contracts';
import { D, cents, monthOf, monthParts, monthRange, nextMonth } from './math';
import { addMonths } from './generation';
import { memoryRow } from './monetary';
import { familyResult } from './banking-family';
import { CONTRIBUTION_TABLES, PASEP_RATES, PASEP_SOURCE, TABLE_EDITION } from './reference-tables';

type References = NonNullable<CalculationResult['references']>;
const contributionTable = z.object({ from: z.string(), until: z.string(), limits: z.array(z.number().int().positive()).length(4), percentages: z.array(z.string()).length(4) });
const pasepRate = z.object({ exercise: z.number().int(), update: z.string(), interest: z.string(), rla: z.string(), rac: z.string() });
function indexValue(observations: Observation[], series: string, month: string) {
  const found = observations.find(value => value.series === series && value.month === month);
  if (!found) throw new Error(`Índice ${series} indisponível em ${month}.`);
  return new D(found.value);
}
export function ceilingNeeds(input: Extract<CalculationInput, { kind: 'contribution-ceiling' }>) {
  const lower = addMonths(input.requestedOn, -60);
  return input.competencies.filter(value => input.window === 'all-documented' || value.paidOn >= lower).flatMap(value => monthRange(nextMonth(monthOf(value.paidOn)), monthOf(input.asOf)).filter(month => month < monthOf(input.asOf)).map(month => ({ series: 'selic' as const, month })));
}
export function ceiling(input: Extract<CalculationInput, { kind: 'contribution-ceiling' }>, observations: Observation[], frozen?: References): CalculationResult {
  const result = familyResult('lume-rgps/ordered-links-truncation/1', [input.basis, 'Empregado RGPS: progressividade e truncamento em cada faixa e vínculo, na ordem declarada. 13º é apurado separado da remuneração mensal. Individual: empresa a 11% antes do trabalho próprio a 20%, limitado ao teto comum.', 'Excesso é o recolhido menos o devido na competência. Insuficiências não geram restituição. SELIC tributária é somada do mês seguinte ao pagamento até o anterior à data-base, com 1% no mês final. A janela de cinco anos usa a data do recolhimento e do pedido; não decide prescrição, legitimidade ou elegibilidade do PER/DCOMP.', 'Tabelas incorporadas: 2021 a 2026. Competência fora da cobertura fica indisponível. Não abrange RPPS, alíquotas especiais, MEI ou plano simplificado.'], [], observations);
  result.references = [];
  for (const [i, competence] of input.competencies.entries()) {
    if (input.window === 'five-years' && competence.paidOn < addMonths(input.requestedOn, -60)) { result.notes.push(`${competence.month}: fora da janela informada, não incluída.`); continue; }
    const historical = frozen?.find(reference => reference.id === `inss:${competence.month}`);
    const table = historical ? contributionTable.parse(historical.data) : CONTRIBUTION_TABLES.find(value => value.from <= competence.month && value.until >= competence.month);
    if (!table) throw new Error(`competencies.${i}.month: tabela oficial indisponível em ${competence.month}.`);
    const source = historical?.source ?? CONTRIBUTION_TABLES.find(value => value.from <= competence.month && value.until >= competence.month)?.source;
    if (!source) throw new Error('Fonte da tabela indisponível.');
    result.references.push({ id: `inss:${competence.month}`, source, edition: historical?.edition ?? TABLE_EDITION, data: contributionTable.parse(table) });
    result.sources.push(source);
    let accumulated = new D(0), dueTotal = 0, paidTotal = 0;
    const links = input.regime === 'employee-progressive' ? competence.links : [...competence.links].sort((a, b) => a.category.localeCompare(b.category));
    for (const link of links) {
      let due = 0;
      if (input.regime === 'employee-progressive') {
        let lower = new D(0);
        table.limits.forEach((limit, band) => {
          const base = D.max(0, D.min(accumulated.plus(link.salaryCents), limit).minus(D.max(accumulated, lower)));
          due += base.times(table.percentages[band]).div(100).floor().toNumber(); lower = new D(limit);
        });
      } else due = cents(D.max(0, D.min(link.salaryCents, new D(table.limits[3]).minus(accumulated))).times(link.category === 'company-11' ? 11 : 20).div(100));
      accumulated = accumulated.plus(link.salaryCents);
      dueTotal += due; paidTotal += link.paidCents;
      result.rows.push({ ...memoryRow(`${competence.month} ${competence.category} · ${link.name}`, 0, `Remuneração ${link.salaryCents}; contribuição devida ${due}; recolhida ${link.paidCents} centavos; categoria ${link.category}`, competence.paidOn), principalCents: due, paidCents: link.paidCents });
    }
    const excess = Math.max(0, paidTotal - dueTotal);
    const sameMonth = monthOf(competence.paidOn) === monthOf(input.asOf);
    const percent = monthRange(nextMonth(monthOf(competence.paidOn)), monthOf(input.asOf)).filter(month => month < monthOf(input.asOf)).reduce((sum, month) => sum.plus(indexValue(observations, 'selic', month)), new D(sameMonth ? 0 : 1));
    const interest = cents(new D(excess).times(percent).div(100));
    result.rows.push({ ...memoryRow(`${competence.month} ${competence.category} · excesso`, excess + interest, `Recolhido ${paidTotal} − devido ${dueTotal}; SELIC somada ${percent}%`, input.asOf), principalCents: excess, interestCents: interest });
    result.totalCents += excess + interest;
    if (paidTotal < dueTotal) result.notes.push(`${competence.month}: insuficiência de ${dueTotal - paidTotal} centavos, sem restituição.`);
  }
  result.sources = [...new Set(result.sources)]; return result;
}

const conversions = [
  { on: '1986-02-28', divisor: '1000', currency: 'Cz$', rounding: D.ROUND_HALF_UP },
  { on: '1989-01-16', divisor: '1000', currency: 'NCz$', rounding: D.ROUND_DOWN },
  { on: '1990-03-16', divisor: '1', currency: 'Cr$', rounding: D.ROUND_HALF_UP },
  { on: '1993-08-01', divisor: '1000', currency: 'CR$', rounding: D.ROUND_DOWN },
  { on: '1994-07-01', divisor: '2750', currency: 'R$', rounding: D.ROUND_DOWN },
];
export function pasep(input: Extract<CalculationInput, { kind: 'pasep' }>, frozen?: References): CalculationResult {
  if (input.firstExercise < 1986) throw new Error('firstExercise: regime anterior a julho/1986 indisponível sem os créditos e critérios pro rata da conversão de fevereiro/1986. Informe um saldo documental após essa transição.');
  const result = familyResult('lume-pasep/annual-statement/1', [input.basis, 'Saldo inicial na moeda de 1º de julho do primeiro exercício. Depósitos e retiradas são informados na moeda do encerramento de cada exercício. A reconstrução usa o saldo elegível ao fim do exercício, antes da valorização, conforme extrato.', 'Fator oficial = (1+RAC) × (1+atualização) × (1+juros+RLA). Retiradas contestadas são excluídas da base apenas sob o fundamento informado. Não presume desfalque a partir de um débito. Rendimentos já reconstruídos não devem ser repetidos como depósitos.', 'Conversões são nominais. Em janeiro/1989 e agosto/1993, frações menores que um centavo são desprezadas. Em julho/1994, o quociente é arredondado em quatro casas antes de desprezar frações de centavo. Rendimentos usam HALF_UP. Rendimentos arredondam em duas casas na moeda corrente por exercício. Em 2019/2020 o encerramento é 31/05/2020. Não prolonga o Fundo após essa data.'], [PASEP_SOURCE, 'https://www.planalto.gov.br/ccivil_03/leis/l7730.htm', 'https://www.planalto.gov.br/ccivil_03/leis/l8697.htm', 'https://www.planalto.gov.br/ccivil_03/leis/l9069.htm']);
  result.references = [];
  let balance = new D(input.initialBalance);
  let last = `${input.firstExercise}-07-01`;
  let currency = conversions.filter(event => event.on <= last).at(-1)?.currency ?? 'Cr$';
  const convert = (until: string) => {
    for (const event of conversions.filter(event => event.on > last && event.on <= until)) {
      const converted = balance.div(event.divisor);
      balance = (event.currency === 'R$' ? converted.toDecimalPlaces(4) : converted).toDecimalPlaces(2, event.rounding); currency = event.currency;
      result.rows.push({ ...memoryRow(`Conversão para ${currency}`, 0, `Divisão nominal por ${event.divisor}, arredondamento ${event.rounding}; saldo ${balance}`, event.on), quantity: balance.toFixed(2), unit: 'nominal' });
    }
  };
  for (let exercise = input.firstExercise; exercise <= input.lastExercise; exercise++) {
    const item = input.years.find(year => year.exercise === exercise);
    const historical = frozen?.find(reference => reference.id === `pasep:${exercise}`);
    const rate = historical ? pasepRate.parse(historical.data) : PASEP_RATES.find(rate => rate.exercise === exercise);
    if (!item || !rate) throw new Error(`years: extrato ou fatores oficiais indisponíveis no exercício ${exercise}.`);
    const end = exercise === 2019 ? '2020-05-31' : `${exercise + 1}-06-30`;
    convert(end);
    const principal = balance.plus(item.deposits).minus(item.withdrawals);
    if (principal.lt(0)) throw new Error(`years.${input.years.indexOf(item)}.withdrawals: retiradas legítimas superam o saldo reconstruído.`);
    const factor = new D(1).plus(new D(rate.rac).div(100)).times(new D(1).plus(new D(rate.update).div(100))).times(new D(1).plus(new D(rate.interest).plus(rate.rla).div(100)));
    balance = principal.times(factor).toDecimalPlaces(2);
    result.references.push({ id: `pasep:${exercise}`, source: historical?.source ?? PASEP_SOURCE, edition: historical?.edition ?? TABLE_EDITION, data: pasepRate.parse(rate) });
    result.rows.push({ ...memoryRow(`Exercício ${exercise}/${exercise + 1} · ${currency}`, currency === 'R$' ? cents(balance.times(100)) : 0, `Saldo elegível ${principal} × fator ${factor}; retiradas contestadas ${item.contestedWithdrawals} não deduzidas. ${item.statementSource}`, end), ...(currency !== 'R$' ? { quantity: balance.toFixed(2), unit: 'nominal' as const } : {}) });
    last = end;
  }
  if (last < '1994-07-01') { convert('1994-07-01'); result.notes.push('Saldo histórico convertido nominalmente para reais, sem rendimentos após o último exercício informado.'); }
  const reconstructed = cents(balance.times(100));
  result.totalCents = reconstructed - input.observedFinalCents;
  result.notes.push(`Saldo reconstruído ${reconstructed} centavos; saldo final observado ${input.observedFinalCents}; diferença ${result.totalCents}. Compare saldos na mesma data e após os mesmos saques. Não decide prescrição ou ônus da prova.`);
  return result;
}

export function fgtsNeeds(input: Extract<CalculationInput, { kind: 'fgts-history' }>) {
  const months = input.method === 'jam-with-bases' ? input.jam.map(item => item.month) : input.deposits.flatMap(item => monthParts(item.dueOn, input.asOf).map(part => part.month));
  return months.map(month => ({ series: input.index, month }));
}
export function fgts(input: Extract<CalculationInput, { kind: 'fgts-history' }>, observations: Observation[]): CalculationResult {
  const result = familyResult('lume-fgts/historical-comparison/1', [input.basis, 'A diferença é econômica ou segue título específico informado. A ADI 5090 não autoriza substituição retroativa da TR. O piso de remuneração é anual e considera juros e distribuição, não max(TR, IPCA) mensal.', 'Comparação de depósitos: índice e juros anuais equivalentes proporcionais aos dias de cada competência, do depósito inclusivo à data-base exclusiva. Exige o índice publicado inclusive dos meses parciais; índice ausente impede o cálculo. Precisão conservada até o saldo de cada depósito. Extratos com saques precisam de saldos-base por JAM, para evitar atualização de valores já retirados.', 'JAM: cada saldo-base informado recebe o índice da competência e um mês equivalente dos juros anuais; subtrai o crédito efetivamente observado. Não trata JAM como depósito. Juros de 4%, 5% e 6% exigem enquadramento histórico.'], ['https://www.planalto.gov.br/ccivil_03/leis/l8036consol.htm', 'https://www.trt6.jus.br/portal/sites/default/files/documents/adi_5090.pdf'], observations);
  const annual = new D(1).plus(new D(input.annualPercent).div(100));
  if (input.method === 'deposits') {
    let reconstructed = 0;
    for (const deposit of input.deposits) {
      let factor = new D(1);
      for (const part of monthParts(deposit.dueOn, input.asOf)) factor = factor.times(new D(1).plus(indexValue(observations, input.index, part.month).div(100)).pow(new D(part.days).div(part.monthDays)));
      const months = monthParts(deposit.dueOn, input.asOf).reduce((sum, part) => sum.plus(new D(part.days).div(part.monthDays)), new D(0));
      const amount = cents(new D(deposit.amountCents).times(factor).times(annual.pow(months.div(12))));
      reconstructed += amount;
      result.rows.push({ ...memoryRow(deposit.description, amount, `${deposit.amountCents} × índice ${factor} × (1+${input.annualPercent}/100)^(${months}/12)`, input.asOf), principalCents: deposit.amountCents, correctionCents: amount - deposit.amountCents });
    }
    result.totalCents = reconstructed - input.observedFinalCents;
    result.rows.push(memoryRow('Saldo observado no extrato', -input.observedFinalCents, 'Comparação com o saldo reconstruído na mesma data e com as mesmas movimentações', input.asOf));
  } else for (const jam of input.jam) {
    const factor = new D(1).plus(indexValue(observations, input.index, jam.month).div(100)).times(annual.pow(new D(1).div(12)));
    const expected = cents(new D(jam.eligibleBalanceCents).times(factor.minus(1)));
    result.rows.push({ ...memoryRow(`JAM ${jam.month}`, expected - jam.creditedCents, `Base ${jam.eligibleBalanceCents} × (${factor}−1) − crédito ${jam.creditedCents}. ${jam.source}`, `${nextMonth(jam.month)}-01`), principalCents: expected, paidCents: jam.creditedCents });
    result.totalCents += expected - jam.creditedCents;
  }
  return result;
}
