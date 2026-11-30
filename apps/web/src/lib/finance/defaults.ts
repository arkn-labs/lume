import 'server-only';
import { createHash } from 'node:crypto';
import type { Database, Transaction } from '@/lib/database';

export type DefaultCategorySpec = {
  code: string;
  name: string;
  kind: 'income' | 'expense';
  dreGroup: 'fee_income' | 'other_income' | 'tax_and_fees' | 'case_cost' | 'partner_payout' | 'operating_expense' | 'owner_draw';
  sortOrder: number;
};

export const DEFAULT_FINANCE_CATEGORIES: readonly DefaultCategorySpec[] = [
  { code: 'honorarios_contratuais', name: 'Honorários contratuais', kind: 'income', dreGroup: 'fee_income', sortOrder: 10 },
  { code: 'honorarios_exito', name: 'Honorários de êxito', kind: 'income', dreGroup: 'fee_income', sortOrder: 20 },
  { code: 'honorarios_sucumbencia', name: 'Honorários sucumbenciais', kind: 'income', dreGroup: 'fee_income', sortOrder: 30 },
  { code: 'consultoria_pareceres', name: 'Consultoria e pareceres', kind: 'income', dreGroup: 'fee_income', sortOrder: 40 },
  { code: 'outras_receitas', name: 'Outras receitas', kind: 'income', dreGroup: 'other_income', sortOrder: 50 },
  { code: 'custas_processuais', name: 'Custas processuais e taxas', kind: 'expense', dreGroup: 'case_cost', sortOrder: 110 },
  { code: 'diligencias_correspondentes', name: 'Diligências e correspondentes', kind: 'expense', dreGroup: 'case_cost', sortOrder: 120 },
  { code: 'peritos_laudos', name: 'Peritos e laudos', kind: 'expense', dreGroup: 'case_cost', sortOrder: 130 },
  { code: 'impostos_guias', name: 'Impostos e guias (DAS, DARF, ISS)', kind: 'expense', dreGroup: 'tax_and_fees', sortOrder: 140 },
  { code: 'taxas_bancarias', name: 'Taxas bancárias e meios de pagamento', kind: 'expense', dreGroup: 'tax_and_fees', sortOrder: 150 },
  { code: 'repasses_parceiros', name: 'Repasses a parceiros e associados', kind: 'expense', dreGroup: 'partner_payout', sortOrder: 160 },
  { code: 'pro_labore', name: 'Pró-labore dos sócios', kind: 'expense', dreGroup: 'operating_expense', sortOrder: 170 },
  { code: 'pessoal_folha', name: 'Pessoal, estagiários e encargos', kind: 'expense', dreGroup: 'operating_expense', sortOrder: 180 },
  { code: 'aluguel_infraestrutura', name: 'Aluguel, condomínio e energia', kind: 'expense', dreGroup: 'operating_expense', sortOrder: 190 },
  { code: 'softwares_tecnologia', name: 'Softwares, sistemas e assinatura', kind: 'expense', dreGroup: 'operating_expense', sortOrder: 200 },
  { code: 'contabilidade_servicos', name: 'Contabilidade e serviços terceirizados', kind: 'expense', dreGroup: 'operating_expense', sortOrder: 210 },
  { code: 'oab_conselhos', name: 'Anuidade OAB e conselhos', kind: 'expense', dreGroup: 'operating_expense', sortOrder: 220 },
  { code: 'marketing_captacao', name: 'Marketing e captação', kind: 'expense', dreGroup: 'operating_expense', sortOrder: 230 },
  { code: 'viagens_deslocamento', name: 'Deslocamento e viagens', kind: 'expense', dreGroup: 'operating_expense', sortOrder: 240 },
  { code: 'outras_despesas', name: 'Outras despesas operacionais', kind: 'expense', dreGroup: 'operating_expense', sortOrder: 250 },
  { code: 'distribuicao_lucros', name: 'Distribuição de lucros', kind: 'expense', dreGroup: 'owner_draw', sortOrder: 260 },
];

export const todayInSaoPaulo = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const deterministicId = (prefix: string, officeId: string, key: string) =>
  `${prefix}-${createHash('md5').update(`${officeId}:${key}`).digest('hex').slice(0, 24)}`;

export const mainAccountIdFor = (officeId: string) => deterministicId('fin-acc', officeId, 'main');
export const asaasAccountIdFor = (officeId: string) => deterministicId('fin-acc', officeId, 'asaas');
export const categoryIdFor = (officeId: string, systemCode: string) => deterministicId('fin-cat', officeId, systemCode);

/**
 * Seeds the default account and legal chart of accounts for a newly provisioned office.
 * Idempotent (`ON CONFLICT DO NOTHING`); never call from READ ONLY transactions.
 */
export async function seedFinanceDefaults(db: Pick<Database, 'prepare'> | Transaction, officeId: string, userId: string | null = null): Promise<void> {
  const today = todayInSaoPaulo();
  await db.prepare(`INSERT INTO finance_account (id, office_id, name, kind, institution, initial_balance_cents, initial_balance_on, is_default, system_code, created_by)
    SELECT ?, ?, 'Conta principal', 'checking', '', 0, ?::date, TRUE, 'main', ?
    WHERE NOT EXISTS (SELECT 1 FROM finance_account WHERE office_id = ? AND archived_at IS NULL AND (system_code = 'main' OR is_default = TRUE))
    ON CONFLICT DO NOTHING`)
    .run(mainAccountIdFor(officeId), officeId, today, userId, officeId);

  for (const cat of DEFAULT_FINANCE_CATEGORIES) {
    await db.prepare(`INSERT INTO finance_category (id, office_id, name, kind, dre_group, system_code, sort_order, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
      .run(categoryIdFor(officeId, cat.code), officeId, cat.name, cat.kind, cat.dreGroup, cat.code, cat.sortOrder, userId);
  }
}

/**
 * Guarantees an active Asaas account exists for an office (e.g. when connecting Asaas or receiving a webhook).
 * Also ensures the `taxas_bancarias` system category exists so automatic Asaas fee entries always resolve.
 */
export async function ensureAsaasFinanceAccount(
  tx: Transaction,
  officeId: string,
  userId: string | null = null,
  referenceDate?: string,
): Promise<{ accountId: string; bankFeeCategoryId: string }> {
  const existing = await tx.prepare(`SELECT id FROM finance_account WHERE office_id = ? AND system_code = 'asaas' AND archived_at IS NULL`).get<{ id: string }>(officeId);
  let accountId = existing?.id;
  if (!accountId) {
    accountId = asaasAccountIdFor(officeId);
    const openedOn = referenceDate && referenceDate < todayInSaoPaulo() ? referenceDate : todayInSaoPaulo();
    await tx.prepare(`INSERT INTO finance_account (id, office_id, name, kind, institution, initial_balance_cents, initial_balance_on, is_default, system_code, created_by)
      VALUES (?, ?, 'Conta Asaas', 'asaas', 'Asaas', 0, ?::date, FALSE, 'asaas', ?) ON CONFLICT DO NOTHING`)
      .run(accountId, officeId, openedOn, userId);
    const created = await tx.prepare(`SELECT id FROM finance_account WHERE office_id = ? AND system_code = 'asaas' AND archived_at IS NULL`).get<{ id: string }>(officeId);
    if (created) accountId = created.id;
  }

  const feeCat = await tx.prepare(`SELECT id FROM finance_category WHERE office_id = ? AND system_code = 'taxas_bancarias'`).get<{ id: string }>(officeId);
  let bankFeeCategoryId = feeCat?.id;
  if (!bankFeeCategoryId) {
    bankFeeCategoryId = categoryIdFor(officeId, 'taxas_bancarias');
    await tx.prepare(`INSERT INTO finance_category (id, office_id, name, kind, dre_group, system_code, sort_order, created_by)
      VALUES (?, ?, 'Taxas bancárias e meios de pagamento', 'expense', 'tax_and_fees', 'taxas_bancarias', 150, ?) ON CONFLICT DO NOTHING`)
      .run(bankFeeCategoryId, officeId, userId);
  }

  return { accountId, bankFeeCategoryId };
}

/** Civil date arithmetic with strict anchor-day clamping (e.g. Jan 31 + 1 month -> Feb 28/29 -> Mar 31). */
export function parseCivilDate(day: string): { year: number; month: number; day: number } {
  const [y, m, d] = day.split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function formatCivilDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(civil: string, days: number): string {
  const { year, month, day } = parseCivilDate(civil);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  return formatCivilDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addMonthsWithAnchor(civil: string, months: number, anchorDay: number): string {
  const { year, month } = parseCivilDate(civil);
  const totalMonths = year * 12 + (month - 1) + months;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (totalMonths % 12) + 1;
  const clamped = Math.min(anchorDay, daysInMonth(nextYear, nextMonth));
  return formatCivilDate(nextYear, nextMonth, clamped);
}

export function nextOccurrenceDate(currentDueOn: string, frequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly', anchorDay: number): string {
  switch (frequency) {
    case 'weekly': return addDays(currentDueOn, 7);
    case 'biweekly': return addDays(currentDueOn, 14);
    case 'monthly': return addMonthsWithAnchor(currentDueOn, 1, anchorDay);
    case 'quarterly': return addMonthsWithAnchor(currentDueOn, 3, anchorDay);
    case 'yearly': return addMonthsWithAnchor(currentDueOn, 12, anchorDay);
  }
}
