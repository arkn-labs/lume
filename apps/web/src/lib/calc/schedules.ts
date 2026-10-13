import { z } from 'zod';
import type { revisionContract } from './advanced-contracts';
import { D, cents } from './math';
import { addMonths } from './generation';

export function loanSchedule(value: { principalCents: number; percent: string; installments: number; system: 'price' | 'sac'; firstDueOn?: string; graceMonths?: number; graceInterest?: 'capitalize' | 'none'; financedChargesCents?: number; monthlyChargeCents?: number }) {
  const rate = new D(value.percent).div(100);
  const starting = new D(value.principalCents).plus(value.financedChargesCents ?? 0);
  const principal = new D(cents(value.graceInterest === 'capitalize' ? starting.times(new D(1).plus(rate).pow(value.graceMonths ?? 0)) : starting));
  const fixed = rate.isZero() ? principal.div(value.installments) : principal.times(rate).div(new D(1).minus(new D(1).plus(rate).pow(-value.installments)));
  let balance = principal;
  return Array.from({ length: value.installments }, (_, i) => {
    const interestCents = cents(balance.times(rate));
    const amortizationCents = i === value.installments - 1 ? cents(balance) : cents(D.min(balance, value.system === 'sac' ? principal.div(value.installments) : fixed.minus(interestCents)));
    if (amortizationCents < 0) throw new Error('A prestação não amortiza o saldo. Este contrato não é suportado.');
    balance = balance.minus(amortizationCents);
    const chargesCents = value.monthlyChargeCents ?? 0;
    return { installment: i + 1, dueOn: value.firstDueOn ? addMonths(value.firstDueOn, i + (value.graceMonths ?? 0)) : '', paymentCents: amortizationCents + interestCents + chargesCents, interestCents, amortizationCents, balanceCents: cents(balance), chargesCents };
  });
}
export function revisionSchedule(value: { principalCents: number; contractualMonthlyPercent: string; alternativeMonthlyPercent: string; installments: number; system: 'price' | 'sac'; contract?: z.infer<typeof revisionContract> }) {
  const common = { principalCents: value.principalCents, installments: value.installments, system: value.system, firstDueOn: value.contract?.firstDueOn, graceMonths: value.contract?.graceMonths, graceInterest: value.contract?.graceInterest };
  const contracted = loanSchedule({ ...common, percent: value.contractualMonthlyPercent, financedChargesCents: value.contract?.financedChargesCents, monthlyChargeCents: value.contract?.monthlyChargeCents });
  const alternative = loanSchedule({ ...common, percent: value.alternativeMonthlyPercent, financedChargesCents: value.contract?.alternativeFinancedChargesCents, monthlyChargeCents: value.contract?.alternativeMonthlyChargeCents });
  return contracted.map((row, i) => ({ ...row, alternativePaymentCents: alternative[i].paymentCents, paidCents: value.contract?.payments.filter(payment => payment.installment === row.installment).reduce((sum, payment) => sum + payment.amountCents, 0) ?? 0 }));
}
