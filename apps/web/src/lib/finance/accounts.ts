import 'server-only';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { withTransaction, type Transaction } from '@/lib/database';
import type { WorkspaceContext } from '@/lib/application/context';
import * as contract from './contracts';
import { todayInSaoPaulo } from './defaults';
import {
  accountBalancesCte, accountBalancesParams, authorizeFinance,
  financeConflict, financeInvalid, financeMissing, financeMutate, unassignedHonorariosBalance,
} from './shared';

async function loadAccount(tx: Transaction, officeId: string, accountId: string) {
  const row = await tx.prepare(`${accountBalancesCte} SELECT * FROM account_balances WHERE id = ?`)
    .get(...accountBalancesParams(officeId), accountId);
  if (!row) throw financeMissing('Conta financeira não encontrada neste escritório.');
  return contract.financeAccountDto.parse(row);
}

export async function listAccounts(context: WorkspaceContext, raw: z.input<typeof contract.listAccountsInput> = {}) {
  context = await authorizeFinance(context);
  const input = contract.listAccountsInput.parse(raw);
  return withTransaction(async tx => {
    await tx.prepare('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY').run();
    const where = input.includeArchived ? '' : 'WHERE archivedAt IS NULL';
    const rows = await tx.prepare(`${accountBalancesCte} SELECT * FROM account_balances ${where} ORDER BY isDefault DESC, archivedAt IS NOT NULL, name, id`)
      .all(...accountBalancesParams(context.officeId));
    const accounts = contract.financeAccountDto.array().parse(rows);
    const totalBalanceCents = accounts.filter(a => a.archivedAt === null).reduce((sum, a) => sum + a.balanceCents, 0);
    const unassignedHonorariosCents = await unassignedHonorariosBalance(tx, context.officeId);
    return contract.financeAccountsListDto.parse({ accounts, totalBalanceCents, unassignedHonorariosCents });
  });
}

export async function createAccount(context: WorkspaceContext, raw: z.input<typeof contract.createAccountInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.createAccountInput.parse(raw);
  return financeMutate(context, 'create_account', input, contract.financeAccountDto, async tx => {
    if (input.kind === 'asaas') {
      const existingAsaas = await tx.prepare(`SELECT id FROM finance_account WHERE office_id = ? AND system_code = 'asaas' AND archived_at IS NULL`).get(context.officeId);
      if (existingAsaas) throw financeConflict('Já existe uma conta Asaas ativa neste escritório.');
    }
    const hasDefault = await tx.prepare(`SELECT id FROM finance_account WHERE office_id = ? AND is_default = TRUE AND archived_at IS NULL`).get(context.officeId);
    const makeDefault = input.isDefault || !hasDefault;
    if (makeDefault) {
      await tx.prepare(`UPDATE finance_account SET is_default = FALSE, updated_at = CURRENT_TIMESTAMP WHERE office_id = ? AND is_default = TRUE`).run(context.officeId);
    }
    const id = randomUUID();
    const openedOn = input.initialBalanceOn ?? todayInSaoPaulo();
    await tx.prepare(`INSERT INTO finance_account (id, office_id, name, kind, institution, initial_balance_cents, initial_balance_on, is_default, system_code, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?::date, ?, ?, ?)`)
      .run(id, context.officeId, input.name, input.kind, input.institution, input.initialBalanceCents, openedOn, makeDefault, input.kind === 'asaas' ? 'asaas' : null, context.userId);
    return loadAccount(tx, context.officeId, id);
  });
}

export async function updateAccount(context: WorkspaceContext, raw: z.input<typeof contract.updateAccountInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.updateAccountInput.parse(raw);
  return financeMutate(context, 'update_account', input, contract.financeAccountDto, async tx => {
    const current = await tx.prepare(`SELECT id, name, institution, initial_balance_cents, initial_balance_on, is_default, version, archived_at
      FROM finance_account WHERE office_id = ? AND id = ? FOR UPDATE`)
      .get<{ id: string; name: string; institution: string; initial_balance_cents: number; initial_balance_on: string; is_default: boolean; version: number; archived_at: string | null }>(context.officeId, input.accountId);
    if (!current) throw financeMissing('Conta financeira não encontrada neste escritório.');
    if (current.archived_at) throw financeConflict('Contas arquivadas não podem ser editadas.');
    if (Number(current.version) !== input.version) throw financeConflict('Esta conta foi alterada em outra aba. Recarregue e tente novamente.');

    const nextOpenedOn = input.initialBalanceOn ?? current.initial_balance_on;
    if (nextOpenedOn !== current.initial_balance_on) {
      // Never allow moving the opening date past existing non-reversed movements on this account.
      const earlier = await tx.prepare(`SELECT 1 FROM (
        SELECT s.settled_on AS d FROM finance_settlement s LEFT JOIN finance_settlement_reversal v ON v.office_id=s.office_id AND v.settlement_id=s.id
          WHERE s.office_id=? AND s.account_id=? AND v.settlement_id IS NULL
        UNION ALL
        SELECT r.received_on AS d FROM honorario_receipt r LEFT JOIN honorario_receipt_reversal v ON v.office_id=r.office_id AND v.receipt_id=r.id
          WHERE r.office_id=? AND r.account_id=? AND v.receipt_id IS NULL
        UNION ALL
        SELECT t.transferred_on AS d FROM finance_transfer t
          WHERE t.office_id=? AND t.cancelled_at IS NULL AND (t.from_account_id=? OR t.to_account_id=?)
      ) m WHERE m.d < ?::date LIMIT 1`).get(
        context.officeId, input.accountId,
        context.officeId, input.accountId,
        context.officeId, input.accountId, input.accountId,
        nextOpenedOn,
      );
      if (earlier) throw financeConflict('Existem movimentações anteriores à nova data de abertura desta conta.');
    }

    if (input.isDefault === true && !current.is_default) {
      await tx.prepare(`UPDATE finance_account SET is_default = FALSE, updated_at = CURRENT_TIMESTAMP WHERE office_id = ? AND is_default = TRUE`).run(context.officeId);
    } else if (input.isDefault === false && current.is_default) {
      throw financeConflict('Escolha outra conta como padrão antes de desmarcar esta.');
    }

    await tx.prepare(`UPDATE finance_account
      SET name = ?, institution = ?, initial_balance_cents = ?, initial_balance_on = ?::date,
          is_default = ?, version = version + 1, updated_at = CURRENT_TIMESTAMP
      WHERE office_id = ? AND id = ?`)
      .run(
        input.name ?? current.name,
        input.institution ?? current.institution,
        input.initialBalanceCents ?? current.initial_balance_cents,
        nextOpenedOn,
        input.isDefault ?? current.is_default,
        context.officeId,
        input.accountId,
      );
    return loadAccount(tx, context.officeId, input.accountId);
  });
}

export async function archiveAccount(context: WorkspaceContext, raw: z.input<typeof contract.archiveAccountInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.archiveAccountInput.parse(raw);
  return financeMutate(context, 'archive_account', input, contract.financeAccountDto, async tx => {
    const current = await tx.prepare(`SELECT id, is_default, system_code, version, archived_at
      FROM finance_account WHERE office_id = ? AND id = ? FOR UPDATE`)
      .get<{ id: string; is_default: boolean; system_code: string | null; version: number; archived_at: string | null }>(context.officeId, input.accountId);
    if (!current) throw financeMissing('Conta financeira não encontrada neste escritório.');
    if (current.archived_at) return loadAccount(tx, context.officeId, input.accountId);
    if (Number(current.version) !== input.version) throw financeConflict('Esta conta foi alterada em outra aba. Recarregue e tente novamente.');
    if (current.is_default) throw financeConflict('Defina outra conta como padrão antes de arquivar esta.');
    if (current.system_code === 'asaas') {
      const activeAsaas = await tx.prepare('SELECT 1 FROM asaas_connection WHERE office_id = ?').get(context.officeId);
      if (activeAsaas) throw financeConflict('Desconecte o Asaas em Integrações antes de arquivar a Conta Asaas.');
    }

    const withBalance = await loadAccount(tx, context.officeId, input.accountId);
    if (withBalance.balanceCents !== 0) {
      throw financeConflict('Transfira o saldo restante para outra conta antes de arquivar esta conta.');
    }

    const openForecast = await tx.prepare(`SELECT 1 FROM finance_entry e
      WHERE e.office_id = ? AND e.account_id = ? AND e.cancelled_at IS NULL
        AND COALESCE((SELECT SUM(s.amount_cents) FROM finance_settlement s LEFT JOIN finance_settlement_reversal v ON v.office_id=s.office_id AND v.settlement_id=s.id
          WHERE s.office_id=e.office_id AND s.entry_id=e.id AND v.settlement_id IS NULL), 0) < e.amount_cents
      LIMIT 1`).get(context.officeId, input.accountId);
    if (openForecast) throw financeConflict('Existem lançamentos em aberto previstos para esta conta. Altere a conta prevista antes de arquivar.');

    const activeRecurrence = await tx.prepare(`SELECT 1 FROM finance_recurrence WHERE office_id = ? AND account_id = ? AND active = TRUE LIMIT 1`)
      .get(context.officeId, input.accountId);
    if (activeRecurrence) throw financeConflict('Existem recorrências ativas vinculadas a esta conta. Atualize-as antes de arquivar.');

    await tx.prepare(`UPDATE finance_account SET archived_at = CURRENT_TIMESTAMP, version = version + 1, updated_at = CURRENT_TIMESTAMP WHERE office_id = ? AND id = ?`)
      .run(context.officeId, input.accountId);
    return loadAccount(tx, context.officeId, input.accountId);
  });
}

async function loadTransfer(tx: Transaction, officeId: string, transferId: string) {
  const row = await tx.prepare(`SELECT t.id, t.from_account_id AS fromAccountId, fa.name AS fromAccountName,
      t.to_account_id AS toAccountId, ta.name AS toAccountName, t.amount_cents AS amountCents,
      t.transferred_on AS transferredOn, t.notes, t.created_at AS createdAt,
      t.cancelled_at AS cancelledAt, t.cancel_reason AS cancelReason
    FROM finance_transfer t
    JOIN finance_account fa ON fa.office_id = t.office_id AND fa.id = t.from_account_id
    JOIN finance_account ta ON ta.office_id = t.office_id AND ta.id = t.to_account_id
    WHERE t.office_id = ? AND t.id = ?`).get(officeId, transferId);
  if (!row) throw financeMissing('Transferência não encontrada neste escritório.');
  return contract.financeTransferDto.parse(row);
}

export async function listTransfers(context: WorkspaceContext, raw: z.input<typeof contract.listTransfersInput> = {}) {
  context = await authorizeFinance(context);
  const input = contract.listTransfersInput.parse(raw);
  return withTransaction(async tx => {
    await tx.prepare('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY').run();
    const filters = ['t.office_id = ?'];
    const params: unknown[] = [context.officeId];
    if (!input.includeCancelled) filters.push('t.cancelled_at IS NULL');
    if (input.accountId) {
      filters.push('(t.from_account_id = ? OR t.to_account_id = ?)');
      params.push(input.accountId, input.accountId);
    }
    const rows = await tx.prepare(`SELECT t.id, t.from_account_id AS fromAccountId, fa.name AS fromAccountName,
        t.to_account_id AS toAccountId, ta.name AS toAccountName, t.amount_cents AS amountCents,
        t.transferred_on AS transferredOn, t.notes, t.created_at AS createdAt,
        t.cancelled_at AS cancelledAt, t.cancel_reason AS cancelReason
      FROM finance_transfer t
      JOIN finance_account fa ON fa.office_id = t.office_id AND fa.id = t.from_account_id
      JOIN finance_account ta ON ta.office_id = t.office_id AND ta.id = t.to_account_id
      WHERE ${filters.join(' AND ')}
      ORDER BY t.transferred_on DESC, t.created_at DESC, t.id DESC LIMIT ?`).all(...params, input.limit);
    return contract.financeTransfersListDto.parse({ transfers: rows });
  });
}

export async function createTransfer(context: WorkspaceContext, raw: z.input<typeof contract.createTransferInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.createTransferInput.parse(raw);
  if (input.transferredOn > todayInSaoPaulo()) {
    throw financeInvalid('A transferência não pode ter uma data futura.');
  }
  return financeMutate(context, 'create_transfer', input, contract.financeTransferDto, async tx => {
    const accounts = await tx.prepare(`SELECT id, initial_balance_on, archived_at FROM finance_account
      WHERE office_id = ? AND id IN (?, ?) ORDER BY id FOR SHARE`)
      .all<{ id: string; initial_balance_on: string; archived_at: string | null }>(context.officeId, input.fromAccountId, input.toAccountId);
    const fromAcc = accounts.find(a => a.id === input.fromAccountId);
    const toAcc = accounts.find(a => a.id === input.toAccountId);
    if (!fromAcc || !toAcc) throw financeMissing('Conta de origem ou destino não encontrada neste escritório.');
    if (fromAcc.archived_at || toAcc.archived_at) throw financeConflict('Não é possível transferir usando uma conta arquivada.');
    if (input.transferredOn < fromAcc.initial_balance_on || input.transferredOn < toAcc.initial_balance_on) {
      throw financeInvalid('A data da transferência não pode ser anterior à data de abertura das contas envolvidas.');
    }
    const id = randomUUID();
    await tx.prepare(`INSERT INTO finance_transfer (id, office_id, from_account_id, to_account_id, amount_cents, transferred_on, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?::date, ?, ?)`)
      .run(id, context.officeId, input.fromAccountId, input.toAccountId, input.amountCents, input.transferredOn, input.notes, context.userId);
    return loadTransfer(tx, context.officeId, id);
  });
}

export async function cancelTransfer(context: WorkspaceContext, raw: z.input<typeof contract.cancelTransferInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.cancelTransferInput.parse(raw);
  return financeMutate(context, 'cancel_transfer', input, contract.financeTransferDto, async tx => {
    const row = await tx.prepare(`SELECT cancelled_at FROM finance_transfer WHERE office_id = ? AND id = ? FOR UPDATE`)
      .get<{ cancelled_at: string | null }>(context.officeId, input.transferId);
    if (!row) throw financeMissing('Transferência não encontrada neste escritório.');
    if (row.cancelled_at) throw financeConflict('Esta transferência já foi cancelada.');
    await tx.prepare(`UPDATE finance_transfer SET cancelled_at = CURRENT_TIMESTAMP, cancelled_by = ?, cancel_reason = ? WHERE office_id = ? AND id = ?`)
      .run(context.userId, input.reason, context.officeId, input.transferId);
    return loadTransfer(tx, context.officeId, input.transferId);
  });
}
