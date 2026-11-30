import { z } from 'zod';

const id = z.string().min(1).max(64);
export const civilDate = z.iso.date();
export const cents = z.number().int().min(0).max(99_999_999_999);
export const signedCents = z.number().int().min(-99_999_999_999).max(99_999_999_999);
export const signedAggregateCents = z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
export const aggregateCents = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const positiveAmount = cents.positive();
const key = z.string().min(8).max(128);
const instant = z.iso.datetime({ offset: true });

export const accountKind = z.enum(['checking', 'cash', 'asaas', 'investment', 'other']);
export const entryKind = z.enum(['expense', 'income']);
export const dreGroup = z.enum([
  'fee_income', 'other_income',
  'tax_and_fees', 'case_cost', 'partner_payout', 'operating_expense', 'owner_draw',
]);
export const recurrenceFrequency = z.enum(['weekly', 'biweekly', 'monthly', 'quarterly', 'yearly']);
export const settlementMethod = z.enum(['pix', 'transfer', 'boleto', 'card', 'cash', 'debit', 'other']);
export const reimbursementStatus = z.enum(['none', 'pending', 'billed', 'reimbursed', 'written_off']);
export const entryStatus = z.enum(['pending', 'partial', 'settled', 'cancelled']);

// Accounts
export const financeAccountDto = z.object({
  id,
  name: z.string(),
  kind: accountKind,
  institution: z.string(),
  initialBalanceCents: signedCents,
  initialBalanceOn: civilDate,
  balanceCents: signedAggregateCents,
  isDefault: z.boolean(),
  systemCode: z.string().nullable(),
  version: z.number().int().positive(),
  archivedAt: instant.nullable(),
  createdAt: instant,
});

export const financeAccountsListDto = z.object({
  accounts: z.array(financeAccountDto),
  totalBalanceCents: signedAggregateCents,
  unassignedHonorariosCents: aggregateCents,
});

export const listAccountsInput = z.object({
  includeArchived: z.boolean().default(false),
});

export const createAccountInput = z.object({
  name: z.string().trim().min(2).max(120),
  kind: accountKind,
  institution: z.string().trim().max(120).default(''),
  initialBalanceCents: signedCents.default(0),
  initialBalanceOn: civilDate.optional(),
  isDefault: z.boolean().default(false),
  idempotencyKey: key,
});

export const updateAccountInput = z.object({
  accountId: id,
  version: z.number().int().positive(),
  name: z.string().trim().min(2).max(120).optional(),
  institution: z.string().trim().max(120).optional(),
  initialBalanceCents: signedCents.optional(),
  initialBalanceOn: civilDate.optional(),
  isDefault: z.boolean().optional(),
  idempotencyKey: key,
});

export const archiveAccountInput = z.object({
  accountId: id,
  version: z.number().int().positive(),
  idempotencyKey: key,
});

// Categories (Chart of Accounts)
export const financeCategoryDto = z.object({
  id,
  name: z.string(),
  kind: entryKind,
  dreGroup,
  systemCode: z.string().nullable(),
  sortOrder: z.number().int(),
  archivedAt: instant.nullable(),
});

export const financeCategoriesListDto = z.object({
  categories: z.array(financeCategoryDto),
});

export const listCategoriesInput = z.object({
  kind: entryKind.optional(),
  includeArchived: z.boolean().default(false),
});

export const createCategoryInput = z.object({
  name: z.string().trim().min(2).max(100),
  kind: entryKind,
  dreGroup,
  idempotencyKey: key,
}).refine(
  v => (v.kind === 'income' ? ['fee_income', 'other_income'].includes(v.dreGroup) : !['fee_income', 'other_income'].includes(v.dreGroup)),
  'O grupo da DRE não corresponde ao tipo da categoria.',
);

export const updateCategoryInput = z.object({
  categoryId: id,
  name: z.string().trim().min(2).max(100).optional(),
  dreGroup: dreGroup.optional(),
  idempotencyKey: key,
});

export const archiveCategoryInput = z.object({
  categoryId: id,
  idempotencyKey: key,
});

// Entries & Settlements
export const financeSettlementDto = z.object({
  id,
  entryId: id,
  accountId: id,
  accountName: z.string(),
  amountCents: positiveAmount,
  settledOn: civilDate,
  method: settlementMethod,
  notes: z.string(),
  createdAt: instant,
  createdByName: z.string(),
  reversal: z.object({
    reason: z.string(),
    createdAt: instant,
    createdByName: z.string(),
  }).nullable(),
});

export const financeEntryDto = z.object({
  id,
  kind: entryKind,
  description: z.string(),
  counterparty: z.string(),
  categoryId: id,
  categoryName: z.string(),
  dreGroup,
  accountId: id.nullable(),
  accountName: z.string().nullable(),
  clientId: id.nullable(),
  clientName: z.string().nullable(),
  caseId: id.nullable(),
  caseName: z.string().nullable(),
  recurrenceId: id.nullable(),
  occurrenceNumber: z.number().int().positive().nullable(),
  dueOn: civilDate,
  competenceOn: civilDate,
  amountCents: positiveAmount,
  settledCents: cents,
  pendingCents: cents,
  status: entryStatus,
  overdue: z.boolean(),
  reimbursable: z.boolean(),
  reimbursementStatus,
  reimbursementAgreementId: id.nullable(),
  reimbursementReceivedCents: cents.optional(),
  reimbursementTotalCents: cents.optional(),
  writeOffReason: z.string().nullable(),
  writtenOffAt: instant.nullable(),
  receiptDocumentId: id.nullable(),
  receiptDocumentName: z.string().nullable(),
  asaasPaymentId: id.nullable(),
  notes: z.string(),
  createdAt: instant,
  cancelledAt: instant.nullable(),
  cancelReason: z.string().nullable(),
});

export const financeEntryDetailDto = z.object({
  entry: financeEntryDto,
  settlements: z.array(financeSettlementDto),
});

export const financeEntriesListDto = z.object({
  entries: z.array(financeEntryDto),
  total: z.number().int().nonnegative(),
  summary: z.object({
    totalCents: aggregateCents,
    settledCents: aggregateCents,
    pendingCents: aggregateCents,
    overdueCents: aggregateCents,
  }),
  today: civilDate,
});

export const listEntriesInput = z.object({
  kind: entryKind.optional(),
  view: z.enum(['all', 'open', 'overdue', 'settled', 'cancelled']).default('open'),
  query: z.string().trim().max(180).optional(),
  categoryId: id.optional(),
  accountId: id.optional(),
  clientId: id.optional(),
  caseId: id.optional(),
  reimbursableOnly: z.boolean().default(false),
  reimbursementStatus: reimbursementStatus.optional(),
  dueFrom: civilDate.optional(),
  dueTo: civilDate.optional(),
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).max(100000).default(0),
}).refine(v => !v.dueFrom || !v.dueTo || v.dueFrom <= v.dueTo, 'O vencimento final deve ser igual ou posterior ao inicial.');

export const getEntryInput = z.object({ entryId: id });

export const financeOptionsInput = z.object({
  query: z.string().trim().max(180).optional(),
  clientId: id.optional(),
  caseId: id.optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

export const financeOptionsDto = z.object({
  clients: z.array(z.object({ id, name: z.string() })),
  cases: z.array(z.object({ id, name: z.string(), clientIds: z.array(id) })),
  documents: z.array(z.object({ id, name: z.string(), caseId: id.nullable() })),
  accounts: z.array(z.object({ id, name: z.string(), kind: accountKind, isDefault: z.boolean(), initialBalanceOn: civilDate })),
  categories: z.array(financeCategoryDto),
});

export const createEntryInput = z.object({
  kind: entryKind,
  description: z.string().trim().min(2).max(180),
  counterparty: z.string().trim().max(160).default(''),
  categoryId: id,
  accountId: id.nullable().default(null),
  clientId: id.nullable().default(null),
  caseId: id.nullable().default(null),
  dueOn: civilDate,
  competenceOn: civilDate.optional(),
  amountCents: positiveAmount,
  reimbursable: z.boolean().default(false),
  receiptDocumentId: id.nullable().default(null),
  notes: z.string().trim().max(4000).default(''),
  // Optional immediate settlement (e.g. paid today in cash/PIX)
  settledNow: z.boolean().default(false),
  settledOn: civilDate.optional(),
  settlementMethod: settlementMethod.optional(),
  // Optional recurrence
  recurrence: z.object({
    frequency: recurrenceFrequency,
    endsOn: civilDate.nullable().default(null),
    totalOccurrences: z.number().int().min(2).max(600).nullable().default(null),
  }).optional(),
  idempotencyKey: key,
}).refine(
  v => !v.reimbursable || (v.kind === 'expense' && (v.clientId !== null || v.caseId !== null)),
  'Custas reembolsáveis precisam ser uma despesa vinculada a um cliente ou caso.',
).refine(
  v => !(v.settledNow && v.recurrence),
  'Não é possível quitar imediatamente ao criar uma recorrência; dê baixa na primeira ocorrência.',
);

export const updateEntryInput = z.object({
  entryId: id,
  description: z.string().trim().min(2).max(180).optional(),
  counterparty: z.string().trim().max(160).optional(),
  categoryId: id.optional(),
  accountId: id.nullable().optional(),
  clientId: id.nullable().optional(),
  caseId: id.nullable().optional(),
  dueOn: civilDate.optional(),
  competenceOn: civilDate.optional(),
  amountCents: positiveAmount.optional(),
  reimbursable: z.boolean().optional(),
  receiptDocumentId: id.nullable().optional(),
  notes: z.string().trim().max(4000).optional(),
  idempotencyKey: key,
});

export const settleEntryInput = z.object({
  entryId: id,
  accountId: id,
  amountCents: positiveAmount,
  settledOn: civilDate,
  method: settlementMethod,
  notes: z.string().trim().max(2000).default(''),
  idempotencyKey: key,
});

export const reverseSettlementInput = z.object({
  settlementId: id,
  reason: z.string().trim().min(3).max(1000),
  idempotencyKey: key,
  approvalId: z.string().uuid().optional(),
});

export const cancelEntryInput = z.object({
  entryId: id,
  reason: z.string().trim().min(3).max(1000),
  idempotencyKey: key,
  approvalId: z.string().uuid().optional(),
});

// Recurrences
export const financeRecurrenceDto = z.object({
  id,
  kind: entryKind,
  description: z.string(),
  counterparty: z.string(),
  categoryId: id,
  categoryName: z.string(),
  accountId: id.nullable(),
  accountName: z.string().nullable(),
  clientId: id.nullable(),
  clientName: z.string().nullable(),
  caseId: id.nullable(),
  caseName: z.string().nullable(),
  amountCents: positiveAmount,
  frequency: recurrenceFrequency,
  anchorDay: z.number().int().min(1).max(31),
  startsOn: civilDate,
  endsOn: civilDate.nullable(),
  totalOccurrences: z.number().int().min(2).nullable(),
  generatedCount: z.number().int().nonnegative(),
  nextDueOn: civilDate.nullable(),
  reimbursable: z.boolean(),
  notes: z.string(),
  active: z.boolean(),
  createdAt: instant,
});

export const listRecurrencesInput = z.object({
  includeInactive: z.boolean().default(false),
});

export const financeRecurrencesListDto = z.object({
  recurrences: z.array(financeRecurrenceDto),
});

export const updateRecurrenceInput = z.object({
  recurrenceId: id,
  description: z.string().trim().min(2).max(180).optional(),
  counterparty: z.string().trim().max(160).optional(),
  categoryId: id.optional(),
  accountId: id.nullable().optional(),
  amountCents: positiveAmount.optional(),
  notes: z.string().trim().max(4000).optional(),
  applyToOpenFuture: z.boolean().default(true),
  idempotencyKey: key,
});

export const extendRecurrenceInput = z.object({
  recurrenceId: id,
  count: z.number().int().min(1).max(24).default(12),
  idempotencyKey: key,
});

export const cancelRecurrenceInput = z.object({
  recurrenceId: id,
  cancelOpenFuture: z.boolean().default(true),
  reason: z.string().trim().min(3).max(1000).default('Recorrência encerrada.'),
  idempotencyKey: key,
});

// Reimbursements
export const billReimbursementInput = z.object({
  entryIds: z.array(id).min(1).max(50),
  clientId: id,
  title: z.string().trim().min(2).max(180).optional(),
  dueOn: civilDate,
  installmentCount: z.number().int().min(1).max(24).default(1),
  notes: z.string().trim().max(4000).default(''),
  idempotencyKey: key,
});

export const billReimbursementDto = z.object({
  agreementId: id,
  entryIds: z.array(id),
  totalCents: aggregateCents,
  installmentCount: z.number().int().positive(),
});

export const writeOffReimbursementInput = z.object({
  entryId: id,
  reason: z.string().trim().min(3).max(1000),
  idempotencyKey: key,
});

// Transfers
export const financeTransferDto = z.object({
  id,
  fromAccountId: id,
  fromAccountName: z.string(),
  toAccountId: id,
  toAccountName: z.string(),
  amountCents: positiveAmount,
  transferredOn: civilDate,
  notes: z.string(),
  createdAt: instant,
  cancelledAt: instant.nullable(),
  cancelReason: z.string().nullable(),
});

export const listTransfersInput = z.object({
  accountId: id.optional(),
  includeCancelled: z.boolean().default(false),
  limit: z.number().int().min(1).max(100).default(50),
});

export const financeTransfersListDto = z.object({
  transfers: z.array(financeTransferDto),
});

export const createTransferInput = z.object({
  fromAccountId: id,
  toAccountId: id,
  amountCents: positiveAmount,
  transferredOn: civilDate,
  notes: z.string().trim().max(1000).default(''),
  idempotencyKey: key,
}).refine(v => v.fromAccountId !== v.toAccountId, 'Escolha contas diferentes para a transferência.');

export const cancelTransferInput = z.object({
  transferId: id,
  reason: z.string().trim().min(3).max(1000),
  idempotencyKey: key,
});

// Reports: Overview, Cashflow & DRE
export const financeOverviewInput = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
});

export const cashflowBucketDto = z.object({
  key: z.string(),
  label: z.string(),
  isOverdueBucket: z.boolean().default(false),
  inflowRealizedCents: aggregateCents,
  outflowRealizedCents: aggregateCents,
  inflowExpectedCents: aggregateCents,
  outflowExpectedCents: aggregateCents,
  netRealizedCents: signedAggregateCents,
  netProjectedCents: signedAggregateCents,
  runningBalanceCents: signedAggregateCents,
});

export const financeOverviewDto = z.object({
  today: civilDate,
  month: z.string(),
  totalBalanceCents: signedAggregateCents,
  unassignedHonorariosCents: aggregateCents,
  accounts: z.array(financeAccountDto),
  monthSummary: z.object({
    inflowRealizedCents: aggregateCents,
    outflowRealizedCents: aggregateCents,
    netRealizedCents: signedAggregateCents,
    inflowExpectedCents: aggregateCents,
    outflowExpectedCents: aggregateCents,
  }),
  attention: z.object({
    overdueReceivableCents: aggregateCents,
    overdueReceivableCount: z.number().int().nonnegative(),
    overduePayableCents: aggregateCents,
    overduePayableCount: z.number().int().nonnegative(),
    next7DaysReceivableCents: aggregateCents,
    next7DaysPayableCents: aggregateCents,
    pendingReimbursementsCents: aggregateCents,
    pendingReimbursementsCount: z.number().int().nonnegative(),
  }),
  projection: z.object({
    days30NetCents: signedAggregateCents,
    days60NetCents: signedAggregateCents,
    days90NetCents: signedAggregateCents,
    days30BalanceCents: signedAggregateCents,
    days60BalanceCents: signedAggregateCents,
    days90BalanceCents: signedAggregateCents,
  }),
  monthlySeries: z.array(cashflowBucketDto),
});

export const cashflowInput = z.object({
  from: civilDate,
  to: civilDate,
  granularity: z.enum(['day', 'month']).default('month'),
  accountId: id.optional(),
}).refine(v => v.from <= v.to, 'A data final deve ser igual ou posterior à inicial.');

export const cashflowDto = z.object({
  today: civilDate,
  from: civilDate,
  to: civilDate,
  granularity: z.enum(['day', 'month']),
  openingBalanceCents: signedAggregateCents,
  unassignedHonorariosCents: aggregateCents,
  overdueBucket: cashflowBucketDto,
  buckets: z.array(cashflowBucketDto),
  totals: z.object({
    inflowRealizedCents: aggregateCents,
    outflowRealizedCents: aggregateCents,
    inflowExpectedCents: aggregateCents,
    outflowExpectedCents: aggregateCents,
    netRealizedCents: signedAggregateCents,
    netProjectedCents: signedAggregateCents,
  }),
});

export const dreInput = z.object({
  from: civilDate,
  to: civilDate,
  basis: z.enum(['cash', 'competence']).default('cash'),
}).refine(v => v.from <= v.to, 'A data final deve ser igual ou posterior à inicial.');

export const dreCategoryLineDto = z.object({
  categoryId: z.string(),
  categoryName: z.string(),
  dreGroup,
  amountCents: aggregateCents,
});

export const dreDto = z.object({
  from: civilDate,
  to: civilDate,
  basis: z.enum(['cash', 'competence']),
  grossRevenueCents: aggregateCents,
  feeIncomeCents: aggregateCents,
  otherIncomeCents: aggregateCents,
  taxAndFeesCents: aggregateCents,
  netRevenueCents: signedAggregateCents,
  caseCostCents: aggregateCents,
  partnerPayoutCents: aggregateCents,
  contributionMarginCents: signedAggregateCents,
  operatingExpenseCents: aggregateCents,
  operatingResultCents: signedAggregateCents,
  ownerDrawCents: aggregateCents,
  netAfterDrawCents: signedAggregateCents,
  lines: z.array(dreCategoryLineDto),
  /** Off-DRE reimbursable client advances: never inflate revenue or operating costs. */
  reimbursableAdvances: z.object({
    paidInPeriodCents: aggregateCents,
    reimbursedInPeriodCents: aggregateCents,
    writtenOffInPeriodCents: aggregateCents,
    openBalanceCents: aggregateCents,
  }),
});

export type FinanceAccount = z.output<typeof financeAccountDto>;
export type FinanceAccountsList = z.output<typeof financeAccountsListDto>;
export type FinanceCategory = z.output<typeof financeCategoryDto>;
export type FinanceCategoriesList = z.output<typeof financeCategoriesListDto>;
export type FinanceSettlement = z.output<typeof financeSettlementDto>;
export type FinanceEntry = z.output<typeof financeEntryDto>;
export type FinanceEntryDetail = z.output<typeof financeEntryDetailDto>;
export type FinanceEntriesList = z.output<typeof financeEntriesListDto>;
export type FinanceOptions = z.output<typeof financeOptionsDto>;
export type FinanceRecurrence = z.output<typeof financeRecurrenceDto>;
export type FinanceRecurrencesList = z.output<typeof financeRecurrencesListDto>;
export type FinanceTransfer = z.output<typeof financeTransferDto>;
export type FinanceTransfersList = z.output<typeof financeTransfersListDto>;
export type FinanceOverview = z.output<typeof financeOverviewDto>;
export type CashflowBucket = z.output<typeof cashflowBucketDto>;
export type CashflowReport = z.output<typeof cashflowDto>;
export type DreReport = z.output<typeof dreDto>;
export type BillReimbursementResult = z.output<typeof billReimbursementDto>;
