import 'server-only';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { Transaction } from '@/lib/database';
import type { WorkspaceContext } from '@/lib/application/context';
import * as contract from './contracts';
import { addMonthsWithAnchor, parseCivilDate } from './defaults';
import { loadEntryDetail } from './entries';
import { authorizeFinance, financeConflict, financeInvalid, financeMissing, financeMutate } from './shared';

/**
 * Generates a reimbursement agreement (`honorario_agreement` with `origin = 'reimbursement'`)
 * from one or more pending reimbursable case costs, all belonging to the same client.
 * The client can then pay manually (PIX/boleto/Portal) or via Asaas, with automatic status sync.
 */
export async function billReimbursement(context: WorkspaceContext, raw: z.input<typeof contract.billReimbursementInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.billReimbursementInput.parse(raw);
  const uniqueIds = [...new Set(input.entryIds)].sort();
  // Duplicate or reordered ids describe the same request, so the hashed input uses the sorted unique set.
  const mutationInput = { ...input, entryIds: uniqueIds };
  return financeMutate(context, 'bill_reimbursement', mutationInput, contract.billReimbursementDto, async tx => {
    const client = await tx.prepare(`SELECT id, name FROM crm_client WHERE office_id = ? AND id = ? FOR KEY SHARE`)
      .get<{ id: string; name: string }>(context.officeId, input.clientId);
    if (!client) throw financeMissing('Cliente não encontrado neste escritório.');

    const rows = await tx.prepare(`SELECT id, description, amount_cents, client_id, case_id, reimbursable, reimbursement_status, cancelled_at
      FROM finance_entry
      WHERE office_id = ? AND id = ANY(?::text[])
      ORDER BY id FOR UPDATE`)
      .all<{
        id: string; description: string; amount_cents: number; client_id: string | null; case_id: string | null;
        reimbursable: boolean; reimbursement_status: string; cancelled_at: string | null;
      }>(context.officeId, uniqueIds);

    if (rows.length !== uniqueIds.length) throw financeMissing('Uma ou mais custas selecionadas não foram encontradas.');

    let totalCents = 0;
    const caseIds = new Set<string>();
    for (const row of rows) {
      if (row.cancelled_at) throw financeConflict(`A custa "${row.description}" foi cancelada.`);
      if (!row.reimbursable) throw financeInvalid(`O lançamento "${row.description}" não está marcado como reembolsável.`);
      if (row.reimbursement_status !== 'pending') {
        throw financeConflict(`A custa "${row.description}" já foi cobrada, reembolsada ou absorvida.`);
      }
      if (row.client_id && row.client_id !== input.clientId) {
        throw financeConflict(`A custa "${row.description}" pertence a outro cliente. Agrupe apenas custas do mesmo cliente.`);
      }
      if (row.case_id) caseIds.add(row.case_id);
      totalCents += Number(row.amount_cents);
    }

    if (totalCents > 99_999_999_999) throw financeInvalid('O valor total das custas excede o limite permitido.');
    // Link the agreement to the case only when every cost belongs to the same active case.
    let agreementCaseId: string | null = null;
    if (caseIds.size === 1) {
      const candidate = [...caseIds][0];
      const activeCase = await tx.prepare(`SELECT id FROM vault_case WHERE office_id = ? AND id = ? AND deleted_at IS NULL FOR SHARE`)
        .get(context.officeId, candidate);
      if (activeCase) agreementCaseId = candidate;
    }

    const defaultTitle = rows.length === 1
      ? `Reembolso: ${rows[0].description}`.slice(0, 180)
      : `Reembolso de ${rows.length} custas`.slice(0, 180);
    const title = (input.title ?? defaultTitle).slice(0, 180);
    const notesParts = [
      input.notes.trim(),
      `Custas incluídas: ${rows.map(r => r.description).join('; ')}.`,
    ].filter(Boolean);

    const agreementId = randomUUID();
    await tx.prepare(`INSERT INTO honorario_agreement (id, office_id, client_id, case_id, case_office_id, title, notes, created_by, origin, category_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'reimbursement', NULL)`)
      .run(agreementId, context.officeId, input.clientId, agreementCaseId, agreementCaseId ? context.officeId : null, title, notesParts.join('\n').slice(0, 4000), context.userId);

    const baseAmount = Math.floor(totalCents / input.installmentCount);
    const remainder = totalCents - baseAmount * input.installmentCount;
    const anchorDay = parseCivilDate(input.dueOn).day;
    for (let i = 0; i < input.installmentCount; i += 1) {
      const dueOn = i === 0 ? input.dueOn : addMonthsWithAnchor(input.dueOn, i, anchorDay);
      const amountCents = i === input.installmentCount - 1 ? baseAmount + remainder : baseAmount;
      await tx.prepare(`INSERT INTO honorario_installment (id, office_id, agreement_id, number, due_on, amount_cents)
        VALUES (?, ?, ?, ?, ?::date, ?)`)
        .run(randomUUID(), context.officeId, agreementId, i + 1, dueOn, amountCents);
    }

    // Also populate client_id on any cost that only had case_id so the link stays explicit.
    await tx.prepare(`UPDATE finance_entry
      SET client_id = COALESCE(client_id, ?), reimbursement_status = 'billed', reimbursement_agreement_id = ?, updated_at = CURRENT_TIMESTAMP
      WHERE office_id = ? AND id = ANY(?::text[])`)
      .run(input.clientId, agreementId, context.officeId, uniqueIds);

    return { agreementId, entryIds: uniqueIds, totalCents, installmentCount: input.installmentCount };
  });
}

/**
 * Marks a pending reimbursable case cost as absorbed by the office (`written_off`).
 * From that point on it enters `case_cost` in the DRE instead of client advances.
 */
export async function writeOffReimbursement(context: WorkspaceContext, raw: z.input<typeof contract.writeOffReimbursementInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.writeOffReimbursementInput.parse(raw);
  return financeMutate(context, 'write_off_reimbursement', input, contract.financeEntryDetailDto, async tx => {
    const entry = await tx.prepare(`SELECT id, reimbursable, reimbursement_status, cancelled_at FROM finance_entry WHERE office_id = ? AND id = ? FOR UPDATE`)
      .get<{ id: string; reimbursable: boolean; reimbursement_status: string; cancelled_at: string | null }>(context.officeId, input.entryId);
    if (!entry) throw financeMissing('Custa não encontrada neste escritório.');
    if (entry.cancelled_at) throw financeConflict('Este lançamento foi cancelado.');
    if (!entry.reimbursable) throw financeInvalid('Este lançamento não está marcado como reembolsável.');
    if (entry.reimbursement_status !== 'pending') {
      throw financeConflict('Apenas custas pendentes de cobrança podem ser marcadas como absorvidas pelo escritório.');
    }
    await tx.prepare(`UPDATE finance_entry
      SET reimbursement_status = 'written_off', written_off_at = CURRENT_TIMESTAMP, written_off_by = ?, write_off_reason = ?, updated_at = CURRENT_TIMESTAMP
      WHERE office_id = ? AND id = ?`)
      .run(context.userId, input.reason, context.officeId, entry.id);
    return loadEntryDetail(tx, context.officeId, entry.id);
  });
}

/**
 * Keeps linked `finance_entry.reimbursement_status` synchronized whenever a reimbursement
 * agreement receives payment, suffers a reversal/refund/chargeback, or is cancelled.
 */
export async function syncReimbursementForAgreement(tx: Transaction, officeId: string, agreementId: string): Promise<void> {
  const agreement = await tx.prepare(`SELECT origin, cancelled_at FROM honorario_agreement WHERE office_id = ? AND id = ?`)
    .get<{ origin: string; cancelled_at: string | null }>(officeId, agreementId);
  if (!agreement || agreement.origin !== 'reimbursement') return;

  if (agreement.cancelled_at) {
    await tx.prepare(`UPDATE finance_entry
      SET reimbursement_status = 'pending', reimbursement_agreement_id = NULL, updated_at = CURRENT_TIMESTAMP
      WHERE office_id = ? AND reimbursement_agreement_id = ? AND reimbursement_status IN ('billed', 'reimbursed')`)
      .run(officeId, agreementId);
    return;
  }

  const balance = await tx.prepare(`SELECT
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
    WHERE i.office_id = ? AND i.agreement_id = ?`).get<{ total_cents: number; received_cents: number }>(officeId, officeId, agreementId);

  const total = Number(balance?.total_cents ?? 0);
  const received = Number(balance?.received_cents ?? 0);
  const nextStatus = total > 0 && received >= total ? 'reimbursed' : 'billed';

  await tx.prepare(`UPDATE finance_entry
    SET reimbursement_status = ?, updated_at = CURRENT_TIMESTAMP
    WHERE office_id = ? AND reimbursement_agreement_id = ? AND reimbursement_status IN ('billed', 'reimbursed') AND reimbursement_status <> ?`)
    .run(nextStatus, officeId, agreementId, nextStatus);
}
