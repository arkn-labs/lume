import type { CalculationInput, CalculationResult, Observation } from './contracts';
import { D, cents, monthOf, monthRange, nextMonth } from './math';
import { memoryRow, monetaryCalculation, type MonetaryInput } from './monetary';
import { loanSchedule } from './schedules';

export function familyResult(methodology: string, notes: string[], sources: string[], observations: Observation[] = []): CalculationResult {
  return { engineVersion: '2026.10.2', methodology, totalCents: 0, rows: [], notes, sources, observations };
}
const cdc = 'https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm';
function refund(input: Extract<CalculationInput, { kind: 'rmc' | 'inss-refund' }>, observations: Observation[], entries = input.entries) {
  const adjusted = entries.map(entry => ({ ...entry, amountCents: cents(new D(entry.amountCents).times(input.restitution === 'double' && (input.doublingBasis !== 'objective-good-faith-post2021' || entry.dueOn > '2021-03-30') ? 2 : 1)) }));
  const parameters: MonetaryInput = { ...input, kind: 'consumer', restitution: 'simple', entries: adjusted };
  const result = monetaryCalculation(parameters, observations);
  result.notes.push(`Dobra: ${input.restitution === 'simple' ? 'não aplicada' : input.doublingBasis === 'objective-good-faith-post2021' ? 'boa-fé objetiva; apenas pagamentos posteriores a 30/03/2021' : input.doublingBasis === 'bad-faith-proven' ? 'má-fé comprovada em todo o período informado' : 'alcance de todo o período expressamente fixado no título'}. ${input.legalBasis}`);
  result.sources.push('https://www.stj.jus.br/websecstj/cgi/revista/REJ.cgi/ITA?dt=20210330&formato=HTML&nreg=201500497769&salvar=false&seq=1498374&tipo=0');
  return result;
}
export function superDebt(input: Extract<CalculationInput, { kind: 'super-debt' }>): CalculationResult {
  const bases = input.debts.map(debt => input.mode === 'compulsory' ? debt.correctedPrincipalCents : debt.balanceCents);
  const principal = bases.reduce((sum, value) => sum + value, 0);
  const schedule = loanSchedule({ principalCents: principal, percent: input.monthlyPercent, installments: input.installments, system: 'price', firstDueOn: input.firstDueOn });
  const capacityCents = input.incomeCents - input.protectedCents - input.otherObligationsCents;
  const result = familyResult('lume-overdebt/price-proportional/1', [input.basis, `Renda protegida informada ${input.protectedCents} centavos. Obrigações externas ${input.otherObligationsCents}. Capacidade ${capacityCents}. Não se presume que 30% da renda seja o mínimo existencial.`, 'Carência é representada pela primeira data e não capitaliza juros. Rateio proporcional é uma convenção financeira sujeita ao acordo/título. O compulsório exige principal previamente corrigido e documentado, sem certificar enquadramento ou homologação.', 'Prazo suportado de até 60 prestações mensais. Crédito garantido, financiamento imobiliário, rural e dívidas de má-fé só entram na simulação financeira. A classificação jurídica é revisada pelo profissional.'], ['https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2021/lei/l14181.htm', 'https://www.bcb.gov.br/pre/calculo/calc_financiamento/metodologia.asp?frame=1']);
  for (const row of schedule) {
    const shares = bases.map(base => new D(row.paymentCents).times(base).div(principal));
    const allocated = shares.map(share => share.floor().toNumber());
    let remaining = row.paymentCents - allocated.reduce((sum, value) => sum + value, 0);
    const order = shares.map((share, i) => ({ i, remainder: share.minus(allocated[i]) })).sort((a, b) => b.remainder.cmp(a.remainder) || a.i - b.i);
    for (const item of order) { if (remaining <= 0) break; allocated[item.i]++; remaining--; }
    allocated.forEach((amount, i) => result.rows.push(memoryRow(`${input.debts[i].creditor} · parcela ${row.installment}`, amount, `Prestação ${row.paymentCents} × base do credor ${bases[i]} / principal ${principal}; sobras por maior resto`, row.dueOn)));
  }
  result.totalCents = result.rows.reduce((sum, row) => sum + row.totalCents, 0);
  result.schedule = schedule.map(row => ({ ...row, paidCents: 0, alternativePaymentCents: row.paymentCents }));
  const maxInstallmentCents = Math.max(...schedule.map(row => row.paymentCents));
  result.outcome = { kind: 'plan', capacityCents, maxInstallmentCents, affordable: maxInstallmentCents <= capacityCents };
  return result;
}
export function divorce(input: Extract<CalculationInput, { kind: 'divorce' }>): CalculationResult {
  const result = familyResult('lume-partition/classified-items/1', ['Bens e dívidas são classificados pelo responsável segundo a origem, exclusões e vigência do regime. O motor apura as quotas e a compensação, sem decidir comunicabilidade, tributos ou titularidade perante credores.', 'Mudanças de regime usam a data de eficácia expressamente informada. Retroatividade depende de título e da classificação revista dos bens. Alimentos são compromissos separados do acervo. Separação obrigatória e casamentos anteriores ao Código de 2002 exigem outro enquadramento.'], ['https://www.planalto.gov.br/ccivil_03/leis/2002/l10406compilada.htm']);
  const regimes = [...input.regimes].sort((a, b) => a.effectiveOn.localeCompare(b.effectiveOn));
  let personACents = 0, personBCents = 0, allocatedA = 0, aquestosA = 0, aquestosB = 0;
  for (const item of input.items) {
    const signed = item.type === 'debt' ? -item.valueCents : item.valueCents;
    const shared = item.classification === 'common';
    const a = shared ? cents(new D(signed).times(item.percentA).div(100)) : item.classification === 'a-private' || item.classification === 'a-aquesto' ? signed : 0;
    const b = signed - a;
    personACents += a; personBCents += b;
    if (item.classification === 'a-aquesto') aquestosA += signed;
    if (item.classification === 'b-aquesto') aquestosB += signed;
    const allocation = item.allocatedTo;
    if (allocation === 'a') allocatedA += signed;
    const regime = regimes.filter(regime => regime.effectiveOn <= item.acquiredOn).at(-1)?.regime ?? 'patrimônio anterior';
    result.rows.push(memoryRow(item.description, signed, `${regime}; ${item.classification}; ${input.personA}: ${a} centavos; ${input.personB}: ${b}; atribuição ${allocation}. ${item.basis}`, item.acquiredOn));
  }
  const equalization = cents(new D(Math.max(0, aquestosA) - Math.max(0, aquestosB)).div(2));
  personACents -= equalization; personBCents += equalization;
  if (input.items.some(item => item.classification.endsWith('aquesto'))) result.notes.push(`Aquestos líquidos: ${input.personA} ${aquestosA}; ${input.personB} ${aquestosB} centavos. Participação final: metade da diferença entre os líquidos positivos (${equalization}); dívida excedente permanece com o titular. A atribuição física segue a seleção de cada item.`);
  const compensationCents = allocatedA - personACents;
  result.outcome = { kind: 'partition', personACents, personBCents, compensationCents };
  result.totalCents = personACents + personBCents;
  result.notes.push(`Compensação: ${compensationCents >= 0 ? input.personA + ' paga a ' + input.personB : input.personB + ' paga a ' + input.personA} ${Math.abs(compensationCents)} centavos.`, ...input.support.map(support => `${support.payer} → ${support.beneficiary}: ${support.monthlyCents} centavos/mês. ${support.basis}`));
  return result;
}
export function rmc(input: Extract<CalculationInput, { kind: 'rmc' }>, observations: Observation[]): CalculationResult {
  const note = `${input.credit}, contrato ${input.number}, ${input.institution}. ${input.legalBasis}`;
  if (input.scenario.kind === 'restitution') {
    const result = refund(input, observations);
    result.rows.push(memoryRow('Compensação do capital recebido', -input.scenario.offsetPrincipalCents, 'Compensação nominal na data-base, expressamente determinada pelo título', input.asOf));
    result.totalCents -= input.scenario.offsetPrincipalCents;
    result.notes.push(note, 'A dobra incide nos descontos brutos antes da compensação. Descontos 217/268 são pagamentos; reservas 322/383 não são descontos. A restituição e a conversão dependem de enquadramento explícito.');
    result.methodology = 'lume-rmc/restitution/1'; result.sources.push(cdc); return result;
  }
  const result = familyResult('lume-rmc/monthly-conversion/1', [note, input.scenario.rateSource, 'Conversão simulada: juros mensais antes de cada desconto, sem tarifas, novos saques ou compras. Preserva saldo insuficientemente amortizado; só o excesso após quitação integra a restituição. O motor não conclui validade contratual ou abusividade.'], [cdc, 'https://processo.stj.jus.br/repetitivos/temas_repetitivos/pesquisa.jsp?cod_tema_final=1414&cod_tema_inicial=1414&novaConsulta=true&tipo_pesquisa=T'], observations);
  const entries = [...input.entries].sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const months = monthRange(nextMonth(monthOf(input.signedOn)), monthOf(entries.at(-1)?.dueOn ?? input.signedOn));
  let balance = new D(input.scenario.principalCents);
  for (const month of months) {
    const discounts = entries.filter(entry => monthOf(entry.dueOn) === month);
    if (discounts.length !== 1) throw new Error(`entries: conversão exige um desconto documentado por mês, inclusive zero, em ${month}. Use contrato revisional para outro cronograma.`);
    const entry = discounts[0];
    const interest = cents(balance.times(input.scenario.monthlyPercent).div(100));
    const payable = balance.plus(interest);
    const surplus = cents(D.max(0, new D(entry.amountCents).minus(payable)));
    balance = D.max(0, payable.minus(entry.amountCents));
    result.rows.push({ ...memoryRow(entry.description, 0, `Exigível ${payable}; desconto ${entry.amountCents}; saldo ${balance}; excesso ${surplus} centavos`, entry.dueOn), principalCents: cents(payable.minus(interest)), interestCents: interest, paidCents: entry.amountCents });
    if (surplus > 0) {
      const updated = refund(input, observations, [{ ...entry, amountCents: surplus }]);
      result.totalCents += updated.totalCents; result.rows.push(...updated.rows);
    }
  }
  result.notes.push(`Saldo do empréstimo ainda não amortizado: ${cents(balance)} centavos.`);
  return result;
}
export function inssRefund(input: Extract<CalculationInput, { kind: 'inss-refund' }>, observations: Observation[]): CalculationResult {
  const result = refund(input, observations);
  result.methodology = `lume-inss-refund/${input.regime}/1`;
  result.notes.push(input.legalBasis, ...input.discountDetails.map(detail => `Parcela ${detail.installment}: código ${detail.code}, ${detail.entity}. ${detail.basis}`), 'A rubrica não comprova cobrança indevida. Regime administrativo não aplica dobra nem declara abertura do prazo de contestação. Confira adesão, elegibilidade e estornos. Esta memória usa competências completas após o desconto; não reproduz a rotina interna da folha do acordo.');
  result.sources.push(cdc, 'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/lei/l15327.htm');
  if (input.agreement) result.notes.push(`Oferta de acordo: ${cents(new D(result.totalCents).times(input.agreement.offeredPercent).div(100))} centavos, equivalente a ${input.agreement.offeredPercent}% do saldo. ${input.agreement.basis}`);
  return result;
}
