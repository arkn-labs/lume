import type { CalculationInput, CalculationResult } from './contracts';
import { familyResult } from './banking-family';
import { memoryRow } from './monetary';
import { D, cents } from './math';
import { PENAL_RULES, TABLE_EDITION } from './reference-tables';

const cp = 'https://www.planalto.gov.br/ccivil_03/decreto-lei/del2848compilado.htm';
const lep = 'https://www.planalto.gov.br/ccivil_03/leis/l7210compilado.htm';
const fractionValue = (fraction: { numerator: number; denominator: number }) => new D(fraction.numerator).div(fraction.denominator);
const dayAfter = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
const daysRow = (label: string, quantity: number, formula: string, date = '') => ({ ...memoryRow(label, 0, formula, date), quantity, unit: 'days' as const });

export function progression(input: Extract<CalculationInput, { kind: 'progression' }>, frozen?: CalculationResult['references']): CalculationResult {
  const result = familyResult('lume-progression/recognized-events/1', [input.basis, 'A data é a implementação do requisito objetivo, condicionada a mérito, exame e decisão aplicáveis. Dia inicial incluído; frações de dia desprezadas. Penas são informadas em dias conforme a guia, sem converter anos por aproximação.', 'Frações e edição são selecionadas por condenação. Datas do fato e regras favoráveis não são interpretadas automaticamente. A edição de 2026 exige conferência das Leis 15.358 e 15.402 e das decisões aplicáveis ao caso.', 'Lapso ponderado soma produtos e despreza a fração final. Art. 76 usa a ordem de condenações informada, somando os lapsos inteiros individuais. A ordenação e a escolha da estratégia precisam corresponder à guia/decisão. Uma progressão sucessiva exige nova base e penas remanescentes confirmadas; não há salto do fechado ao aberto.'], [cp, lep]);
  result.references = input.sentences.map((sentence, i) => frozen?.find(reference => reference.id === `penal:${i + 1}`) ?? ({ id: `penal:${i + 1}`, source: PENAL_RULES[sentence.rule].source, edition: `${TABLE_EDITION}:${sentence.rule}`, data: { ...sentence.fraction, rule: sentence.rule, crimeOn: sentence.crimeOn, basis: sentence.basis } }));
  const faults = [...input.faults].sort((a, b) => a.on.localeCompare(b.on));
  const latestFault = faults.at(-1);
  const base = latestFault?.on ?? input.baseOn;
  const remaining = latestFault?.remainingDays ?? input.sentences.map(sentence => sentence.remainingDays);
  const rawLapses = input.sentences.map((sentence, i) => new D(remaining[i]).times(fractionValue(sentence.fraction)));
  const required = input.strategy === 'weighted-lapse' ? rawLapses.reduce((sum, lapse) => sum.plus(lapse), new D(0)).floor().toNumber() : rawLapses.reduce((sum, lapse) => sum.plus(lapse.floor()), new D(0)).toNumber();
  input.sentences.forEach((sentence, i) => result.rows.push(daysRow(sentence.description, rawLapses[i].floor().toNumber(), `${remaining[i]} dias × ${sentence.fraction.numerator}/${sentence.fraction.denominator}; ${sentence.rule}. ${sentence.basis}`, base)));
  faults.forEach(fault => result.notes.push(`Falta reconhecida em ${fault.on}: nova base e penas remanescentes ${fault.remainingDays.join(', ')}. ${fault.basis}`));
  let fulfilled = latestFault ? 0 : input.detractionDays;
  let remissionBank = 0;
  let workedDays = 0, studyHours = 0, completedStudyDays = 0;
  let objective = base;
  for (let count = 0; count <= 365_000; count++) {
    const day = dayAfter(base, count);
    if (day > '2100-12-31') throw new Error('baseOn: a data prevista excede o calendário suportado até 2100.');
    for (const remission of input.remissions.filter(remission => remission.on === day)) {
      const work = Math.floor((workedDays + remission.workedDays) / 3) - Math.floor(workedDays / 3);
      const study = Math.floor((studyHours + remission.studyHours) / 12) - Math.floor(studyHours / 12);
      workedDays += remission.workedDays; studyHours += remission.studyHours;
      const completionBase = remission.completedStudy ? remission.completionStudyDays : 0;
      if (completedStudyDays + completionBase > Math.floor(studyHours / 12)) throw new Error(`remissions.${input.remissions.indexOf(remission)}.completionStudyDays: conclusão excede dias de estudo reconhecidos ou já bonificados.`);
      completedStudyDays += completionBase;
      const bonus = Math.floor(completionBase / 3);
      const credit = work + study + bonus + remission.otherRecognizedDays;
      if (remission.lostDays > Math.floor((remissionBank + credit) / 3)) throw new Error(`remissions.${input.remissions.indexOf(remission)}.lostDays: perda judicial limitada a um terço da remição disponível.`);
      remissionBank += credit - remission.lostDays; fulfilled += credit - remission.lostDays;
      result.rows.push(daysRow('Remição reconhecida', credit - remission.lostDays, `Trabalho ${work}; estudo ${study}; conclusão ${bonus}; outros ${remission.otherRecognizedDays}; perda judicial ${remission.lostDays}. Restos de trabalho e estudo conservados. ${remission.basis}`, day));
    }
    if (!input.suspensions.some(period => period.from <= day && period.until >= day)) fulfilled++;
    if (fulfilled >= required) { objective = day; break; }
    if (count === 365_000) throw new Error('Período superior ao limite de cálculo.');
  }
  result.outcome = { kind: 'progression', eligibleOn: objective, requiredDays: required, regimeTo: input.regime === 'closed' ? 'semiaberto' : 'aberto' };
  result.rows.push(daysRow('Requisito objetivo', required, `Lapso ${required} − créditos reconhecidos + suspensões; contagem inclusiva desde ${base}`, objective));
  if (latestFault) result.notes.push('Créditos anteriores à última falta devem já compor a pena remanescente da decisão. Detração anterior não é descontada novamente.');
  result.sources.push(...result.references.map(reference => reference.source)); result.sources = [...new Set(result.sources)]; return result;
}

export function dosimetry(input: Extract<CalculationInput, { kind: 'dosimetry' }>): CalculationResult {
  const result = familyResult('lume-dosimetry/three-phases/1', [input.basis, 'Critérios 1/8 do intervalo ou 1/6 do mínimo são escolhas fundamentadas, não regras legais obrigatórias. Circunstâncias, compensações, preponderância e concurso são reconhecidos pelo responsável. Segunda fase soma frações sobre a pena-base, com compensação aritmética. Terceira fase é sucessiva. Cada fase despreza frações de dia ao encerrar.', 'Segunda fase respeita mínimo e máximo abstratos, inclusive Súmula 231. Terceira fase aplica causas na ordem informada e pode ultrapassar esses limites. Não reconhece qualificadoras, bis in idem, substituição, sursis ou regime inicial automaticamente.', 'Concurso material soma penas. Formal próprio aplica aumento à maior pena, limitado à soma. Continuidade simples aumenta a maior pena, também limitada à soma. Multas somam no material/formal; na continuidade, esta convenção aplica o aumento à maior multa. Dia-multa usa salário mínimo do fato documentado; arredonda a unidade em centavos antes de multiplicar. Leis especiais exigem outro regime.'], [cp, 'https://processo.stj.jus.br/SCON/sumstj/toc.jsp?sumula=231.num.']);
  const penalties: number[] = [], fines: number[] = [];
  for (const crime of input.crimes) {
    let penalty = crime.baseMethod === 'explicit' ? new D(crime.explicitBaseDays) : new D(crime.minimumDays).plus(new D(crime.baseMethod === 'eighth-range' ? crime.maximumDays - crime.minimumDays : crime.minimumDays).times(crime.adverseCircumstances).div(crime.baseMethod === 'eighth-range' ? 8 : 6));
    penalty = D.min(crime.maximumDays, D.max(crime.minimumDays, penalty)).floor();
    result.rows.push(daysRow(`${crime.description} · primeira fase`, penalty.toNumber(), `${crime.baseMethod}; ${crime.adverseCircumstances} circunstâncias; limites ${crime.minimumDays}–${crime.maximumDays}. ${crime.basis}`, crime.crimeOn));
    const secondFraction = crime.secondPhase.reduce((sum, change) => sum.plus(fractionValue(change.fraction).times(change.type === 'increase' ? 1 : -1)), new D(0));
    penalty = penalty.times(new D(1).plus(secondFraction));
    for (const change of crime.secondPhase) result.notes.push(`${crime.description}, segunda fase: ${change.type === 'increase' ? 'aumento' : 'diminuição'} ${change.fraction.numerator}/${change.fraction.denominator} sobre a pena-base. ${change.basis}`);
    penalty = D.min(crime.maximumDays, D.max(crime.minimumDays, penalty)).floor();
    result.rows.push(daysRow(`${crime.description} · segunda fase`, penalty.toNumber(), 'Frações somadas sobre a pena-base, com compensação aritmética; limites abstratos e truncamento em dias'));
    for (const change of crime.thirdPhase) {
      penalty = penalty.times(new D(1).plus(fractionValue(change.fraction).times(change.type === 'increase' ? 1 : -1)));
      result.notes.push(`${crime.description}, terceira fase: ${change.type === 'increase' ? 'aumento' : 'diminuição'} ${change.fraction.numerator}/${change.fraction.denominator}. ${change.basis}`);
    }
    penalty = penalty.floor(); penalties.push(penalty.toNumber());
    result.rows.push(daysRow(`${crime.description} · terceira fase`, penalty.toNumber(), 'Causas sucessivas na ordem expressa; fração de dia desprezada no final da fase'));
    let fine = 0;
    if (crime.fine) {
      const unit = cents(new D(crime.fine.minimumWageCents).times(fractionValue(crime.fine.fractionOfMinimumWage)));
      fine = unit * crime.fine.days;
      result.rows.push(memoryRow(`${crime.description} · multa`, fine, `${crime.fine.days} dias-multa × ${unit} centavos; salário mínimo do fato ${crime.fine.minimumWageCents}`, crime.crimeOn));
      result.sources.push(crime.fine.source);
    }
    fines.push(fine);
  }
  const sum = penalties.reduce((sum, value) => sum + value, 0), maximum = Math.max(...penalties);
  const final = input.contest.kind === 'material' ? sum : new D(maximum).times(new D(1).plus(fractionValue(input.contest.fraction))).floor().toNumber();
  const penalty = Math.min(sum, final);
  const fineCents = input.contest.kind === 'continued' ? cents(new D(Math.max(...fines)).times(new D(1).plus(fractionValue(input.contest.fraction)))) : fines.reduce((sum, value) => sum + value, 0);
  result.outcome = { kind: 'sentence', days: penalty, fineCents };
  result.rows.push(daysRow('Pena após concurso', penalty, `${input.contest.kind}; soma ${sum}; maior pena ${maximum}`));
  result.totalCents = fineCents; return result;
}
