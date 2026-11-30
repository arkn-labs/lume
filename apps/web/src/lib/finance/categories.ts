import 'server-only';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { withTransaction, type Transaction } from '@/lib/database';
import type { WorkspaceContext } from '@/lib/application/context';
import * as contract from './contracts';
import { authorizeFinance, financeConflict, financeInvalid, financeMissing, financeMutate } from './shared';

async function loadCategory(tx: Transaction, officeId: string, categoryId: string) {
  const row = await tx.prepare(`SELECT id, name, kind, dre_group AS dreGroup, system_code AS systemCode, sort_order AS sortOrder, archived_at AS archivedAt
    FROM finance_category WHERE office_id = ? AND id = ?`).get(officeId, categoryId);
  if (!row) throw financeMissing('Categoria não encontrada neste escritório.');
  return contract.financeCategoryDto.parse(row);
}

export async function listCategories(context: WorkspaceContext, raw: z.input<typeof contract.listCategoriesInput> = {}) {
  context = await authorizeFinance(context);
  const input = contract.listCategoriesInput.parse(raw);
  return withTransaction(async tx => {
    await tx.prepare('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY').run();
    const filters = ['office_id = ?'];
    const params: unknown[] = [context.officeId];
    if (input.kind) { filters.push('kind = ?'); params.push(input.kind); }
    if (!input.includeArchived) filters.push('archived_at IS NULL');
    const rows = await tx.prepare(`SELECT id, name, kind, dre_group AS dreGroup, system_code AS systemCode, sort_order AS sortOrder, archived_at AS archivedAt
      FROM finance_category WHERE ${filters.join(' AND ')} ORDER BY kind DESC, sort_order, name, id`).all(...params);
    return contract.financeCategoriesListDto.parse({ categories: rows });
  });
}

export async function createCategory(context: WorkspaceContext, raw: z.input<typeof contract.createCategoryInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.createCategoryInput.parse(raw);
  return financeMutate(context, 'create_category', input, contract.financeCategoryDto, async tx => {
    const duplicate = await tx.prepare(`SELECT 1 FROM finance_category WHERE office_id = ? AND kind = ? AND lower(trim(name)) = lower(trim(?)) AND archived_at IS NULL`)
      .get(context.officeId, input.kind, input.name);
    if (duplicate) throw financeConflict('Já existe uma categoria ativa com este nome.');
    const id = randomUUID();
    await tx.prepare(`INSERT INTO finance_category (id, office_id, name, kind, dre_group, sort_order, created_by)
      VALUES (?, ?, ?, ?, ?, 500, ?)`)
      .run(id, context.officeId, input.name, input.kind, input.dreGroup, context.userId);
    return loadCategory(tx, context.officeId, id);
  });
}

export async function updateCategory(context: WorkspaceContext, raw: z.input<typeof contract.updateCategoryInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.updateCategoryInput.parse(raw);
  return financeMutate(context, 'update_category', input, contract.financeCategoryDto, async tx => {
    const current = await tx.prepare(`SELECT id, name, kind, dre_group, system_code, archived_at FROM finance_category WHERE office_id = ? AND id = ? FOR UPDATE`)
      .get<{ id: string; name: string; kind: 'income' | 'expense'; dre_group: string; system_code: string | null; archived_at: string | null }>(context.officeId, input.categoryId);
    if (!current) throw financeMissing('Categoria não encontrada neste escritório.');
    if (current.archived_at) throw financeConflict('Categorias arquivadas não podem ser editadas.');
    const nextGroup = input.dreGroup ?? current.dre_group;
    if (current.system_code && input.dreGroup && input.dreGroup !== current.dre_group) {
      throw financeConflict('O grupo da DRE de uma categoria padrão não pode ser alterado.');
    }
    const validGroup = current.kind === 'income' ? ['fee_income', 'other_income'].includes(nextGroup) : !['fee_income', 'other_income'].includes(nextGroup);
    if (!validGroup) throw financeInvalid('O grupo da DRE não corresponde ao tipo da categoria.');
    const nextName = input.name ?? current.name;
    if (nextName.trim().toLowerCase() !== current.name.trim().toLowerCase()) {
      const duplicate = await tx.prepare(`SELECT 1 FROM finance_category WHERE office_id = ? AND kind = ? AND lower(trim(name)) = lower(trim(?)) AND archived_at IS NULL AND id <> ?`)
        .get(context.officeId, current.kind, nextName, current.id);
      if (duplicate) throw financeConflict('Já existe outra categoria ativa com este nome.');
    }
    await tx.prepare(`UPDATE finance_category SET name = ?, dre_group = ? WHERE office_id = ? AND id = ?`)
      .run(nextName, nextGroup, context.officeId, current.id);
    return loadCategory(tx, context.officeId, current.id);
  });
}

export async function archiveCategory(context: WorkspaceContext, raw: z.input<typeof contract.archiveCategoryInput>) {
  context = await authorizeFinance(context, true);
  const input = contract.archiveCategoryInput.parse(raw);
  return financeMutate(context, 'archive_category', input, contract.financeCategoryDto, async tx => {
    const current = await tx.prepare(`SELECT id, system_code, archived_at FROM finance_category WHERE office_id = ? AND id = ? FOR UPDATE`)
      .get<{ id: string; system_code: string | null; archived_at: string | null }>(context.officeId, input.categoryId);
    if (!current) throw financeMissing('Categoria não encontrada neste escritório.');
    if (current.archived_at) return loadCategory(tx, context.officeId, current.id);
    if (current.system_code) throw financeConflict('Categorias padrão do plano de contas jurídico não podem ser arquivadas.');
    const activeRecurrence = await tx.prepare(`SELECT 1 FROM finance_recurrence WHERE office_id = ? AND category_id = ? AND active = TRUE LIMIT 1`)
      .get(context.officeId, current.id);
    if (activeRecurrence) throw financeConflict('Existem recorrências ativas usando esta categoria.');
    await tx.prepare(`UPDATE finance_category SET archived_at = CURRENT_TIMESTAMP WHERE office_id = ? AND id = ?`).run(context.officeId, current.id);
    return loadCategory(tx, context.officeId, current.id);
  });
}
