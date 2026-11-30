import 'server-only';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { withTransaction, type Transaction } from '@/lib/database';
import type { WorkspaceContext } from '@/lib/application/context';
import { requireAgentApproval } from '@/lib/application/approvals-service';
import * as contract from './contracts';
import { nextOccurrenceDate, parseCivilDate, todayInSaoPaulo } from './defaults';
import { authorizeFinance, financeConflict, financeInvalid, financeMissing, financeMutate } from './shared';

const INITIAL_RECURRENCE_HORIZON = 12;

const entryCte = `
  WITH settled AS (
    SELECT s.office_id, s.entry_id, COALESCE(SUM(s.amount_cents), 0)::bigint AS cents
    FROM finance_settlement s
    LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
    WHERE s.office_id = ? AND v.settlement_id IS NULL
    GROUP BY s.office_id, s.entry_id
  ),
  reimb_progress AS (
    SELECT i.office_id, i.agreement_id,
      COALESCE(SUM(i.amount_cents), 0)::bigint AS total_cents,
      COALESCE(SUM(COALESCE(r.cents, 0)), 0)::bigint AS received_cents
    FROM honorario_installment i
    LEFT JOIN (
      SELECT hr.office_id, hr.installment_id, SUM(hr.amount_cents)::bigint AS cents
      FROM honorario_receipt hr
      LEFT JOIN honorario_receipt_reversal rv ON rv.office_id = hr.office_id AND rv.receipt_id = hr.id
      WHERE hr.office_id = ? AND rv.receipt_id IS NULL
      GROUP BY hr.office_id, hr.installment_id
    ) r ON r.office_id = i.office_id AND r.installment_id = i.id
    WHERE i.office_id = ?
    GROUP BY i.office_id, i.agreement_id
  ),
  entries AS (
    SELECT e.id, e.kind, e.description, e.counterparty,
      e.category_id AS categoryId, cat.name AS categoryName, cat.dre_group AS dreGroup,
      e.account_id AS accountId, acc.name AS accountName,
      e.client_id AS clientId, cl.name AS clientName,
      e.case_id AS caseId, vc.name AS caseName,
      e.recurrence_id AS recurrenceId, e.occurrence_number AS occurrenceNumber,
      e.due_on AS dueOn, e.competence_on AS competenceOn,
      e.amount_cents AS amountCents,
      COALESCE(st.cents, 0)::bigint AS settledCents,
      (e.amount_cents - COALESCE(st.cents, 0))::bigint AS pendingCents,
      CASE
        WHEN e.cancelled_at IS NOT NULL THEN 'cancelled'
        WHEN COALESCE(st.cents, 0) = e.amount_cents THEN 'settled'
        WHEN COALESCE(st.cents, 0) > 0 THEN 'partial'
        ELSE 'pending'
      END AS status,
      (e.cancelled_at IS NULL AND e.due_on < ?::date AND COALESCE(st.cents, 0) < e.amount_cents) AS overdue,
      e.reimbursable,
      e.reimbursement_status AS reimbursementStatus,
      e.reimbursement_agreement_id AS reimbursementAgreementId,
      rp.received_cents AS reimbursementReceivedCents,
      rp.total_cents AS reimbursementTotalCents,
      e.write_off_reason AS writeOffReason,
      e.written_off_at AS writtenOffAt,
      e.receipt_document_id AS receiptDocumentId,
      doc.original_name AS receiptDocumentName,
      e.asaas_payment_id AS asaasPaymentId,
      e.notes, e.created_at AS createdAt, e.cancelled_at AS cancelledAt, e.cancel_reason AS cancelReason
    FROM finance_entry e
    JOIN finance_category cat ON cat.office_id = e.office_id AND cat.id = e.category_id
    LEFT JOIN finance_account acc ON acc.office_id = e.office_id AND acc.id = e.account_id
    LEFT JOIN crm_client cl ON cl.office_id = e.office_id AND cl.id = e.client_id
    LEFT JOIN vault_case vc ON vc.office_id = e.office_id AND vc.id = e.case_id
    LEFT JOIN vault_document doc ON doc.office_id = e.office_id AND doc.id = e.receipt_document_id AND doc.deleted_at IS NULL
    LEFT JOIN settled st ON st.office_id = e.office_id AND st.entry_id = e.id
    LEFT JOIN reimb_progress rp ON rp.office_id = e.office_id AND rp.agreement_id = e.reimbursement_agreement_id
    WHERE e.office_id = ?
  )
`;

const entryCteParams = (officeId: string, today: string) => [officeId, officeId, officeId, today, officeId];

function normalizeEntryRow(row: Record<string, unknown>) {
  return {
    ...row,
    reimbursementReceivedCents: row.reimbursementReceivedCents == null ? undefined : Number(row.reimbursementReceivedCents),
    reimbursementTotalCents: row.reimbursementTotalCents == null ? undefined : Number(row.reimbursementTotalCents),
  };
}

export async function loadEntryDetail(tx: Transaction, officeId: string, entryId: string): Promise<contract.FinanceEntryDetail> {
  const today = todayInSaoPaulo();
  const row = await tx.prepare(`${entryCte} SELECT * FROM entries WHERE id = ?`)
    .get<Record<string, unknown>>(...entryCteParams(officeId, today), entryId);
  if (!row) throw financeMissing('Lançamento não encontrado neste escritório.');
  const settlements = await tx.prepare(`SELECT s.id, s.entry_id AS entryId, s.account_id AS accountId, a.name AS accountName,
      s.amount_cents AS amountCents, s.settled_on AS settledOn, s.method, s.notes, s.created_at AS createdAt,
      COALESCE(u.name, 'Sistema') AS createdByName,
      CASE WHEN v.settlement_id IS NULL THEN NULL ELSE json_build_object(
        'reason', v.reason,
        'createdAt', to_char(v.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'createdByName', vu.name
      ) END AS reversal
    FROM finance_settlement s
    JOIN finance_account a ON a.office_id = s.office_id AND a.id = s.account_id
    LEFT JOIN user u ON u.id = s.created_by
    LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
    LEFT JOIN user vu ON vu.id = v.created_by
    WHERE s.office_id = ? AND s.entry_id = ?
    ORDER BY s.settled_on, s.created_at, s.id`).all(officeId, entryId);
  return contract.financeEntryDetailDto.parse({ entry: normalizeEntryRow(row), settlements });
}

async function validateEntryReferences(
  tx: Transaction,
  context: WorkspaceContext,
  ref: {
    kind: 'expense' | 'income';
    categoryId: string;
    accountId: string | null;
    clientId: string | null;
    caseId: string | null;
    receiptDocumentId: string | null;
  },
) {
  const cat = await tx.prepare(`SELECT kind, archived_at FROM finance_category WHERE office_id = ? AND id = ? FOR KEY SHARE`)
    .get<{ kind: 'income' | 'expense'; archived_at: string | null }>(context.officeId, ref.categoryId);
  if (!cat) throw financeMissing('Categoria não encontrada neste escritório.');
  if (cat.archived_at) throw financeConflict('Esta categoria está arquivada.');
  if (cat.kind !== ref.kind) throw financeInvalid('A categoria selecionada não corresponde ao tipo do lançamento.');

  if (ref.accountId) {
    const acc = await tx.prepare(`SELECT archived_at FROM finance_account WHERE office_id = ? AND id = ? FOR KEY SHARE`)
      .get<{ archived_at: string | null }>(context.officeId, ref.accountId);
    if (!acc) throw financeMissing('Conta financeira não encontrada neste escritório.');
    if (acc.archived_at) throw financeConflict('Não é possível usar uma conta arquivada.');
  }
  if (ref.clientId) {
    const cl = await tx.prepare(`SELECT id FROM crm_client WHERE office_id = ? AND id = ? FOR KEY SHARE`).get(context.officeId, ref.clientId);
    if (!cl) throw financeMissing('Cliente não encontrado neste escritório.');
  }
  if (ref.caseId) {
    const vc = await tx.prepare(`SELECT id FROM vault_case WHERE office_id = ? AND id = ? AND deleted_at IS NULL FOR SHARE`).get(context.officeId, ref.caseId);
    if (!vc) throw financeMissing('Caso não encontrado neste escritório.');
  }
  if (ref.receiptDocumentId) {
    const doc = await tx.prepare(`SELECT id FROM vault_document WHERE office_id = ? AND id = ? AND deleted_at IS NULL AND lume_vault_visible(id, ?) FOR SHARE`)
      .get(context.officeId, ref.receiptDocumentId, context.userId);
    if (!doc) throw financeMissing('Comprovante não encontrado ou inacessível no Cofre.');
  }
}

export async function listEntries(context: WorkspaceContext, raw: z.input<typeof contract.listEntriesInput> = {}) {
  context = await authorizeFinance(context);
  const input = contract.listEntriesInput.parse(raw);
  const today = todayInSaoPaulo();
  return withTransaction(async tx => {
    await tx.prepare('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY').run();
    const filters = ['TRUE'];
    const params: unknown[] = [...entryCteParams(context.officeId, today)];
    if (input.kind) { filters.push('kind = ?'); params.push(input.kind); }
    if (input.query) {
      filters.push("strpos(lower(description || ' ' || counterparty || ' ' || categoryName || ' ' || COALESCE(clientName,'') || ' ' || COALESCE(caseName,'')), lower(?)) > 0");
      params.push(input.query);
    }
    if (input.categoryId) { filters.push('categoryId = ?'); params.push(input.categoryId); }
    if (input.accountId) { filters.push('accountId = ?'); params.push(input.accountId); }
    if (input.clientId) { filters.push('clientId = ?'); params.push(input.clientId); }
    if (input.caseId) { filters.push('caseId = ?'); params.push(input.caseId); }
    if (input.reimbursableOnly) filters.push('reimbursable = TRUE');
    if (input.reimbursementStatus) { filters.push('reimbursementStatus = ?'); params.push(input.reimbursementStatus); }
    if (input.dueFrom) { filters.push('dueOn >= ?::date'); params.push(input.dueFrom); }
    if (input.dueTo) { filters.push('dueOn <= ?::date'); params.push(input.dueTo); }

    const base = `${entryCte}, filtered AS (SELECT * FROM entries WHERE ${filters.join(' AND ')})`;
    const viewClause = input.view === 'open' ? "status IN ('pending', 'partial')"
      : input.view === 'overdue' ? "overdue = TRUE"
      : input.view === 'settled' ? "status = 'settled'"
      : input.view === 'cancelled' ? "status = 'cancelled'"
      : 'TRUE';

    const order = input.view === 'settled' || input.view === 'cancelled' ? 'dueOn DESC, id DESC' : 'dueOn ASC, id ASC';
    const rows = await tx.prepare(`${base} SELECT * FROM filtered WHERE ${viewClause} ORDER BY ${order} LIMIT ? OFFSET ?`)
      .all<Record<string, unknown>>(...params, input.limit, input.offset);
    const count = await tx.prepare(`${base} SELECT COUNT(*)::bigint AS total FROM filtered WHERE ${viewClause}`).get<{ total: number }>(...params);
    const summary = await tx.prepare(`${base} SELECT
        COALESCE(SUM(amountCents), 0)::bigint AS totalCents,
        COALESCE(SUM(settledCents), 0)::bigint AS settledCents,
        COALESCE(SUM(pendingCents), 0)::bigint AS pendingCents,
        COALESCE(SUM(CASE WHEN overdue THEN pendingCents ELSE 0 END), 0)::bigint AS overdueCents
      FROM filtered WHERE status <> 'cancelled'`).get(...params);
    return contract.financeEntriesListDto.parse({
      entries: rows.map(normalizeEntryRow),
      total: Number(count?.total ?? 0),
      summary,
      today,
    });
  });
}

export async function getEntry(context: WorkspaceContext, raw: z.input<typeof contract.getEntryInput>) {
  context = await authorizeFinance(context);
  const input = contract.getEntryInput.parse(raw);
  return withTransaction(async tx => {
    await tx.prepare('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY').run();
    return loadEntryDetail(tx, context.officeId, input.entryId);
  });
}

export async function financeOptions(context: WorkspaceContext, raw: z.input<typeof contract.financeOptionsInput> = {}) {
  context = await authorizeFinance(context);
  const input = contract.financeOptionsInput.parse(raw);
  return withTransaction(async tx => {
    await tx.prepare('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY').run();
    const clients = await tx.prepare(`SELECT id, name FROM crm_client
      WHERE office_id = ? AND (id = ? OR strpos(lower(name), lower(?)) > 0)
      ORDER BY (id = ?) DESC NULLS LAST, name, id LIMIT ?`)
      .all(context.officeId, input.clientId ?? null, input.query ?? '', input.clientId ?? null, input.limit);
    const rawCases = await tx.prepare(`SELECT c.id, c.name,
        COALESCE((SELECT json_agg(cc.client_id ORDER BY cc.client_id) FROM crm_client_case cc WHERE cc.office_id = c.office_id AND cc.case_id = c.id), '[]'::json) AS clientIds
      FROM vault_case c
      WHERE c.office_id = ? AND c.deleted_at IS NULL AND (c.id = ? OR strpos(lower(c.name), lower(?)) > 0)
      ORDER BY (c.id = ?) DESC NULLS LAST, c.name, c.id LIMIT ?`)
      .all<{ id: string; name: string; clientIds: string[] }>(context.officeId, input.caseId ?? null, input.query ?? '', input.caseId ?? null, input.limit);
    const documents = await tx.prepare(`SELECT id, original_name AS name, case_id AS caseId
      FROM vault_document
      WHERE office_id = ? AND deleted_at IS NULL AND lume_vault_visible(id, ?)
        AND (?::text IS NULL OR case_id = ? OR scope = 'library')
        AND strpos(lower(original_name), lower(?)) > 0
      ORDER BY (case_id = ?) DESC NULLS LAST, updated_at DESC, id LIMIT ?`)
      .all(context.officeId, context.userId, input.caseId ?? null, input.caseId ?? null, input.query ?? '', input.caseId ?? null, input.limit);
    const accounts = await tx.prepare(`SELECT id, name, kind, is_default AS isDefault, initial_balance_on AS initialBalanceOn
      FROM finance_account WHERE office_id = ? AND archived_at IS NULL ORDER BY is_default DESC, name, id`).all(context.officeId);
    const categories = await tx.prepare(`SELECT id, name, kind, dre_group AS dreGroup, system_code AS systemCode, sort_order AS sortOrder, archived_at AS archivedAt
      FROM finance_category WHERE office_id = ? AND archived_at IS NULL ORDER BY kind DESC, sort_order, name, id`).all(context.officeId);
    return contract.financeOptionsDto.parse({ clients, cases: rawCases, documents, accounts, categories });
  });
}

async function generateRecurrenceOccurrences(
  tx: Transaction,
  officeId: string,
  userId: string,
  rec: {
    id: string;
    kind: 'expense' | 'income';
    description: string;
    counterparty: string;
    categoryId: string;
    accountId: string | null;
    clientId: string | null;
    caseId: string | null;
    amountCents: number;
    frequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';
    anchorDay: number;
    endsOn: string | null;
    totalOccurrences: number | null;
    generatedCount: number;
    nextDueOn: string | null;
    reimbursable: boolean;
    notes: string;
  },
  maxToGenerate: number,
): Promise<{ firstEntryId: string | null; generated: number; nextDueOn: string | null }> {
  let generated = 0;
  let count = rec.generatedCount;
  let dueOn = rec.nextDueOn;
  let firstEntryId: string | null = null;

  while (dueOn && generated < maxToGenerate) {
    if (rec.totalOccurrences !== null && count >= rec.totalOccurrences) {
      dueOn = null;
      break;
    }
    if (rec.endsOn !== null && dueOn > rec.endsOn) {
      dueOn = null;
      break;
    }
    count += 1;
    const entryId = randomUUID();
    if (!firstEntryId) firstEntryId = entryId;
    await tx.prepare(`INSERT INTO finance_entry (
        id, office_id, kind, description, counterparty, category_id, account_id, client_id, case_id,
        recurrence_id, occurrence_number, due_on, competence_on, amount_cents,
        reimbursable, reimbursement_status, notes, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::date, ?::date, ?, ?, ?, ?, ?)`)
      .run(
        entryId, officeId, rec.kind, rec.description, rec.counterparty, rec.categoryId, rec.accountId, rec.clientId, rec.caseId,
        rec.id, count, dueOn, dueOn, rec.amountCents,
        rec.reimbursable, rec.reimbursable ? 'pending' : 'none', rec.notes, userId,
      );
    generated += 1;
    dueOn = nextOccurrenceDate(dueOn, rec.frequency, rec.anchorDay);
    if (rec.totalOccurrences !== null && count >= rec.totalOccurrences) dueOn = null;
    if (dueOn && rec.endsOn !== null && dueOn > rec.endsOn) dueOn = null;
  }

  await tx.prepare(`UPDATE finance_recurrence
    SET generated_count = ?, next_due_on = ?::date, active = CASE WHEN ?::date IS NULL THEN FALSE ELSE active END, updated_at = CURRENT_TIMESTAMP
    WHERE office_id = ? AND id = ?`)
    .run(count, dueOn, dueOn, officeId, rec.id);

  return { firstEntryId, generated, nextDueOn: dueOn };
}

export async function createEntry(context: WorkspaceContext, raw: z.input<typeof contract.createEntryInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.createEntryInput.parse(raw);
  const today = todayInSaoPaulo();
  if (input.settledNow) {
    const settledOn = input.settledOn ?? today;
    if (settledOn > today) throw financeInvalid('A data de pagamento/recebimento não pode ser futura.');
  }
  const operation = input.recurrence ? 'create_recurrence' : 'create_entry';
  return financeMutate(context, operation, input, contract.financeEntryDetailDto, async tx => {
    await validateEntryReferences(tx, context, {
      kind: input.kind,
      categoryId: input.categoryId,
      accountId: input.accountId,
      clientId: input.clientId,
      caseId: input.caseId,
      receiptDocumentId: input.receiptDocumentId,
    });

    if (input.recurrence) {
      if (input.recurrence.endsOn && input.recurrence.endsOn < input.dueOn) {
        throw financeInvalid('A data final da recorrência deve ser igual ou posterior ao primeiro vencimento.');
      }
      const recurrenceId = randomUUID();
      const anchorDay = parseCivilDate(input.dueOn).day;
      await tx.prepare(`INSERT INTO finance_recurrence (
          id, office_id, kind, description, counterparty, category_id, account_id, client_id, case_id,
          amount_cents, frequency, anchor_day, starts_on, ends_on, total_occurrences,
          generated_count, next_due_on, reimbursable, notes, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::date, ?::date, ?, 0, ?::date, ?, ?, ?)`)
        .run(
          recurrenceId, context.officeId, input.kind, input.description, input.counterparty,
          input.categoryId, input.accountId, input.clientId, input.caseId,
          input.amountCents, input.recurrence.frequency, anchorDay, input.dueOn,
          input.recurrence.endsOn, input.recurrence.totalOccurrences,
          input.dueOn, input.reimbursable, input.notes, context.userId,
        );
      const { firstEntryId } = await generateRecurrenceOccurrences(tx, context.officeId, context.userId, {
        id: recurrenceId,
        kind: input.kind,
        description: input.description,
        counterparty: input.counterparty,
        categoryId: input.categoryId,
        accountId: input.accountId,
        clientId: input.clientId,
        caseId: input.caseId,
        amountCents: input.amountCents,
        frequency: input.recurrence.frequency,
        anchorDay,
        endsOn: input.recurrence.endsOn,
        totalOccurrences: input.recurrence.totalOccurrences,
        generatedCount: 0,
        nextDueOn: input.dueOn,
        reimbursable: input.reimbursable,
        notes: input.notes,
      }, INITIAL_RECURRENCE_HORIZON);
      if (!firstEntryId) throw financeInvalid('A recorrência não gerou nenhuma ocorrência válida.');
      return loadEntryDetail(tx, context.officeId, firstEntryId);
    }

    const entryId = randomUUID();
    const competenceOn = input.competenceOn ?? input.dueOn;
    await tx.prepare(`INSERT INTO finance_entry (
        id, office_id, kind, description, counterparty, category_id, account_id, client_id, case_id,
        due_on, competence_on, amount_cents, reimbursable, reimbursement_status, receipt_document_id, notes, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?::date, ?::date, ?, ?, ?, ?, ?, ?)`)
      .run(
        entryId, context.officeId, input.kind, input.description, input.counterparty,
        input.categoryId, input.accountId, input.clientId, input.caseId,
        input.dueOn, competenceOn, input.amountCents,
        input.reimbursable, input.reimbursable ? 'pending' : 'none',
        input.receiptDocumentId, input.notes, context.userId,
      );

    if (input.settledNow) {
      const targetAccountId = input.accountId ?? (await tx.prepare(`SELECT id FROM finance_account WHERE office_id = ? AND is_default = TRUE AND archived_at IS NULL`).get<{ id: string }>(context.officeId))?.id;
      if (!targetAccountId) throw financeInvalid('Selecione a conta financeira para registrar o pagamento imediato.');
      const account = await tx.prepare(`SELECT initial_balance_on, archived_at FROM finance_account WHERE office_id = ? AND id = ? FOR SHARE`)
        .get<{ initial_balance_on: string; archived_at: string | null }>(context.officeId, targetAccountId);
      if (!account || account.archived_at) throw financeConflict('Conta financeira indisponível.');
      const settledOn = input.settledOn ?? today;
      if (settledOn < account.initial_balance_on) {
        throw financeInvalid('A data da baixa não pode ser anterior à data de abertura da conta selecionada.');
      }
      await tx.prepare(`INSERT INTO finance_settlement (id, office_id, entry_id, account_id, amount_cents, settled_on, method, notes, created_by)
        VALUES (?, ?, ?, ?, ?, ?::date, ?, ?, ?)`)
        .run(randomUUID(), context.officeId, entryId, targetAccountId, input.amountCents, settledOn, input.settlementMethod ?? 'pix', '', context.userId);
    }

    return loadEntryDetail(tx, context.officeId, entryId);
  });
}

export async function updateEntry(context: WorkspaceContext, raw: z.input<typeof contract.updateEntryInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.updateEntryInput.parse(raw);
  return financeMutate(context, 'update_entry', input, contract.financeEntryDetailDto, async tx => {
    const current = await tx.prepare(`SELECT id, kind, description, counterparty, category_id, account_id, client_id, case_id,
        due_on, competence_on, amount_cents, reimbursable, reimbursement_status, receipt_document_id, notes, cancelled_at
      FROM finance_entry WHERE office_id = ? AND id = ? FOR UPDATE`)
      .get<{
        id: string; kind: 'expense' | 'income'; description: string; counterparty: string; category_id: string;
        account_id: string | null; client_id: string | null; case_id: string | null;
        due_on: string; competence_on: string; amount_cents: number;
        reimbursable: boolean; reimbursement_status: string; receipt_document_id: string | null; notes: string; cancelled_at: string | null;
      }>(context.officeId, input.entryId);
    if (!current) throw financeMissing('Lançamento não encontrado neste escritório.');
    if (current.cancelled_at) throw financeConflict('Lançamentos cancelados não podem ser editados.');

    const activeSettlement = await tx.prepare(`SELECT 1 FROM finance_settlement s
      LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
      WHERE s.office_id = ? AND s.entry_id = ? AND v.settlement_id IS NULL LIMIT 1`).get(context.officeId, current.id);

    const isBilledOrClosedReimb = current.reimbursement_status === 'billed' || current.reimbursement_status === 'reimbursed' || current.reimbursement_status === 'written_off';
    if (activeSettlement && input.amountCents !== undefined && input.amountCents !== Number(current.amount_cents)) {
      throw financeConflict('Estorne as baixas antes de alterar o valor deste lançamento.');
    }
    if (isBilledOrClosedReimb) {
      if ((input.amountCents !== undefined && input.amountCents !== Number(current.amount_cents))
        || (input.clientId !== undefined && input.clientId !== current.client_id)
        || (input.caseId !== undefined && input.caseId !== current.case_id)
        || (input.reimbursable !== undefined && input.reimbursable !== current.reimbursable)) {
        throw financeConflict('Custas já cobradas, reembolsadas ou absorvidas não permitem alterar valor, vínculo ou condição de reembolso.');
      }
    }

    const nextCategoryId = input.categoryId ?? current.category_id;
    const nextAccountId = input.accountId !== undefined ? input.accountId : current.account_id;
    const nextClientId = input.clientId !== undefined ? input.clientId : current.client_id;
    const nextCaseId = input.caseId !== undefined ? input.caseId : current.case_id;
    const nextReimbursable = input.reimbursable !== undefined ? input.reimbursable : current.reimbursable;
    const nextDocId = input.receiptDocumentId !== undefined ? input.receiptDocumentId : current.receipt_document_id;

    if (nextReimbursable && (current.kind !== 'expense' || (!nextClientId && !nextCaseId))) {
      throw financeInvalid('Custas reembolsáveis precisam ser uma despesa vinculada a um cliente ou caso.');
    }

    await validateEntryReferences(tx, context, {
      kind: current.kind,
      categoryId: nextCategoryId,
      accountId: nextAccountId,
      clientId: nextClientId,
      caseId: nextCaseId,
      receiptDocumentId: nextDocId,
    });

    const nextReimbStatus = !nextReimbursable ? 'none' : current.reimbursable ? current.reimbursement_status : 'pending';
    await tx.prepare(`UPDATE finance_entry
      SET description = ?, counterparty = ?, category_id = ?, account_id = ?, client_id = ?, case_id = ?,
          due_on = ?::date, competence_on = ?::date, amount_cents = ?,
          reimbursable = ?, reimbursement_status = ?, receipt_document_id = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
      WHERE office_id = ? AND id = ?`)
      .run(
        input.description ?? current.description,
        input.counterparty ?? current.counterparty,
        nextCategoryId,
        nextAccountId,
        nextClientId,
        nextCaseId,
        input.dueOn ?? current.due_on,
        input.competenceOn ?? current.competence_on,
        input.amountCents ?? current.amount_cents,
        nextReimbursable,
        nextReimbStatus,
        nextDocId,
        input.notes ?? current.notes,
        context.officeId,
        current.id,
      );
    return loadEntryDetail(tx, context.officeId, current.id);
  });
}

export async function settleEntry(context: WorkspaceContext, raw: z.input<typeof contract.settleEntryInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.settleEntryInput.parse(raw);
  if (input.settledOn > todayInSaoPaulo()) {
    throw financeInvalid('A data de pagamento/recebimento não pode ser futura.');
  }
  return financeMutate(context, 'settle_entry', input, contract.financeEntryDetailDto, async tx => {
    const entry = await tx.prepare(`SELECT id, amount_cents, cancelled_at FROM finance_entry WHERE office_id = ? AND id = ? FOR UPDATE`)
      .get<{ id: string; amount_cents: number; cancelled_at: string | null }>(context.officeId, input.entryId);
    if (!entry) throw financeMissing('Lançamento não encontrado neste escritório.');
    if (entry.cancelled_at) throw financeConflict('Não é possível dar baixa em um lançamento cancelado.');

    const account = await tx.prepare(`SELECT id, initial_balance_on, archived_at FROM finance_account WHERE office_id = ? AND id = ? FOR SHARE`)
      .get<{ id: string; initial_balance_on: string; archived_at: string | null }>(context.officeId, input.accountId);
    if (!account) throw financeMissing('Conta financeira não encontrada neste escritório.');
    if (account.archived_at) throw financeConflict('Não é possível registrar baixa em uma conta arquivada.');
    if (input.settledOn < account.initial_balance_on) {
      throw financeInvalid('A data da baixa não pode ser anterior à data de abertura desta conta.');
    }

    const settledRow = await tx.prepare(`SELECT COALESCE(SUM(s.amount_cents), 0)::bigint AS cents
      FROM finance_settlement s LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
      WHERE s.office_id = ? AND s.entry_id = ? AND v.settlement_id IS NULL`).get<{ cents: number }>(context.officeId, entry.id);
    const pending = Number(entry.amount_cents) - Number(settledRow?.cents ?? 0);
    if (input.amountCents > pending) {
      throw financeConflict('O valor informado excede o saldo em aberto deste lançamento.');
    }

    await tx.prepare(`INSERT INTO finance_settlement (id, office_id, entry_id, account_id, amount_cents, settled_on, method, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?::date, ?, ?, ?)`)
      .run(randomUUID(), context.officeId, entry.id, account.id, input.amountCents, input.settledOn, input.method, input.notes, context.userId);
    return loadEntryDetail(tx, context.officeId, entry.id);
  });
}

export async function reverseSettlement(context: WorkspaceContext, raw: z.input<typeof contract.reverseSettlementInput>) {
  context = await authorizeFinance(context, true);
  const { approvalId, ...input } = contract.reverseSettlementInput.parse(raw);
  await requireAgentApproval(context, 'k5_finance_reverse_settlement', approvalId, input, input.settlementId, 'Estornar baixa financeira');
  return financeMutate(context, 'reverse_settlement', input, contract.financeEntryDetailDto, async tx => {
    const settlement = await tx.prepare(`SELECT s.id, s.entry_id FROM finance_settlement s WHERE s.office_id = ? AND s.id = ?`)
      .get<{ id: string; entry_id: string }>(context.officeId, input.settlementId);
    if (!settlement) throw financeMissing('Baixa financeira não encontrada neste escritório.');
    const entry = await tx.prepare(`SELECT id, cancelled_at FROM finance_entry WHERE office_id = ? AND id = ? FOR UPDATE`)
      .get<{ id: string; cancelled_at: string | null }>(context.officeId, settlement.entry_id);
    if (!entry) throw financeMissing();
    if (entry.cancelled_at) throw financeConflict('Este lançamento foi cancelado.');
    const already = await tx.prepare(`SELECT 1 FROM finance_settlement_reversal WHERE office_id = ? AND settlement_id = ?`)
      .get(context.officeId, settlement.id);
    if (already) throw financeConflict('Esta baixa já foi estornada.');
    await tx.prepare(`INSERT INTO finance_settlement_reversal (office_id, settlement_id, reason, created_by) VALUES (?, ?, ?, ?)`)
      .run(context.officeId, settlement.id, input.reason, context.userId);
    return loadEntryDetail(tx, context.officeId, entry.id);
  });
}

export async function cancelEntry(context: WorkspaceContext, raw: z.input<typeof contract.cancelEntryInput>) {
  context = await authorizeFinance(context, true);
  const { approvalId, ...input } = contract.cancelEntryInput.parse(raw);
  await requireAgentApproval(context, 'k5_finance_cancel_entry', approvalId, input, input.entryId, 'Cancelar lançamento financeiro');
  return financeMutate(context, 'cancel_entry', input, contract.financeEntryDetailDto, async tx => {
    const entry = await tx.prepare(`SELECT id, cancelled_at, reimbursement_status FROM finance_entry WHERE office_id = ? AND id = ? FOR UPDATE`)
      .get<{ id: string; cancelled_at: string | null; reimbursement_status: string }>(context.officeId, input.entryId);
    if (!entry) throw financeMissing('Lançamento não encontrado neste escritório.');
    if (entry.cancelled_at) throw financeConflict('Este lançamento já foi cancelado.');
    if (entry.reimbursement_status === 'billed' || entry.reimbursement_status === 'reimbursed') {
      throw financeConflict('Cancele primeiro a cobrança de reembolso vinculada antes de cancelar esta custa.');
    }
    const settled = await tx.prepare(`SELECT COALESCE(SUM(s.amount_cents), 0)::bigint AS cents
      FROM finance_settlement s LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
      WHERE s.office_id = ? AND s.entry_id = ? AND v.settlement_id IS NULL`).get<{ cents: number }>(context.officeId, entry.id);
    if (Number(settled?.cents ?? 0) !== 0) {
      throw financeConflict('Estorne as baixas registradas antes de cancelar este lançamento.');
    }
    await tx.prepare(`UPDATE finance_entry SET cancelled_at = CURRENT_TIMESTAMP, cancelled_by = ?, cancel_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE office_id = ? AND id = ?`)
      .run(context.userId, input.reason, context.officeId, entry.id);
    return loadEntryDetail(tx, context.officeId, entry.id);
  });
}

async function loadRecurrence(tx: Transaction, officeId: string, recurrenceId: string) {
  const row = await tx.prepare(`SELECT r.id, r.kind, r.description, r.counterparty,
      r.category_id AS categoryId, cat.name AS categoryName,
      r.account_id AS accountId, acc.name AS accountName,
      r.client_id AS clientId, cl.name AS clientName,
      r.case_id AS caseId, vc.name AS caseName,
      r.amount_cents AS amountCents, r.frequency, r.anchor_day AS anchorDay,
      r.starts_on AS startsOn, r.ends_on AS endsOn, r.total_occurrences AS totalOccurrences,
      r.generated_count AS generatedCount, r.next_due_on AS nextDueOn,
      r.reimbursable, r.notes, r.active, r.created_at AS createdAt
    FROM finance_recurrence r
    JOIN finance_category cat ON cat.office_id = r.office_id AND cat.id = r.category_id
    LEFT JOIN finance_account acc ON acc.office_id = r.office_id AND acc.id = r.account_id
    LEFT JOIN crm_client cl ON cl.office_id = r.office_id AND cl.id = r.client_id
    LEFT JOIN vault_case vc ON vc.office_id = r.office_id AND vc.id = r.case_id
    WHERE r.office_id = ? AND r.id = ?`).get(officeId, recurrenceId);
  if (!row) throw financeMissing('Recorrência não encontrada neste escritório.');
  return contract.financeRecurrenceDto.parse(row);
}

export async function listRecurrences(context: WorkspaceContext, raw: z.input<typeof contract.listRecurrencesInput> = {}) {
  context = await authorizeFinance(context);
  const input = contract.listRecurrencesInput.parse(raw);
  return withTransaction(async tx => {
    await tx.prepare('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY').run();
    const where = input.includeInactive ? 'r.office_id = ?' : 'r.office_id = ? AND r.active = TRUE';
    const rows = await tx.prepare(`SELECT r.id, r.kind, r.description, r.counterparty,
        r.category_id AS categoryId, cat.name AS categoryName,
        r.account_id AS accountId, acc.name AS accountName,
        r.client_id AS clientId, cl.name AS clientName,
        r.case_id AS caseId, vc.name AS caseName,
        r.amount_cents AS amountCents, r.frequency, r.anchor_day AS anchorDay,
        r.starts_on AS startsOn, r.ends_on AS endsOn, r.total_occurrences AS totalOccurrences,
        r.generated_count AS generatedCount, r.next_due_on AS nextDueOn,
        r.reimbursable, r.notes, r.active, r.created_at AS createdAt
      FROM finance_recurrence r
      JOIN finance_category cat ON cat.office_id = r.office_id AND cat.id = r.category_id
      LEFT JOIN finance_account acc ON acc.office_id = r.office_id AND acc.id = r.account_id
      LEFT JOIN crm_client cl ON cl.office_id = r.office_id AND cl.id = r.client_id
      LEFT JOIN vault_case vc ON vc.office_id = r.office_id AND vc.id = r.case_id
      WHERE ${where} ORDER BY r.active DESC, r.description, r.id`).all(context.officeId);
    return contract.financeRecurrencesListDto.parse({ recurrences: rows });
  });
}

export async function updateRecurrence(context: WorkspaceContext, raw: z.input<typeof contract.updateRecurrenceInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.updateRecurrenceInput.parse(raw);
  return financeMutate(context, 'update_recurrence', input, contract.financeRecurrenceDto, async tx => {
    const current = await tx.prepare(`SELECT * FROM finance_recurrence WHERE office_id = ? AND id = ? FOR UPDATE`)
      .get<{
        id: string; kind: 'expense' | 'income'; description: string; counterparty: string;
        category_id: string; account_id: string | null; amount_cents: number; notes: string; active: boolean;
      }>(context.officeId, input.recurrenceId);
    if (!current) throw financeMissing('Recorrência não encontrada neste escritório.');
    if (!current.active) throw financeConflict('Recorrências encerradas não podem ser editadas.');

    const nextCategoryId = input.categoryId ?? current.category_id;
    const nextAccountId = input.accountId !== undefined ? input.accountId : current.account_id;
    await validateEntryReferences(tx, context, {
      kind: current.kind,
      categoryId: nextCategoryId,
      accountId: nextAccountId,
      clientId: null,
      caseId: null,
      receiptDocumentId: null,
    });

    const nextDescription = input.description ?? current.description;
    const nextCounterparty = input.counterparty ?? current.counterparty;
    const nextAmount = input.amountCents ?? Number(current.amount_cents);
    const nextNotes = input.notes ?? current.notes;

    await tx.prepare(`UPDATE finance_recurrence
      SET description = ?, counterparty = ?, category_id = ?, account_id = ?, amount_cents = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
      WHERE office_id = ? AND id = ?`)
      .run(nextDescription, nextCounterparty, nextCategoryId, nextAccountId, nextAmount, nextNotes, context.officeId, current.id);

    if (input.applyToOpenFuture) {
      const today = todayInSaoPaulo();
      await tx.prepare(`UPDATE finance_entry e
        SET description = ?, counterparty = ?, category_id = ?, account_id = ?, amount_cents = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
        WHERE e.office_id = ? AND e.recurrence_id = ? AND e.cancelled_at IS NULL AND e.due_on >= ?::date
          AND e.reimbursement_status IN ('none', 'pending')
          AND NOT EXISTS (
            SELECT 1 FROM finance_settlement s LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
            WHERE s.office_id = e.office_id AND s.entry_id = e.id AND v.settlement_id IS NULL
          )`)
        .run(nextDescription, nextCounterparty, nextCategoryId, nextAccountId, nextAmount, nextNotes, context.officeId, current.id, today);
    }

    return loadRecurrence(tx, context.officeId, current.id);
  });
}

export async function extendRecurrence(context: WorkspaceContext, raw: z.input<typeof contract.extendRecurrenceInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.extendRecurrenceInput.parse(raw);
  return financeMutate(context, 'extend_recurrence', input, contract.financeRecurrenceDto, async tx => {
    const rec = await tx.prepare(`SELECT * FROM finance_recurrence WHERE office_id = ? AND id = ? FOR UPDATE`)
      .get<{
        id: string; kind: 'expense' | 'income'; description: string; counterparty: string;
        category_id: string; account_id: string | null; client_id: string | null; case_id: string | null;
        amount_cents: number; frequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';
        anchor_day: number; ends_on: string | null; total_occurrences: number | null;
        generated_count: number; next_due_on: string | null; reimbursable: boolean; notes: string; active: boolean;
      }>(context.officeId, input.recurrenceId);
    if (!rec) throw financeMissing('Recorrência não encontrada neste escritório.');
    if (!rec.active || !rec.next_due_on) throw financeConflict('Esta recorrência já foi encerrada ou atingiu o limite definido.');

    await generateRecurrenceOccurrences(tx, context.officeId, context.userId, {
      id: rec.id,
      kind: rec.kind,
      description: rec.description,
      counterparty: rec.counterparty,
      categoryId: rec.category_id,
      accountId: rec.account_id,
      clientId: rec.client_id,
      caseId: rec.case_id,
      amountCents: Number(rec.amount_cents),
      frequency: rec.frequency,
      anchorDay: Number(rec.anchor_day),
      endsOn: rec.ends_on,
      totalOccurrences: rec.total_occurrences === null ? null : Number(rec.total_occurrences),
      generatedCount: Number(rec.generated_count),
      nextDueOn: rec.next_due_on,
      reimbursable: rec.reimbursable,
      notes: rec.notes,
    }, input.count);

    return loadRecurrence(tx, context.officeId, rec.id);
  });
}

export async function cancelRecurrence(context: WorkspaceContext, raw: z.input<typeof contract.cancelRecurrenceInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.cancelRecurrenceInput.parse(raw);
  return financeMutate(context, 'cancel_recurrence', input, contract.financeRecurrenceDto, async tx => {
    const rec = await tx.prepare(`SELECT id, active FROM finance_recurrence WHERE office_id = ? AND id = ? FOR UPDATE`)
      .get<{ id: string; active: boolean }>(context.officeId, input.recurrenceId);
    if (!rec) throw financeMissing('Recorrência não encontrada neste escritório.');
    await tx.prepare(`UPDATE finance_recurrence SET active = FALSE, next_due_on = NULL, updated_at = CURRENT_TIMESTAMP WHERE office_id = ? AND id = ?`)
      .run(context.officeId, rec.id);
    if (input.cancelOpenFuture) {
      const today = todayInSaoPaulo();
      await tx.prepare(`UPDATE finance_entry e
        SET cancelled_at = CURRENT_TIMESTAMP, cancelled_by = ?, cancel_reason = ?, updated_at = CURRENT_TIMESTAMP
        WHERE e.office_id = ? AND e.recurrence_id = ? AND e.cancelled_at IS NULL AND e.due_on >= ?::date
          AND e.reimbursement_status IN ('none', 'pending')
          AND NOT EXISTS (
            SELECT 1 FROM finance_settlement s LEFT JOIN finance_settlement_reversal v ON v.office_id = s.office_id AND v.settlement_id = s.id
            WHERE s.office_id = e.office_id AND s.entry_id = e.id AND v.settlement_id IS NULL
          )`)
        .run(context.userId, input.reason, context.officeId, rec.id, today);
    }
    return loadRecurrence(tx, context.officeId, rec.id);
  });
}
