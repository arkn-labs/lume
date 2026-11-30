import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { withTransaction, type Transaction } from '@/lib/database';
import { assertCapabilityAllowed, type WorkspaceContext } from '@/lib/application/context';
import { CapabilityError } from '@/lib/capabilities/errors';

export const financeMissing = (message = 'Registro financeiro não encontrado neste escritório.') => new CapabilityError('NOT_FOUND', message);
export const financeConflict = (message: string) => new CapabilityError('CONFLICT', message);
export const financeInvalid = (message: string) => new CapabilityError('INVALID', message);

export type FinanceOperation =
  | 'create_account' | 'update_account' | 'archive_account'
  | 'create_category' | 'update_category' | 'archive_category'
  | 'create_entry' | 'update_entry' | 'settle_entry' | 'reverse_settlement' | 'cancel_entry'
  | 'create_recurrence' | 'update_recurrence' | 'cancel_recurrence' | 'extend_recurrence'
  | 'bill_reimbursement' | 'write_off_reimbursement'
  | 'create_transfer' | 'cancel_transfer';

export async function authorizeFinance(context: WorkspaceContext, write = false): Promise<WorkspaceContext> {
  if (context.caseScope) throw new CapabilityError('FORBIDDEN', 'O Financeiro exige o contexto do escritório ativo.');
  return assertCapabilityAllowed(context, write ? 'k5_finance_create_entry' : 'k5_finance_overview');
}

/**
 * Runs a financial write inside one transaction with strict `(office_id, user_id, idempotency_key)` deduplication.
 * Identical replays return the cached response; mismatched payloads for the same key fail with CONFLICT.
 */
export async function financeMutate<T>(
  context: WorkspaceContext,
  operation: FinanceOperation,
  input: { idempotencyKey: string },
  schema: z.ZodType<T>,
  action: (tx: Transaction) => Promise<T>,
): Promise<T> {
  const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  return withTransaction(async tx => {
    await tx.prepare(`INSERT INTO finance_mutation(office_id, user_id, idempotency_key, operation, input_hash)
      VALUES(?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
      .run(context.officeId, context.userId, input.idempotencyKey, operation, hash);
    const claim = z.object({ operation: z.string(), input_hash: z.string(), response: z.unknown() }).parse(
      await tx.prepare(`SELECT operation, input_hash, response FROM finance_mutation
        WHERE office_id = ? AND user_id = ? AND idempotency_key = ? FOR UPDATE`)
        .get(context.officeId, context.userId, input.idempotencyKey),
    );
    if (claim.operation !== operation || claim.input_hash !== hash) {
      throw financeConflict('Esta chave de idempotência já foi usada com outros dados.');
    }
    if (claim.response !== null) return schema.parse(claim.response);
    const response = schema.parse(await action(tx));
    await tx.prepare(`UPDATE finance_mutation SET response = ?::jsonb WHERE office_id = ? AND user_id = ? AND idempotency_key = ?`)
      .run(JSON.stringify(response), context.officeId, context.userId, input.idempotencyKey);
    return response;
  });
}

/** Deterministic balance SQL for one or all accounts of an office, always scoped by `initial_balance_on`. */
export const accountBalancesCte = `
  WITH account_settlements AS (
    SELECT s.office_id, s.account_id,
      COALESCE(SUM(CASE WHEN e.kind = 'income' THEN s.amount_cents ELSE -s.amount_cents END), 0)::bigint AS delta
    FROM finance_settlement s
    JOIN finance_entry e ON e.office_id = s.office_id AND e.id = s.entry_id
    JOIN finance_account a ON a.office_id = s.office_id AND a.id = s.account_id
    LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
    WHERE s.office_id = ? AND v.settlement_id IS NULL AND s.settled_on >= a.initial_balance_on
    GROUP BY s.office_id, s.account_id
  ),
  account_honorarios AS (
    SELECT r.office_id, r.account_id, COALESCE(SUM(r.amount_cents), 0)::bigint AS delta
    FROM honorario_receipt r
    JOIN finance_account a ON a.office_id = r.office_id AND a.id = r.account_id
    LEFT JOIN honorario_receipt_reversal v ON v.office_id = r.office_id AND v.receipt_id = r.id
    WHERE r.office_id = ? AND r.account_id IS NOT NULL AND v.receipt_id IS NULL AND r.received_on >= a.initial_balance_on
    GROUP BY r.office_id, r.account_id
  ),
  account_transfers AS (
    SELECT t.office_id, x.account_id, COALESCE(SUM(x.delta), 0)::bigint AS delta
    FROM finance_transfer t
    CROSS JOIN LATERAL (
      VALUES (t.to_account_id, t.amount_cents), (t.from_account_id, -t.amount_cents)
    ) AS x(account_id, delta)
    JOIN finance_account a ON a.office_id = t.office_id AND a.id = x.account_id
    WHERE t.office_id = ? AND t.cancelled_at IS NULL AND t.transferred_on >= a.initial_balance_on
    GROUP BY t.office_id, x.account_id
  ),
  account_balances AS (
    SELECT a.id, a.name, a.kind, a.institution,
      a.initial_balance_cents AS initialBalanceCents,
      a.initial_balance_on AS initialBalanceOn,
      (a.initial_balance_cents + COALESCE(s.delta, 0) + COALESCE(h.delta, 0) + COALESCE(tr.delta, 0))::bigint AS balanceCents,
      a.is_default AS isDefault,
      a.system_code AS systemCode,
      a.version,
      a.archived_at AS archivedAt,
      a.created_at AS createdAt
    FROM finance_account a
    LEFT JOIN account_settlements s ON s.office_id = a.office_id AND s.account_id = a.id
    LEFT JOIN account_honorarios h ON h.office_id = a.office_id AND h.account_id = a.id
    LEFT JOIN account_transfers tr ON tr.office_id = a.office_id AND tr.account_id = a.id
    WHERE a.office_id = ?
  )
`;

export const accountBalancesParams = (officeId: string) => [officeId, officeId, officeId, officeId];

export async function unassignedHonorariosBalance(tx: Transaction, officeId: string): Promise<number> {
  const row = await tx.prepare(`SELECT COALESCE(SUM(r.amount_cents), 0)::bigint AS cents
    FROM honorario_receipt r
    LEFT JOIN honorario_receipt_reversal v ON v.office_id = r.office_id AND v.receipt_id = r.id
    WHERE r.office_id = ? AND r.account_id IS NULL AND v.receipt_id IS NULL`).get<{ cents: number }>(officeId);
  return Number(row?.cents ?? 0);
}
