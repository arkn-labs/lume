import { z } from 'zod';
import { pensionGeneration, rentGeneration, revisionContract, laborExpansion } from './advanced-contracts';
import { monetaryShape } from './monetary-contracts';
import { familySchemas } from './family-contracts';
import { familyIssues } from './family-validation';
import { provenance } from './journey-contracts';
import { moneyCents, date, rate, installment, payment } from './primitives';
export { moneyCents, date, rate } from './primitives';

export const series = z.enum(['ipca', 'inpc', 'selic', 'legal']);
export const observation = z.object({ series, month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), value: z.string().regex(/^-?\d{1,3}(\.\d{1,8})?$/), source: z.string().max(500), fetchedAt: z.iso.datetime({ offset: true }) });
export type Observation = z.infer<typeof observation>;
export type Series = z.infer<typeof series>;

const monetary = monetaryShape;
export const calculationShape = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('correction'), ...monetary }),
  z.object({ kind: z.literal('pension'), ...monetary, basis: z.string().trim().min(5).max(2000), generation: pensionGeneration.optional() }),
  z.object({ kind: z.literal('rent'), ...monetary, contractBasis: z.string().trim().min(5).max(2000), annualAdjustmentPercent: rate, anniversary: date, generation: rentGeneration.optional() }),
  z.object({ kind: z.literal('consumer'), ...monetary, restitution: z.enum(['simple', 'double']), legalBasis: z.string().trim().min(5).max(2000) }),
  z.object({ kind: z.literal('tax'), operation: z.enum(['debt', 'credit']), asOf: date, principalCents: moneyCents.positive(), originOn: date, moraStart: date, legalBasis: z.string().trim().min(5).max(2000) }),
  z.object({ kind: z.literal('revision'), principalCents: moneyCents.positive(), contractualMonthlyPercent: rate, alternativeMonthlyPercent: rate, installments: z.number().int().min(1).max(600), paidInstallments: z.number().int().min(0).max(600), system: z.enum(['price', 'sac']), rateSource: z.string().trim().min(5).max(2000), contract: revisionContract.optional() }),
  z.object({ kind: z.literal('labor'), salaryCents: moneyCents.positive(), salaryDays: z.number().int().min(0).max(30), thirteenthMonths: z.number().int().min(0).max(12), vacationMonths: z.number().int().min(0).max(12), vacationPeriods: z.number().int().min(0).max(10), noticeDays: z.number().int().min(0).max(90), fgtsBaseCents: moneyCents, termination: z.enum(['dismissal', 'resignation', 'agreement']), deductionsCents: moneyCents, basis: z.string().trim().min(5).max(2000), expansion: laborExpansion.optional() }),
  ...familySchemas,
]);
function inputRules(input: z.infer<typeof calculationShape>, ctx: z.RefinementCtx, references?: CalculationResult['references']) {
  const issue = (message: string, path: (string | number)[] = []) => ctx.addIssue({ code: 'custom', message, path });
  familyIssues(input, references).forEach(value => issue(value.message, value.path));
  if ('entries' in input) {
    const periods = input.entries.reduce((sum, entry) => sum + Math.max(0, (Number(input.asOf.slice(0, 4)) - Number(entry.dueOn.slice(0, 4))) * 12 + Number(input.asOf.slice(5, 7)) - Number(entry.dueOn.slice(5, 7))) + 2, 0);
    if (periods + input.payments.length > 10000) issue('Divida o cálculo em períodos menores, até 10 mil linhas de memória.');
    if (input.entries.some(entry => entry.dueOn > input.asOf)) issue('Há uma parcela posterior à data-base.');
    for (const payment of input.payments) {
      const entry = input.entries[payment.installment - 1];
      if (!entry || payment.paidOn < entry.dueOn || payment.paidOn > input.asOf) issue('Vincule cada pagamento a uma parcela e a uma data entre o vencimento e a data-base.');
    }
    if (input.interest.kind === 'legal' && input.entries.some(entry => (entry.interestFrom ?? entry.dueOn) < '2024-08-30')) issue('A Taxa Legal está disponível a partir de 30/08/2024. Separe os períodos anteriores.');
    if (input.entries.some(entry => entry.interestFrom && entry.interestFrom < entry.dueOn)) issue('O início dos juros não pode anteceder a origem da parcela.');
    if (input.kind === 'consumer' && input.penaltyPercent !== '0') issue('Repetição de indébito não acrescenta multa de mora automaticamente. Use multa zero.');
    if (input.advanced) {
      for (const name of ['correctionPeriods', 'interestPeriods'] as const) {
        const values = input.advanced[name];
        values.forEach((period, i) => {
          if (period.from >= period.until) issue('O fim exclusivo deve ser posterior ao início.', ['advanced', name, i, 'until']);
          if (values.some((other, j) => j !== i && other.from < period.until && other.until > period.from)) issue('Os períodos não podem se sobrepor.', ['advanced', name, i, 'from']);
          if (name === 'correctionPeriods' && (!period.from.endsWith('-01') || !period.until.endsWith('-01'))) issue('Mudanças de índice precisam começar no primeiro dia da competência.', ['advanced', name, i, 'from']);
          if ('interest' in period && period.interest.kind === 'legal' && period.from < '2024-08-30') issue('Taxa Legal disponível desde 30/08/2024.', ['advanced', name, i, 'from']);
        });
      }
      input.advanced.expenses.forEach((expense, i) => { if (expense.dueOn > input.asOf) issue('Despesa posterior à data-base.', ['advanced', 'expenses', i, 'dueOn']); });
    }
    input.entries.forEach((entry, i) => { if (entry.dueOn > input.asOf) issue('Parcela posterior à data-base.', ['entries', i, 'dueOn']); });
    input.payments.forEach((payment, i) => {
      const entry = input.entries[payment.installment - 1];
      if (!entry) issue('Selecione uma parcela existente.', ['payments', i, 'installment']);
      else if (payment.paidOn < entry.dueOn || payment.paidOn > input.asOf) issue('Use uma data entre o vencimento e a data-base.', ['payments', i, 'paidOn']);
    });
  }
  if (input.kind === 'tax') {
    if (input.originOn > input.asOf || input.moraStart < input.originOn || (input.operation === 'debt' && input.moraStart <= input.originOn)) issue('Confira a origem, o início da mora e a data-base. A mora do débito começa após o vencimento.');
    if (input.originOn < (input.operation === 'credit' ? '1998-01-01' : '1997-01-01')) issue('Este regime federal não abrange a data de origem informada.');
  }
  if (input.kind === 'revision' && input.paidInstallments > input.installments) issue('As parcelas pagas não podem exceder o prazo do contrato.');
  if (input.kind === 'labor' && input.termination === 'resignation' && input.noticeDays > 0) issue('Pedido de demissão não gera aviso indenizado a receber. Informe eventual desconto em deduções.');
  if (input.kind === 'revision' && input.contract) {
    if (input.contract.firstDueOn <= input.contract.signedOn) issue('O primeiro vencimento deve ser posterior à contratação.', ['contract', 'firstDueOn']);
    input.contract.payments.forEach((payment, i) => { if (payment.installment > input.installments) issue('Parcela fora do contrato.', ['contract', 'payments', i, 'installment']); });
  }
  if (input.kind === 'labor' && input.expansion) {
    const count = input.expansion.components.length;
    input.expansion.reflections.forEach((reflection, i) => { if (reflection.component > count) issue('Selecione uma verba existente.', ['expansion', 'reflections', i, 'component']); });
  }
}
export const calculationInput = calculationShape.superRefine((input, ctx) => inputRules(input, ctx));
export const historicalCalculationInput = (references: CalculationResult['references']) => calculationShape.superRefine((input, ctx) => inputRules(input, ctx, references));
export type CalculationInput = z.infer<typeof calculationInput>;
export type CalculationKind = CalculationInput['kind'];
export const generateInput = z.discriminatedUnion('kind', [z.object({ kind: z.literal('pension'), generation: pensionGeneration }), z.object({ kind: z.literal('rent'), generation: rentGeneration })]).and(z.object({ entries: z.array(installment).max(240), payments: z.array(payment).max(480) }));
export const generatedInstallments = z.object({ entries: z.array(installment), payments: z.array(payment), observations: z.array(observation) });

export const resultRow = z.object({ label: z.string(), date: z.string(), principalCents: z.number().int(), correctionCents: z.number().int(), interestCents: z.number().int(), penaltyCents: z.number().int(), paidCents: z.number().int(), totalCents: z.number().int(), formula: z.string(), quantity: z.union([z.number(), z.string().regex(/^-?\d+(\.\d+)?$/)]).optional(), unit: z.enum(['days', 'nominal']).optional() });
export const scheduleRow = z.object({ installment: z.number().int(), dueOn: z.string(), paymentCents: z.number().int(), interestCents: z.number().int(), amortizationCents: z.number().int(), balanceCents: z.number().int(), chargesCents: z.number().int(), paidCents: z.number().int(), alternativePaymentCents: z.number().int() });
export const outcome = z.discriminatedUnion('kind', [z.object({ kind: z.literal('plan'), capacityCents: z.number().int(), maxInstallmentCents: z.number().int(), affordable: z.boolean() }), z.object({ kind: z.literal('partition'), personACents: z.number().int(), personBCents: z.number().int(), compensationCents: z.number().int() }), z.object({ kind: z.literal('progression'), eligibleOn: z.string(), requiredDays: z.number().int(), regimeTo: z.string() }), z.object({ kind: z.literal('sentence'), days: z.number().int(), fineCents: z.number().int() })]);
export const calculationResult = z.object({ engineVersion: z.string(), totalCents: z.number().int().safe(), rows: z.array(resultRow), notes: z.array(z.string()), sources: z.array(z.string()), observations: z.array(observation), schedule: z.array(scheduleRow).optional(), methodology: z.string().optional(), outcome: outcome.optional(), references: z.array(z.object({ id: z.string(), source: z.url(), edition: z.string(), data: z.record(z.string(), z.unknown()) })).optional() });
export type CalculationResult = z.infer<typeof calculationResult>;
export const calculateInput = z.object({ input: calculationInput });
export const saveCalculationInput = z.object({ id: z.string().uuid().optional(), expectedVersion: z.number().int().nonnegative(), title: z.string().trim().min(3).max(180), clientId: z.string().max(64).nullable().default(null), caseId: z.string().max(64).nullable().default(null), notes: z.string().max(4000).default(''), input: calculationInput, importReviewIds: z.array(z.uuid()).max(30).default([]), idempotencyKey: z.string().uuid() });
export const getCalculationInput = z.object({ id: z.string().uuid(), version: z.number().int().positive().optional() });
export const listCalculationsInput = z.object({ query: z.string().max(180).default(''), limit: z.number().int().min(1).max(100).default(50), offset: z.number().int().min(0).max(100000).default(0) });
export const savedCalculation = z.object({ id: z.string().uuid(), title: z.string(), version: z.number().int(), latestVersion: z.number().int(), clientId: z.string().nullable(), caseId: z.string().nullable(), notes: z.string(), input: calculationShape, result: calculationResult, provenance: z.array(provenance).default([]), createdAt: z.iso.datetime({ offset: true }) });
export type SavedCalculation = z.infer<typeof savedCalculation>;
export const calculationsList = z.object({ items: z.array(z.object({ id: z.string(), title: z.string(), kind: z.string(), version: z.number().int(), totalCents: z.number().int(), updatedAt: z.string() })), total: z.number().int() });

export const calculators = [
  { kind: 'correction', name: 'Correção de valores', description: 'Atualize parcelas, juros e pagamentos, com memória por período.' },
  { kind: 'labor', name: 'Trabalhista', description: 'Rescisão CLT de mensalista, com avos e bases conferidos por você.' },
  { kind: 'revision', name: 'Revisional bancário', description: 'Compare taxas e cronogramas nos sistemas Price e SAC.' },
  { kind: 'pension', name: 'Pensão alimentícia', description: 'Atualize parcelas fixadas no título e desconte pagamentos.' },
  { kind: 'rent', name: 'Aluguel', description: 'Reajuste contratual percentual e atualização de aluguéis vencidos.' },
  { kind: 'consumer', name: 'Consumidor', description: 'Restituição simples ou em dobro de valores indevidamente pagos.' },
  { kind: 'tax', name: 'Tributário', description: 'Débitos e créditos federais com SELIC e memória mensal.' },
  { kind: 'super-debt', name: 'Superendividamento', description: 'Plano por credor, capacidade mensal e mínimo protegido informado.' },
  { kind: 'divorce', name: 'Divórcio e partilha', description: 'Bens, dívidas, vigências de regime e compensação entre as partes.' },
  { kind: 'rmc', name: 'RMC e RCC', description: 'Restituição de descontos ou conversão mensal sob título informado.' },
  { kind: 'pasep', name: 'PASEP', description: 'Reconstrução anual com rendimentos oficiais e conversões monetárias.' },
  { kind: 'inss-refund', name: 'Restituição de descontos INSS', description: 'Descontos documentados, ressarcimentos e simulação de acordo.' },
  { kind: 'contribution-ceiling', name: 'Contribuições acima do teto', description: 'Vínculos por competência, contribuição devida e excesso recolhido.' },
  { kind: 'fgts-history', name: 'Atualização histórica do FGTS', description: 'Comparação econômica ou cumprimento de título, com depósitos ou JAM.' },
  { kind: 'progression', name: 'Progressão de regime', description: 'Requisito objetivo, frações por condenação e eventos reconhecidos.' },
  { kind: 'dosimetry', name: 'Dosimetria da pena', description: 'Três fases, concurso e dias-multa com fundamentos explícitos.' },
] satisfies { kind: CalculationKind; name: string; description: string }[];
