import 'server-only';
import { z } from 'zod';
import { withTransaction, type Transaction } from '@/lib/database';
import type { WorkspaceContext } from '@/lib/application/context';
import * as contract from './contracts';
import { addDays, daysInMonth, formatCivilDate, nextOccurrenceDate, parseCivilDate, todayInSaoPaulo } from './defaults';
import { accountBalancesCte, accountBalancesParams, authorizeFinance, financeInvalid, financeMissing, unassignedHonorariosBalance } from './shared';

/*
 * Read-only reports of the Financeiro: overview, cash flow and managerial DRE.
 * Every query runs in a REPEATABLE READ READ ONLY transaction and is scoped by `office_id`
 * of the active office; honorários of shared cases owned by other offices never enter the sums.
 * Recurrences past their last materialized occurrence are projected in memory only.
 */

const MAX_DAY_BUCKETS = 62;
const MAX_MONTH_BUCKETS = 24;
const MAX_VIRTUAL_OCCURRENCES = 2000;
const MAX_CSV_ROWS = 20000;
const MONTH_LABELS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

type Frequency = z.output<typeof contract.recurrenceFrequency>;
type DreGroup = z.output<typeof contract.dreGroup>;
type RealizedFlow = { day: string; inflow: number; outflow: number };
type ExpectedItem = { day: string; kind: 'income' | 'expense'; cents: number; source: 'entry' | 'installment' | 'recurrence' };

async function readOnly<T>(action: (tx: Transaction) => Promise<T>): Promise<T> {
  return withTransaction(async tx => {
    await tx.prepare('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY').run();
    return action(tx);
  });
}

const num = (value: unknown) => Number(value ?? 0);
const monthKey = (day: string) => day.slice(0, 7);
const monthStart = (month: string) => `${month}-01`;
const monthEnd = (month: string) => {
  const [year, m] = month.split('-').map(Number);
  return formatCivilDate(year, m, daysInMonth(year, m));
};
const shiftMonth = (month: string, delta: number) => {
  const [year, m] = month.split('-').map(Number);
  const total = year * 12 + (m - 1) + delta;
  return `${String(Math.floor(total / 12)).padStart(4, '0')}-${String((total % 12) + 1).padStart(2, '0')}`;
};
const monthDistance = (fromMonth: string, toMonth: string) => {
  const [fy, fm] = fromMonth.split('-').map(Number);
  const [ty, tm] = toMonth.split('-').map(Number);
  return (ty * 12 + tm) - (fy * 12 + fm);
};
const monthLabel = (month: string) => `${MONTH_LABELS[Number(month.slice(5, 7)) - 1]}/${month.slice(0, 4)}`;
const dayLabel = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const dayDistance = (from: string, to: string) => {
  const a = parseCivilDate(from);
  const b = parseCivilDate(to);
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000);
};

async function assertAccount(tx: Transaction, officeId: string, accountId: string) {
  const row = await tx.prepare('SELECT id FROM finance_account WHERE office_id = ? AND id = ?').get(officeId, accountId);
  if (!row) throw financeMissing('Conta financeira não encontrada neste escritório.');
}

/**
 * Balance of one account (or all accounts of the office) at the start of `day`.
 * Initial balances count only from `initial_balance_on`; accounts opened later are returned apart
 * so the cash flow adds them on their opening day without counting them as income.
 */
async function balanceBefore(tx: Transaction, officeId: string, day: string, accountId?: string) {
  const rows = await tx.prepare(`SELECT a.id, a.initial_balance_cents, a.initial_balance_on,
      COALESCE((SELECT SUM(CASE WHEN e.kind = 'income' THEN s.amount_cents ELSE -s.amount_cents END)
        FROM finance_settlement s
        JOIN finance_entry e ON e.office_id = s.office_id AND e.id = s.entry_id
        LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
        WHERE s.office_id = a.office_id AND s.account_id = a.id AND v.settlement_id IS NULL
          AND s.settled_on >= a.initial_balance_on AND s.settled_on < ?::date), 0)::bigint AS settled_cents,
      COALESCE((SELECT SUM(r.amount_cents)
        FROM honorario_receipt r
        LEFT JOIN honorario_receipt_reversal v ON v.office_id = r.office_id AND v.receipt_id = r.id
        WHERE r.office_id = a.office_id AND r.account_id = a.id AND v.receipt_id IS NULL
          AND r.received_on >= a.initial_balance_on AND r.received_on < ?::date), 0)::bigint AS received_cents,
      COALESCE((SELECT SUM(CASE WHEN t.to_account_id = a.id THEN t.amount_cents ELSE -t.amount_cents END)
        FROM finance_transfer t
        WHERE t.office_id = a.office_id AND t.cancelled_at IS NULL AND (t.to_account_id = a.id OR t.from_account_id = a.id)
          AND t.transferred_on >= a.initial_balance_on AND t.transferred_on < ?::date), 0)::bigint AS transfer_cents
    FROM finance_account a
    WHERE a.office_id = ? ${accountId ? 'AND a.id = ?' : ''}`)
    .all<{ id: string; initial_balance_cents: number; initial_balance_on: string; settled_cents: number; received_cents: number; transfer_cents: number }>(
      day, day, day, officeId, ...(accountId ? [accountId] : []),
    );
  let cents = 0;
  const laterOpenings: { day: string; cents: number }[] = [];
  for (const row of rows) {
    cents += num(row.settled_cents) + num(row.received_cents) + num(row.transfer_cents);
    if (row.initial_balance_on <= day) cents += num(row.initial_balance_cents);
    else if (num(row.initial_balance_cents) !== 0) laterOpenings.push({ day: row.initial_balance_on, cents: num(row.initial_balance_cents) });
  }
  if (!accountId) {
    const legacy = await tx.prepare(`SELECT COALESCE(SUM(r.amount_cents), 0)::bigint AS cents
      FROM honorario_receipt r
      LEFT JOIN honorario_receipt_reversal v ON v.office_id = r.office_id AND v.receipt_id = r.id
      WHERE r.office_id = ? AND r.account_id IS NULL AND v.receipt_id IS NULL AND r.received_on < ?::date`)
      .get<{ cents: number }>(officeId, day);
    cents += num(legacy?.cents);
  }
  return { cents, laterOpenings };
}

/** Money that actually moved, per day. Transfers only count when a single account is analysed. */
async function realizedFlows(tx: Transaction, officeId: string, from: string, to: string, accountId?: string): Promise<RealizedFlow[]> {
  const parts: string[] = [];
  const params: unknown[] = [];
  parts.push(`SELECT s.settled_on AS d,
      CASE WHEN e.kind = 'income' THEN s.amount_cents ELSE 0 END AS inflow,
      CASE WHEN e.kind = 'expense' THEN s.amount_cents ELSE 0 END AS outflow
    FROM finance_settlement s
    JOIN finance_entry e ON e.office_id = s.office_id AND e.id = s.entry_id
    JOIN finance_account a ON a.office_id = s.office_id AND a.id = s.account_id
    LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
    WHERE s.office_id = ? AND v.settlement_id IS NULL AND s.settled_on >= a.initial_balance_on
      AND s.settled_on BETWEEN ?::date AND ?::date ${accountId ? 'AND s.account_id = ?' : ''}`);
  params.push(officeId, from, to, ...(accountId ? [accountId] : []));
  parts.push(`SELECT r.received_on AS d, r.amount_cents AS inflow, 0 AS outflow
    FROM honorario_receipt r
    LEFT JOIN finance_account a ON a.office_id = r.office_id AND a.id = r.account_id
    LEFT JOIN honorario_receipt_reversal v ON v.office_id = r.office_id AND v.receipt_id = r.id
    WHERE r.office_id = ? AND v.receipt_id IS NULL AND r.received_on BETWEEN ?::date AND ?::date
      AND (r.account_id IS NULL OR r.received_on >= a.initial_balance_on) ${accountId ? 'AND r.account_id = ?' : ''}`);
  params.push(officeId, from, to, ...(accountId ? [accountId] : []));
  if (accountId) {
    parts.push(`SELECT t.transferred_on AS d,
        CASE WHEN t.to_account_id = ? THEN t.amount_cents ELSE 0 END AS inflow,
        CASE WHEN t.from_account_id = ? THEN t.amount_cents ELSE 0 END AS outflow
      FROM finance_transfer t
      JOIN finance_account a ON a.office_id = t.office_id AND a.id = ?
      WHERE t.office_id = ? AND t.cancelled_at IS NULL AND (t.to_account_id = ? OR t.from_account_id = ?)
        AND t.transferred_on >= a.initial_balance_on AND t.transferred_on BETWEEN ?::date AND ?::date`);
    params.push(accountId, accountId, accountId, officeId, accountId, accountId, from, to);
  }
  const rows = await tx.prepare(`SELECT m.d, SUM(m.inflow)::bigint AS inflow, SUM(m.outflow)::bigint AS outflow
    FROM (${parts.join(' UNION ALL ')}) m GROUP BY m.d ORDER BY m.d`)
    .all<{ d: string; inflow: number; outflow: number }>(...params);
  return rows.map(row => ({ day: row.d, inflow: num(row.inflow), outflow: num(row.outflow) }));
}

/** Projects the occurrences of an active recurrence that were not materialized yet, without writing. */
export function projectRecurrenceDates(rec: {
  frequency: Frequency; anchorDay: number; endsOn: string | null; totalOccurrences: number | null;
  generatedCount: number; nextDueOn: string | null;
}, until: string): string[] {
  const dates: string[] = [];
  let count = rec.generatedCount;
  let due = rec.nextDueOn;
  while (due && due <= until && dates.length < MAX_VIRTUAL_OCCURRENCES) {
    if (rec.totalOccurrences !== null && count >= rec.totalOccurrences) break;
    if (rec.endsOn !== null && due > rec.endsOn) break;
    count += 1;
    dates.push(due);
    due = nextOccurrenceDate(due, rec.frequency, rec.anchorDay);
  }
  return dates;
}

/**
 * Open amounts due up to `to`: unsettled entries, unpaid honorário installments of the office's own
 * agreements and virtual recurrence occurrences. Installments have no account, so they are left out
 * when one account is analysed.
 */
async function expectedItems(tx: Transaction, officeId: string, to: string, accountId?: string): Promise<ExpectedItem[]> {
  const items: ExpectedItem[] = [];
  const entries = await tx.prepare(`WITH settled AS (
      SELECT s.entry_id, SUM(s.amount_cents)::bigint AS cents
      FROM finance_settlement s
      LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
      WHERE s.office_id = ? AND v.settlement_id IS NULL
      GROUP BY s.entry_id
    )
    SELECT e.kind, e.due_on AS d, (e.amount_cents - COALESCE(st.cents, 0))::bigint AS pending
    FROM finance_entry e
    LEFT JOIN settled st ON st.entry_id = e.id
    WHERE e.office_id = ? AND e.cancelled_at IS NULL AND e.due_on <= ?::date
      AND e.amount_cents > COALESCE(st.cents, 0) ${accountId ? 'AND e.account_id = ?' : ''}`)
    .all<{ kind: 'income' | 'expense'; d: string; pending: number }>(officeId, officeId, to, ...(accountId ? [accountId] : []));
  for (const row of entries) items.push({ day: row.d, kind: row.kind, cents: num(row.pending), source: 'entry' });

  if (!accountId) {
    const installments = await tx.prepare(`WITH received AS (
        SELECT r.installment_id, SUM(r.amount_cents)::bigint AS cents
        FROM honorario_receipt r
        LEFT JOIN honorario_receipt_reversal v ON v.office_id = r.office_id AND v.receipt_id = r.id
        WHERE r.office_id = ? AND v.receipt_id IS NULL
        GROUP BY r.installment_id
      )
      SELECT i.due_on AS d, (i.amount_cents - COALESCE(r.cents, 0))::bigint AS pending
      FROM honorario_installment i
      JOIN honorario_agreement a ON a.office_id = i.office_id AND a.id = i.agreement_id
      LEFT JOIN received r ON r.installment_id = i.id
      WHERE i.office_id = ? AND a.office_id = ? AND a.cancelled_at IS NULL AND i.due_on <= ?::date
        AND i.amount_cents > COALESCE(r.cents, 0)`)
      .all<{ d: string; pending: number }>(officeId, officeId, officeId, to);
    for (const row of installments) items.push({ day: row.d, kind: 'income', cents: num(row.pending), source: 'installment' });
  }

  const recurrences = await tx.prepare(`SELECT kind, amount_cents, frequency, anchor_day, ends_on, total_occurrences, generated_count, next_due_on
    FROM finance_recurrence
    WHERE office_id = ? AND active = TRUE AND next_due_on IS NOT NULL AND next_due_on <= ?::date ${accountId ? 'AND account_id = ?' : ''}`)
    .all<{
      kind: 'income' | 'expense'; amount_cents: number; frequency: Frequency; anchor_day: number; ends_on: string | null;
      total_occurrences: number | null; generated_count: number; next_due_on: string | null;
    }>(officeId, to, ...(accountId ? [accountId] : []));
  for (const rec of recurrences) {
    const dates = projectRecurrenceDates({
      frequency: rec.frequency,
      anchorDay: num(rec.anchor_day),
      endsOn: rec.ends_on,
      totalOccurrences: rec.total_occurrences === null ? null : num(rec.total_occurrences),
      generatedCount: num(rec.generated_count),
      nextDueOn: rec.next_due_on,
    }, to);
    for (const day of dates) items.push({ day, kind: rec.kind, cents: num(rec.amount_cents), source: 'recurrence' });
  }
  return items;
}

function emptyBucket(key: string, label: string, isOverdueBucket = false): contract.CashflowBucket {
  return {
    key, label, isOverdueBucket,
    inflowRealizedCents: 0, outflowRealizedCents: 0, inflowExpectedCents: 0, outflowExpectedCents: 0,
    netRealizedCents: 0, netProjectedCents: 0, runningBalanceCents: 0,
  };
}

function finishBucket(bucket: contract.CashflowBucket) {
  bucket.netRealizedCents = bucket.inflowRealizedCents - bucket.outflowRealizedCents;
  bucket.netProjectedCents = bucket.inflowRealizedCents + bucket.inflowExpectedCents - bucket.outflowRealizedCents - bucket.outflowExpectedCents;
}

function addExpected(bucket: contract.CashflowBucket, item: ExpectedItem) {
  if (item.kind === 'income') bucket.inflowExpectedCents += item.cents;
  else bucket.outflowExpectedCents += item.cents;
}

async function buildCashflow(
  tx: Transaction,
  officeId: string,
  input: z.output<typeof contract.cashflowInput>,
  today: string,
): Promise<contract.CashflowReport> {
  const { from, to, granularity, accountId } = input;
  if (granularity === 'day' && dayDistance(from, to) + 1 > MAX_DAY_BUCKETS) {
    throw financeInvalid(`O fluxo diário aceita no máximo ${MAX_DAY_BUCKETS} dias. Reduza o período ou use a visão mensal.`);
  }
  if (granularity === 'month' && monthDistance(monthKey(from), monthKey(to)) + 1 > MAX_MONTH_BUCKETS) {
    throw financeInvalid(`O fluxo mensal aceita no máximo ${MAX_MONTH_BUCKETS} meses.`);
  }
  if (accountId) await assertAccount(tx, officeId, accountId);

  const keyOf = (day: string) => (granularity === 'day' ? day : monthKey(day));
  const buckets: contract.CashflowBucket[] = [];
  const byKey = new Map<string, contract.CashflowBucket>();
  if (granularity === 'day') {
    for (let day = from; day <= to; day = addDays(day, 1)) buckets.push(emptyBucket(day, dayLabel(day)));
  } else {
    for (let month = monthKey(from); month <= monthKey(to); month = shiftMonth(month, 1)) buckets.push(emptyBucket(month, monthLabel(month)));
  }
  for (const bucket of buckets) byKey.set(bucket.key, bucket);

  const opening = await balanceBefore(tx, officeId, from, accountId);
  const adjustments = new Map<string, number>();
  for (const item of opening.laterOpenings) {
    if (item.day > to) continue;
    const key = keyOf(item.day);
    adjustments.set(key, (adjustments.get(key) ?? 0) + item.cents);
  }

  for (const flow of await realizedFlows(tx, officeId, from, to, accountId)) {
    const bucket = byKey.get(keyOf(flow.day));
    if (!bucket) continue;
    bucket.inflowRealizedCents += flow.inflow;
    bucket.outflowRealizedCents += flow.outflow;
  }

  const overdueBucket = emptyBucket('overdue', 'Vencidos', true);
  let carryCents = 0;
  for (const item of await expectedItems(tx, officeId, to, accountId)) {
    if (item.day < today) addExpected(overdueBucket, item);
    else if (item.day < from) carryCents += item.kind === 'income' ? item.cents : -item.cents;
    else {
      const bucket = byKey.get(keyOf(item.day));
      if (bucket) addExpected(bucket, item);
    }
  }

  finishBucket(overdueBucket);
  let running = opening.cents + overdueBucket.netProjectedCents;
  overdueBucket.runningBalanceCents = running;
  // Open amounts due between today and a future `from` still move the projected balance.
  running += carryCents;
  for (const bucket of buckets) {
    finishBucket(bucket);
    running += (adjustments.get(bucket.key) ?? 0) + bucket.netProjectedCents;
    bucket.runningBalanceCents = running;
  }

  const sum = (pick: (b: contract.CashflowBucket) => number) => buckets.reduce((total, b) => total + pick(b), 0);
  const inflowRealizedCents = sum(b => b.inflowRealizedCents);
  const outflowRealizedCents = sum(b => b.outflowRealizedCents);
  const inflowExpectedCents = sum(b => b.inflowExpectedCents) + overdueBucket.inflowExpectedCents;
  const outflowExpectedCents = sum(b => b.outflowExpectedCents) + overdueBucket.outflowExpectedCents;
  const unassignedHonorariosCents = accountId ? 0 : await unassignedHonorariosBalance(tx, officeId);

  return contract.cashflowDto.parse({
    today, from, to, granularity,
    openingBalanceCents: opening.cents,
    unassignedHonorariosCents,
    overdueBucket,
    buckets,
    totals: {
      inflowRealizedCents,
      outflowRealizedCents,
      inflowExpectedCents,
      outflowExpectedCents,
      netRealizedCents: inflowRealizedCents - outflowRealizedCents,
      netProjectedCents: inflowRealizedCents + inflowExpectedCents - outflowRealizedCents - outflowExpectedCents,
    },
  });
}

export async function getCashflowReport(
  context: WorkspaceContext,
  raw: z.input<typeof contract.cashflowInput>,
): Promise<contract.CashflowReport> {
  context = await authorizeFinance(context);
  const input = contract.cashflowInput.parse(raw);
  const today = todayInSaoPaulo();
  return readOnly(tx => buildCashflow(tx, context.officeId, input, today));
}

export async function getFinanceOverview(
  context: WorkspaceContext,
  raw: z.input<typeof contract.financeOverviewInput> = {},
): Promise<contract.FinanceOverview> {
  context = await authorizeFinance(context);
  const input = contract.financeOverviewInput.parse(raw);
  const today = todayInSaoPaulo();
  const month = input.month ?? monthKey(today);
  const monthNumber = Number(month.slice(5, 7));
  if (monthNumber < 1 || monthNumber > 12) throw financeInvalid('Informe um mês válido no formato AAAA-MM.');
  const officeId = context.officeId;

  return readOnly(async tx => {
    const accounts = contract.financeAccountDto.array().parse(
      await tx.prepare(`${accountBalancesCte} SELECT * FROM account_balances WHERE archivedAt IS NULL ORDER BY isDefault DESC, name, id`)
        .all(...accountBalancesParams(officeId)),
    );
    const totalBalanceCents = accounts.reduce((sum, a) => sum + a.balanceCents, 0);
    const unassignedHonorariosCents = await unassignedHonorariosBalance(tx, officeId);

    const from = monthStart(month);
    const to = monthEnd(month);
    const realized = await realizedFlows(tx, officeId, from, to);
    const inflowRealizedCents = realized.reduce((sum, f) => sum + f.inflow, 0);
    const outflowRealizedCents = realized.reduce((sum, f) => sum + f.outflow, 0);

    const horizon = addDays(today, 90);
    const items = await expectedItems(tx, officeId, to > horizon ? to : horizon);
    let inflowExpectedCents = 0;
    let outflowExpectedCents = 0;
    const attention = {
      overdueReceivableCents: 0, overdueReceivableCount: 0,
      overduePayableCents: 0, overduePayableCount: 0,
      next7DaysReceivableCents: 0, next7DaysPayableCents: 0,
      pendingReimbursementsCents: 0, pendingReimbursementsCount: 0,
    };
    const next7 = addDays(today, 7);
    const limits = { d30: addDays(today, 30), d60: addDays(today, 60), d90: horizon };
    const net = { d30: 0, d60: 0, d90: 0 };
    for (const item of items) {
      const signed = item.kind === 'income' ? item.cents : -item.cents;
      if (item.day >= from && item.day <= to) {
        if (item.kind === 'income') inflowExpectedCents += item.cents;
        else outflowExpectedCents += item.cents;
      }
      if (item.day < today) {
        if (item.kind === 'income') {
          attention.overdueReceivableCents += item.cents;
          if (item.source !== 'recurrence') attention.overdueReceivableCount += 1;
        } else {
          attention.overduePayableCents += item.cents;
          if (item.source !== 'recurrence') attention.overduePayableCount += 1;
        }
      } else if (item.day < next7) {
        if (item.kind === 'income') attention.next7DaysReceivableCents += item.cents;
        else attention.next7DaysPayableCents += item.cents;
      }
      // Overdue amounts stay in every projection: they are still expected to move.
      if (item.day <= limits.d30) net.d30 += signed;
      if (item.day <= limits.d60) net.d60 += signed;
      if (item.day <= limits.d90) net.d90 += signed;
    }

    const reimbursements = await tx.prepare(`SELECT COALESCE(SUM(amount_cents), 0)::bigint AS cents, COUNT(*)::bigint AS total
      FROM finance_entry
      WHERE office_id = ? AND reimbursable = TRUE AND reimbursement_status = 'pending' AND cancelled_at IS NULL`)
      .get<{ cents: number; total: number }>(officeId);
    attention.pendingReimbursementsCents = num(reimbursements?.cents);
    attention.pendingReimbursementsCount = num(reimbursements?.total);

    const series = await buildCashflow(tx, officeId, {
      from: monthStart(shiftMonth(month, -5)), to, granularity: 'month',
    }, today);

    const currentCash = totalBalanceCents + unassignedHonorariosCents;
    return contract.financeOverviewDto.parse({
      today, month, totalBalanceCents, unassignedHonorariosCents, accounts,
      monthSummary: {
        inflowRealizedCents,
        outflowRealizedCents,
        netRealizedCents: inflowRealizedCents - outflowRealizedCents,
        inflowExpectedCents,
        outflowExpectedCents,
      },
      attention,
      projection: {
        days30NetCents: net.d30,
        days60NetCents: net.d60,
        days90NetCents: net.d90,
        days30BalanceCents: currentCash + net.d30,
        days60BalanceCents: currentCash + net.d60,
        days90BalanceCents: currentCash + net.d90,
      },
      monthlySeries: series.buckets,
    });
  });
}

type DreRow = { category_id: string | null; category_name: string | null; sort_order: number | null; dre_group: DreGroup | null; cents: number };

const SUCCESS_FEE_SQL = `COALESCE(jsonb_path_exists(a.pricing, '$.** ? (@.due == "success" || @.contingency == true || @.kind == "success_fee")', '{}'::jsonb, true), FALSE)`;

async function buildDre(tx: Transaction, officeId: string, input: z.output<typeof contract.dreInput>): Promise<contract.DreReport> {
  const { from, to, basis } = input;
  // Reimbursable advances stay outside the result unless the office absorbed them.
  const entryRows = basis === 'cash'
    ? await tx.prepare(`SELECT c.id AS category_id, c.name AS category_name, c.sort_order,
          CASE WHEN e.reimbursable THEN 'case_cost' ELSE c.dre_group END AS dre_group,
          SUM(s.amount_cents)::bigint AS cents
        FROM finance_settlement s
        JOIN finance_entry e ON e.office_id = s.office_id AND e.id = s.entry_id
        JOIN finance_category c ON c.office_id = e.office_id AND c.id = e.category_id
        LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
        WHERE s.office_id = ? AND v.settlement_id IS NULL AND s.settled_on BETWEEN ?::date AND ?::date
          AND (e.reimbursable = FALSE OR e.reimbursement_status = 'written_off')
        GROUP BY 1, 2, 3, 4`).all<DreRow>(officeId, from, to)
    : await tx.prepare(`SELECT c.id AS category_id, c.name AS category_name, c.sort_order,
          CASE WHEN e.reimbursable THEN 'case_cost' ELSE c.dre_group END AS dre_group,
          SUM(e.amount_cents)::bigint AS cents
        FROM finance_entry e
        JOIN finance_category c ON c.office_id = e.office_id AND c.id = e.category_id
        WHERE e.office_id = ? AND e.cancelled_at IS NULL AND e.competence_on BETWEEN ?::date AND ?::date
          AND (e.reimbursable = FALSE OR e.reimbursement_status = 'written_off')
        GROUP BY 1, 2, 3, 4`).all<DreRow>(officeId, from, to);

  // Honorários of this office only; reimbursement agreements never count as revenue.
  const honorarioRows = basis === 'cash'
    ? await tx.prepare(`WITH fallback AS (
          SELECT id, name, sort_order, dre_group FROM finance_category WHERE office_id = ? AND system_code = 'honorarios_contratuais' LIMIT 1
        )
        SELECT COALESCE(c.id, f.id) AS category_id, COALESCE(c.name, f.name) AS category_name,
          COALESCE(c.sort_order, f.sort_order) AS sort_order, COALESCE(c.dre_group, f.dre_group) AS dre_group,
          SUM(r.amount_cents)::bigint AS cents
        FROM honorario_receipt r
        JOIN honorario_installment i ON i.office_id = r.office_id AND i.id = r.installment_id
        JOIN honorario_agreement a ON a.office_id = i.office_id AND a.id = i.agreement_id
        LEFT JOIN finance_category c ON c.office_id = a.office_id AND c.id = a.category_id
        LEFT JOIN fallback f ON TRUE
        LEFT JOIN honorario_receipt_reversal v ON v.office_id = r.office_id AND v.receipt_id = r.id
        WHERE r.office_id = ? AND a.office_id = ? AND a.origin = 'fee' AND v.receipt_id IS NULL
          AND r.received_on BETWEEN ?::date AND ?::date
        GROUP BY 1, 2, 3, 4`).all<DreRow>(officeId, officeId, officeId, from, to)
    : await tx.prepare(`WITH fallback AS (
          SELECT id, name, sort_order, dre_group FROM finance_category WHERE office_id = ? AND system_code = 'honorarios_contratuais' LIMIT 1
        ),
        agreements AS (
          SELECT a.id, a.office_id, a.category_id, a.cancelled_at, ${SUCCESS_FEE_SQL} AS success
          FROM honorario_agreement a WHERE a.office_id = ? AND a.origin = 'fee'
        ),
        amounts AS (
          SELECT g.id AS agreement_id, i.amount_cents AS cents
          FROM honorario_installment i
          JOIN agreements g ON g.office_id = i.office_id AND g.id = i.agreement_id
          WHERE g.success = FALSE AND g.cancelled_at IS NULL AND i.due_on BETWEEN ?::date AND ?::date
          UNION ALL
          SELECT g.id AS agreement_id, r.amount_cents AS cents
          FROM honorario_receipt r
          JOIN honorario_installment i ON i.office_id = r.office_id AND i.id = r.installment_id
          JOIN agreements g ON g.office_id = i.office_id AND g.id = i.agreement_id
          LEFT JOIN honorario_receipt_reversal v ON v.office_id = r.office_id AND v.receipt_id = r.id
          WHERE g.success = TRUE AND v.receipt_id IS NULL AND r.received_on BETWEEN ?::date AND ?::date
        )
        SELECT COALESCE(c.id, f.id) AS category_id, COALESCE(c.name, f.name) AS category_name,
          COALESCE(c.sort_order, f.sort_order) AS sort_order, COALESCE(c.dre_group, f.dre_group) AS dre_group,
          SUM(m.cents)::bigint AS cents
        FROM amounts m
        JOIN agreements g ON g.id = m.agreement_id
        LEFT JOIN finance_category c ON c.office_id = g.office_id AND c.id = g.category_id
        LEFT JOIN fallback f ON TRUE
        GROUP BY 1, 2, 3, 4`).all<DreRow>(officeId, officeId, from, to, from, to);

  const lines = new Map<string, contract.DreReport['lines'][number] & { sortOrder: number }>();
  for (const row of [...entryRows, ...honorarioRows]) {
    const cents = num(row.cents);
    if (cents === 0) continue;
    const categoryId = row.category_id ?? 'honorarios_contratuais';
    const group = contract.dreGroup.parse(row.dre_group ?? 'fee_income');
    const key = `${group}:${categoryId}`;
    const line = lines.get(key) ?? {
      categoryId,
      categoryName: row.category_name ?? 'Honorários contratuais',
      dreGroup: group,
      amountCents: 0,
      sortOrder: row.sort_order === null ? 10 : num(row.sort_order),
    };
    line.amountCents += cents;
    lines.set(key, line);
  }

  const groupOrder: DreGroup[] = ['fee_income', 'other_income', 'tax_and_fees', 'case_cost', 'partner_payout', 'operating_expense', 'owner_draw'];
  const sorted = [...lines.values()].sort((a, b) =>
    groupOrder.indexOf(a.dreGroup) - groupOrder.indexOf(b.dreGroup) || a.sortOrder - b.sortOrder || a.categoryName.localeCompare(b.categoryName, 'pt-BR'));
  const total = (group: DreGroup) => sorted.filter(l => l.dreGroup === group).reduce((sum, l) => sum + l.amountCents, 0);

  const feeIncomeCents = total('fee_income');
  const otherIncomeCents = total('other_income');
  const grossRevenueCents = feeIncomeCents + otherIncomeCents;
  const taxAndFeesCents = total('tax_and_fees');
  const netRevenueCents = grossRevenueCents - taxAndFeesCents;
  const caseCostCents = total('case_cost');
  const partnerPayoutCents = total('partner_payout');
  const contributionMarginCents = netRevenueCents - caseCostCents - partnerPayoutCents;
  const operatingExpenseCents = total('operating_expense');
  const operatingResultCents = contributionMarginCents - operatingExpenseCents;
  const ownerDrawCents = total('owner_draw');

  const advances = await tx.prepare(`SELECT
      (SELECT COALESCE(SUM(s.amount_cents), 0)::bigint
        FROM finance_settlement s
        JOIN finance_entry e ON e.office_id = s.office_id AND e.id = s.entry_id
        LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
        WHERE s.office_id = ? AND v.settlement_id IS NULL AND e.reimbursable = TRUE
          AND s.settled_on BETWEEN ?::date AND ?::date) AS paid_in_period,
      (SELECT COALESCE(SUM(r.amount_cents), 0)::bigint
        FROM honorario_receipt r
        JOIN honorario_installment i ON i.office_id = r.office_id AND i.id = r.installment_id
        JOIN honorario_agreement a ON a.office_id = i.office_id AND a.id = i.agreement_id
        LEFT JOIN honorario_receipt_reversal v ON v.office_id = r.office_id AND v.receipt_id = r.id
        WHERE r.office_id = ? AND a.office_id = ? AND a.origin = 'reimbursement' AND v.receipt_id IS NULL
          AND r.received_on BETWEEN ?::date AND ?::date) AS reimbursed_in_period,
      (SELECT COALESCE(SUM(e.amount_cents), 0)::bigint
        FROM finance_entry e
        WHERE e.office_id = ? AND e.reimbursable = TRUE AND e.reimbursement_status = 'written_off' AND e.cancelled_at IS NULL
          AND (e.written_off_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN ?::date AND ?::date) AS written_off_in_period,
      (SELECT COALESCE(SUM(s.amount_cents), 0)::bigint
        FROM finance_settlement s
        JOIN finance_entry e ON e.office_id = s.office_id AND e.id = s.entry_id
        LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
        WHERE s.office_id = ? AND v.settlement_id IS NULL AND e.reimbursable = TRUE AND e.reimbursement_status <> 'written_off'
          AND s.settled_on <= ?::date) AS paid_open_to_date,
      (SELECT COALESCE(SUM(r.amount_cents), 0)::bigint
        FROM honorario_receipt r
        JOIN honorario_installment i ON i.office_id = r.office_id AND i.id = r.installment_id
        JOIN honorario_agreement a ON a.office_id = i.office_id AND a.id = i.agreement_id
        LEFT JOIN honorario_receipt_reversal v ON v.office_id = r.office_id AND v.receipt_id = r.id
        WHERE r.office_id = ? AND a.office_id = ? AND a.origin = 'reimbursement' AND v.receipt_id IS NULL
          AND r.received_on <= ?::date) AS reimbursed_to_date`)
    .get<{ paid_in_period: number; reimbursed_in_period: number; written_off_in_period: number; paid_open_to_date: number; reimbursed_to_date: number }>(
      officeId, from, to,
      officeId, officeId, from, to,
      officeId, from, to,
      officeId, to,
      officeId, officeId, to,
    );

  return contract.dreDto.parse({
    from, to, basis,
    grossRevenueCents, feeIncomeCents, otherIncomeCents, taxAndFeesCents, netRevenueCents,
    caseCostCents, partnerPayoutCents, contributionMarginCents, operatingExpenseCents, operatingResultCents,
    ownerDrawCents, netAfterDrawCents: operatingResultCents - ownerDrawCents,
    lines: sorted.map(line => ({ categoryId: line.categoryId, categoryName: line.categoryName, dreGroup: line.dreGroup, amountCents: line.amountCents })),
    reimbursableAdvances: {
      paidInPeriodCents: num(advances?.paid_in_period),
      reimbursedInPeriodCents: num(advances?.reimbursed_in_period),
      writtenOffInPeriodCents: num(advances?.written_off_in_period),
      // Paid (not absorbed) − reimbursed up to the end of the period; absorbed costs already left the balance.
      openBalanceCents: Math.max(0, num(advances?.paid_open_to_date) - num(advances?.reimbursed_to_date)),
    },
  });
}

export async function getDreReport(
  context: WorkspaceContext,
  raw: z.input<typeof contract.dreInput>,
): Promise<contract.DreReport> {
  context = await authorizeFinance(context);
  const input = contract.dreInput.parse(raw);
  return readOnly(tx => buildDre(tx, context.officeId, input));
}

// CSV export (UTF-8 with BOM, `;` separator, pt-BR amounts)

const exportInput = z.object({
  kind: z.enum(['entries', 'cashflow', 'dre']),
  from: contract.civilDate.optional(),
  to: contract.civilDate.optional(),
  basis: z.enum(['cash', 'competence']).default('cash'),
  granularity: z.enum(['day', 'month']).default('month'),
  accountId: z.string().min(1).max(64).optional(),
}).refine(v => !v.from || !v.to || v.from <= v.to, 'A data final deve ser igual ou posterior à inicial.');

/** Formats cents as `1234,56` (no thousands separator, comma decimal), safe for spreadsheets in pt-BR. */
export function formatCsvCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(cents));
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

const csvDate = (day: string | null) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : '');

function csvCell(value: string | number): string {
  let text = String(value);
  // Neutralizes spreadsheet formulas in free text (CSV injection).
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const csv = (rows: (string | number)[][]) => `﻿${rows.map(row => row.map(csvCell).join(';')).join('\r\n')}\r\n`;

const entryStatusLabel: Record<string, string> = { pending: 'Em aberto', partial: 'Parcial', settled: 'Quitado', cancelled: 'Cancelado' };
const reimbursementLabel: Record<string, string> = { none: '', pending: 'Pendente', billed: 'Cobrada', reimbursed: 'Reembolsada', written_off: 'Absorvida' };

async function entriesCsvRows(tx: Transaction, officeId: string, input: z.output<typeof exportInput>, today: string) {
  const filters = ['e.office_id = ?'];
  const params: unknown[] = [officeId, officeId];
  if (input.from) { filters.push('e.due_on >= ?::date'); params.push(input.from); }
  if (input.to) { filters.push('e.due_on <= ?::date'); params.push(input.to); }
  if (input.accountId) { filters.push('e.account_id = ?'); params.push(input.accountId); }
  const rows = await tx.prepare(`WITH settled AS (
      SELECT s.entry_id, SUM(s.amount_cents)::bigint AS cents
      FROM finance_settlement s
      LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
      WHERE s.office_id = ? AND v.settlement_id IS NULL
      GROUP BY s.entry_id
    )
    SELECT e.kind, e.description, e.counterparty, c.name AS category_name, a.name AS account_name,
      cl.name AS client_name, k.name AS case_name, e.due_on, e.competence_on, e.amount_cents,
      COALESCE(st.cents, 0)::bigint AS settled_cents, e.cancelled_at, e.reimbursable, e.reimbursement_status
    FROM finance_entry e
    JOIN finance_category c ON c.office_id = e.office_id AND c.id = e.category_id
    LEFT JOIN finance_account a ON a.office_id = e.office_id AND a.id = e.account_id
    LEFT JOIN crm_client cl ON cl.office_id = e.office_id AND cl.id = e.client_id
    LEFT JOIN vault_case k ON k.office_id = e.office_id AND k.id = e.case_id
    LEFT JOIN settled st ON st.entry_id = e.id
    WHERE e.office_id = ? AND ${filters.slice(1).length ? filters.slice(1).join(' AND ') : 'TRUE'}
    ORDER BY e.due_on, e.created_at, e.id
    LIMIT ${MAX_CSV_ROWS}`)
    .all<{
      kind: 'income' | 'expense'; description: string; counterparty: string; category_name: string; account_name: string | null;
      client_name: string | null; case_name: string | null; due_on: string; competence_on: string; amount_cents: number;
      settled_cents: number; cancelled_at: string | null; reimbursable: boolean; reimbursement_status: string;
    }>(...params);

  const out: (string | number)[][] = [[
    'Tipo', 'Descrição', 'Contraparte', 'Categoria', 'Conta', 'Cliente', 'Caso', 'Vencimento', 'Competência',
    'Valor', 'Pago', 'Em aberto', 'Situação', 'Vencido', 'Reembolsável', 'Reembolso',
  ]];
  for (const row of rows) {
    const amount = num(row.amount_cents);
    const settled = num(row.settled_cents);
    const pending = row.cancelled_at ? 0 : Math.max(0, amount - settled);
    const status = row.cancelled_at ? 'cancelled' : settled >= amount ? 'settled' : settled > 0 ? 'partial' : 'pending';
    out.push([
      row.kind === 'income' ? 'Receita' : 'Despesa',
      row.description, row.counterparty, row.category_name, row.account_name ?? '', row.client_name ?? '', row.case_name ?? '',
      csvDate(row.due_on), csvDate(row.competence_on),
      formatCsvCents(amount), formatCsvCents(settled), formatCsvCents(pending),
      entryStatusLabel[status], pending > 0 && row.due_on < today ? 'Sim' : 'Não',
      row.reimbursable ? 'Sim' : 'Não', reimbursementLabel[row.reimbursement_status] ?? '',
    ]);
  }
  return out;
}

function cashflowCsvRows(report: contract.CashflowReport) {
  const out: (string | number)[][] = [[
    'Período', 'Entradas realizadas', 'Saídas realizadas', 'Entradas previstas', 'Saídas previstas',
    'Resultado realizado', 'Resultado previsto', 'Saldo acumulado',
  ]];
  out.push(['Saldo inicial', '', '', '', '', '', '', formatCsvCents(report.openingBalanceCents)]);
  for (const b of [report.overdueBucket, ...report.buckets]) {
    out.push([
      b.label,
      formatCsvCents(b.inflowRealizedCents), formatCsvCents(b.outflowRealizedCents),
      formatCsvCents(b.inflowExpectedCents), formatCsvCents(b.outflowExpectedCents),
      formatCsvCents(b.netRealizedCents), formatCsvCents(b.netProjectedCents), formatCsvCents(b.runningBalanceCents),
    ]);
  }
  const t = report.totals;
  out.push([
    'Total',
    formatCsvCents(t.inflowRealizedCents), formatCsvCents(t.outflowRealizedCents),
    formatCsvCents(t.inflowExpectedCents), formatCsvCents(t.outflowExpectedCents),
    formatCsvCents(t.netRealizedCents), formatCsvCents(t.netProjectedCents), '',
  ]);
  if (report.unassignedHonorariosCents > 0) {
    out.push(['Recebimentos anteriores (sem conta vinculada)', '', '', '', '', '', '', formatCsvCents(report.unassignedHonorariosCents)]);
  }
  return out;
}

const dreGroupLabel: Record<DreGroup, string> = {
  fee_income: 'Receita de honorários', other_income: 'Outras receitas', tax_and_fees: 'Impostos e taxas',
  case_cost: 'Custas e despesas de casos', partner_payout: 'Repasses a parceiros', operating_expense: 'Despesas operacionais',
  owner_draw: 'Distribuição de lucros',
};

function dreCsvRows(report: contract.DreReport) {
  const money = formatCsvCents;
  const out: (string | number)[][] = [['Linha', 'Grupo', 'Valor']];
  out.push(['Regime', '', report.basis === 'cash' ? 'Caixa' : 'Competência']);
  out.push(['(+) Receita de honorários e serviços', '', money(report.grossRevenueCents)]);
  out.push(['(−) Impostos e taxas', '', money(report.taxAndFeesCents)]);
  out.push(['(=) Receita líquida', '', money(report.netRevenueCents)]);
  out.push(['(−) Custas absorvidas e despesas de casos', '', money(report.caseCostCents)]);
  out.push(['(−) Repasses a parceiros e associados', '', money(report.partnerPayoutCents)]);
  out.push(['(=) Margem de contribuição', '', money(report.contributionMarginCents)]);
  out.push(['(−) Despesas operacionais', '', money(report.operatingExpenseCents)]);
  out.push(['(=) Resultado operacional líquido', '', money(report.operatingResultCents)]);
  out.push(['(−) Distribuição de lucros', '', money(report.ownerDrawCents)]);
  out.push(['(=) Resultado após distribuição', '', money(report.netAfterDrawCents)]);
  out.push([]);
  out.push(['Categoria', 'Grupo', 'Valor']);
  for (const line of report.lines) out.push([line.categoryName, dreGroupLabel[line.dreGroup], money(line.amountCents)]);
  out.push([]);
  out.push(['Custas adiantadas a reembolsar (fora do resultado)', '', '']);
  out.push(['Pago em custas reembolsáveis no período', '', money(report.reimbursableAdvances.paidInPeriodCents)]);
  out.push(['Reembolsado no período', '', money(report.reimbursableAdvances.reimbursedInPeriodCents)]);
  out.push(['Absorvido no período', '', money(report.reimbursableAdvances.writtenOffInPeriodCents)]);
  out.push(['Saldo a reembolsar', '', money(report.reimbursableAdvances.openBalanceCents)]);
  return out;
}

export async function exportFinanceCsv(
  context: WorkspaceContext,
  raw: { kind: 'entries' | 'cashflow' | 'dre'; from?: string; to?: string; basis?: 'cash' | 'competence'; granularity?: 'day' | 'month'; accountId?: string },
): Promise<{ filename: string; content: string }> {
  context = await authorizeFinance(context);
  const input = exportInput.parse(raw);
  const today = todayInSaoPaulo();
  const officeId = context.officeId;
  const currentMonth = monthKey(today);
  const from = input.from ?? (input.kind === 'entries' ? undefined : monthStart(currentMonth));
  const to = input.to ?? (input.kind === 'entries' ? undefined : monthEnd(input.from ? monthKey(input.from) : currentMonth));
  const period = from && to ? `-${from}-a-${to}` : from ? `-desde-${from}` : to ? `-ate-${to}` : '';

  return readOnly(async tx => {
    if (input.accountId) await assertAccount(tx, officeId, input.accountId);
    if (input.kind === 'entries') {
      const rows = await entriesCsvRows(tx, officeId, { ...input, from, to }, today);
      return { filename: `financeiro-lancamentos${period}.csv`, content: csv(rows) };
    }
    if (!from || !to || from > to) throw financeInvalid('Informe um período válido para exportar.');
    if (input.kind === 'cashflow') {
      const report = await buildCashflow(tx, officeId, contract.cashflowInput.parse({
        from, to, granularity: input.granularity, accountId: input.accountId,
      }), today);
      return { filename: `financeiro-fluxo-de-caixa${period}.csv`, content: csv(cashflowCsvRows(report)) };
    }
    const report = await buildDre(tx, officeId, contract.dreInput.parse({ from, to, basis: input.basis }));
    return { filename: `financeiro-dre-${input.basis === 'cash' ? 'caixa' : 'competencia'}${period}.csv`, content: csv(dreCsvRows(report)) };
  });
}
