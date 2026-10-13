import type { CalculationInput, CalculationResult } from './contracts';
import { PENAL_RULES } from './reference-tables';
import { D, daysBetween, monthOf } from './math';

export function familyIssues(input: CalculationInput, references?: CalculationResult['references']): { path: (string | number)[]; message: string }[] {
  const issues: ReturnType<typeof familyIssues> = [];
  const issue = (path: (string | number)[], message: string) => issues.push({ path, message });
  switch (input.kind) {
    case 'super-debt':
      if (input.protectedCents + input.otherObligationsCents > input.incomeCents) issue(['protectedCents'], 'A reserva e as obrigações externas excedem a renda informada.');
      if (input.firstDueOn <= input.homologatedOn || (input.mode === 'compulsory' && daysBetween(input.homologatedOn, input.firstDueOn) > 180)) issue(['firstDueOn'], 'Confira a primeira parcela. No compulsório, ela vence até 180 dias após a homologação.');
      if (input.mode === 'compulsory' && input.monthlyPercent !== '0') issue(['monthlyPercent'], 'Este regime compulsório usa principal já corrigido e taxa zero.');
      input.debts.forEach((debt, i) => { if (input.mode !== 'simulation' && debt.category !== 'consumer') issue(['debts', i, 'category'], 'Dívida excluída do procedimento. Use simulação financeira ou revise o enquadramento.'); });
      break;
    case 'divorce': {
      if (input.separatedOn && (input.separatedOn < input.unionOn || input.separatedOn > input.asOf)) issue(['separatedOn'], 'Use separação entre união e avaliação, ou deixe ausente.');
      const regimes = [...input.regimes].sort((a, b) => a.effectiveOn.localeCompare(b.effectiveOn));
      if (regimes[0]?.effectiveOn > input.unionOn) issue(['regimes', 0, 'effectiveOn'], 'Informe o regime vigente no início da união.');
      input.regimes.forEach((regime, i) => { if (input.regimes.some((other, j) => j !== i && other.effectiveOn === regime.effectiveOn)) issue(['regimes', i, 'effectiveOn'], 'Há duas mudanças de regime na mesma data.'); });
      input.items.forEach((item, i) => {
        if (item.acquiredOn > (input.separatedOn ?? input.asOf)) issue(['items', i, 'acquiredOn'], 'Aquisição posterior ao término da partilha.');
        const regime = regimes.filter(regime => regime.effectiveOn <= item.acquiredOn).at(-1);
        if (item.classification.endsWith('aquesto') && regime?.regime !== 'aquestos') issue(['items', i, 'classification'], 'Aquestos exigem a vigência de participação final correspondente.');
        if (item.classification.endsWith('aquesto') && item.percentA !== '50') issue(['items', i, 'percentA'], 'Este regime equaliza aquestos em 50% para cada parte.');
      }); break;
    }
    case 'rmc':
      if (input.entries.some(entry => entry.dueOn < input.signedOn)) issue(['signedOn'], 'Há desconto anterior à contratação.');
      if (input.penaltyPercent !== '0') issue(['penaltyPercent'], 'Restituição não recebe multa automática.');
      if (input.scenario.kind === 'conversion' && (input.payments.length || input.advanced)) issue(['scenario'], 'Conversão usa descontos mensais; registre ressarcimentos em cenário de restituição.');
      input.entries.forEach((entry, i) => { if (input.scenario.kind === 'conversion' && monthOf(entry.dueOn) <= monthOf(input.signedOn)) issue(['entries', i, 'dueOn'], 'Conversão mensal começa no mês seguinte à contratação. Use restituição ou contrato revisional para desconto no próprio mês.'); });
      if (input.restitution === 'double' && !input.doublingBasis) issue(['doublingBasis'], 'Selecione o fundamento e o alcance temporal da dobra.');
      break;
    case 'inss-refund':
      if (input.restitution === 'double' && !input.doublingBasis) issue(['doublingBasis'], 'Selecione o fundamento e o alcance temporal da dobra.');
      if (input.penaltyPercent !== '0') issue(['penaltyPercent'], 'Desconto indevido não recebe multa automática.');
      input.entries.forEach((_, i) => { if (input.discountDetails.filter(detail => detail.installment === i + 1).length !== 1) issue(['discountDetails'], `Identifique rubrica e entidade da parcela ${i + 1}.`); });
      if (input.regime === 'administrative-2025') {
        if (input.restitution !== 'simple' || input.index !== 'ipca' || input.interest.kind !== 'none' || input.advanced) issue(['regime'], 'Acordo administrativo usa restituição simples, IPCA e nenhum juro adicional neste motor.');
        input.entries.forEach((entry, i) => { if (monthOf(entry.dueOn) < '2020-03' || monthOf(entry.dueOn) > '2025-03') issue(['entries', i, 'dueOn'], 'Acordo de 2025 abrange março/2020 a março/2025.'); });
      } break;
    case 'contribution-ceiling':
      input.competencies.forEach((competence, i) => {
        if (monthOf(competence.paidOn) < competence.month || competence.paidOn > input.asOf) issue(['competencies', i, 'paidOn'], 'Confira competência, recolhimento e data-base.');
        if (input.competencies.some((other, j) => i !== j && other.month === competence.month && other.category === competence.category)) issue(['competencies', i, 'month'], 'Reúna vínculos da mesma competência e categoria.');
        if (input.regime === 'employee-progressive' && competence.links.some(link => link.category !== 'employee')) issue(['competencies', i, 'links'], 'Este regime aceita só empregados RGPS, domésticos e avulsos.');
        if (input.regime === 'individual-company-and-own' && (competence.category === 'thirteenth' || competence.links.some(link => link.category === 'employee'))) issue(['competencies', i, 'links'], 'Individual usa retenções de empresa a 11% e trabalho próprio a 20%. Separe os regimes.');
      }); break;
    case 'pasep':
      if (input.lastExercise < input.firstExercise) issue(['lastExercise'], 'Último exercício anterior ao primeiro.');
      for (let exercise = input.firstExercise; exercise <= input.lastExercise; exercise++) if (input.years.filter(year => year.exercise === exercise).length !== 1) issue(['years'], `Informe uma linha de extrato para ${exercise}/${exercise + 1}.`);
      if (input.years.some(year => year.exercise < input.firstExercise || year.exercise > input.lastExercise)) issue(['years'], 'Lançamento fora do período.');
      break;
    case 'fgts-history':
      if (input.method === 'deposits' && (!input.deposits.length || input.jam.length)) issue(['deposits'], 'Informe depósitos e deixe JAM vazio neste regime.');
      if (input.method === 'jam-with-bases' && (!input.jam.length || input.deposits.length)) issue(['jam'], 'Informe JAM e saldos-base; não os repita como depósitos.');
      input.deposits.forEach((deposit, i) => { if (deposit.dueOn > input.asOf) issue(['deposits', i, 'dueOn'], 'Depósito posterior à data-base.'); });
      input.jam.forEach((jam, i) => { if (jam.month >= monthOf(input.asOf)) issue(['jam', i, 'month'], 'Use competência encerrada antes da data-base.'); });
      break;
    case 'progression':
      input.sentences.forEach((sentence, i) => {
        const fraction = `${sentence.fraction.numerator}/${sentence.fraction.denominator}`;
        if (sentence.fraction.numerator <= 0 || sentence.fraction.numerator >= sentence.fraction.denominator) issue(['sentences', i, 'fraction'], 'Fração deve ser maior que zero e menor que um.');
        const frozen = references?.find(reference => reference.id === `penal:${i + 1}`);
        const frozenMatches = frozen?.data.rule === sentence.rule && frozen.data.numerator === sentence.fraction.numerator && frozen.data.denominator === sentence.fraction.denominator;
        if (sentence.rule !== 'judicial-title' && !frozenMatches && !PENAL_RULES[sentence.rule].fractions.includes(fraction)) issue(['sentences', i, 'fraction'], 'Fração não catalogada. Use a fração racional da edição ou título judicial explícito.');
        if (sentence.crimeOn > input.baseOn) issue(['sentences', i, 'crimeOn'], 'Unificação posterior precisa de nova base confirmada.');
      });
      input.suspensions.forEach((period, i) => {
        if (period.until < period.from || period.from < input.baseOn) issue(['suspensions', i, 'from'], 'Confira suspensão inclusiva após a data-base.');
        if (input.suspensions.some((other, j) => i !== j && other.from <= period.until && other.until >= period.from)) issue(['suspensions', i, 'from'], 'Suspensões não podem se sobrepor.');
      });
      input.faults.forEach((fault, i) => { if (fault.on < input.baseOn || fault.remainingDays.length !== input.sentences.length) issue(['faults', i], 'Informe data e pena remanescente de cada condenação conforme decisão.'); });
      input.remissions.forEach((remission, i) => { if (remission.on < input.baseOn || (remission.studyHours > 0 && remission.studyDays < 3)) issue(['remissions', i], 'Remição após a data-base; estudo distribuído em pelo menos três dias.'); });
      break;
    case 'dosimetry':
      input.crimes.forEach((crime, i) => {
        if (crime.maximumDays < crime.minimumDays) issue(['crimes', i, 'maximumDays'], 'Pena máxima inferior à mínima.');
        if (crime.baseMethod === 'explicit' && (crime.explicitBaseDays < crime.minimumDays || crime.explicitBaseDays > crime.maximumDays)) issue(['crimes', i, 'explicitBaseDays'], 'Pena-base fora dos limites abstratos.');
        for (const phase of ['secondPhase', 'thirdPhase'] as const) crime[phase].forEach((event, j) => { if (event.type === 'decrease' && event.fraction.numerator > event.fraction.denominator) issue(['crimes', i, phase, j, 'fraction'], 'Diminuição superior à pena.'); });
        if (crime.fine) { const value = new D(crime.fine.fractionOfMinimumWage.numerator).div(crime.fine.fractionOfMinimumWage.denominator); if (value.lt(new D(1).div(30)) || value.gt(5)) issue(['crimes', i, 'fine', 'fractionOfMinimumWage'], 'Dia-multa geral entre 1/30 e 5 salários mínimos do fato.'); }
      });
      if (input.contest.kind !== 'material') { const value = new D(input.contest.fraction.numerator).div(input.contest.fraction.denominator); if (value.lt(new D(1).div(6)) || value.gt(input.contest.kind === 'formal' ? '0.5' : new D(2).div(3))) issue(['contest', 'fraction'], 'Formal próprio: 1/6 a 1/2. Continuidade simples: 1/6 a 2/3.'); }
      break;
  }
  return issues;
}
