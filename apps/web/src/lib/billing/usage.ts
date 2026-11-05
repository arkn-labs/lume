import 'server-only';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../api-error';
import { database, withTransaction, type Transaction } from '../database';
import { assertPlatformAdmin, isPlatformAdmin } from '../platform-core';
import { AI_TASK_DEFINITIONS, type AiTaskKey } from '../ai-tasks';
import { persistedBillingOrigin, billingOwner, type BillingOwner, type BillingOrigin } from './origin';
import { MICRO, microForUsd, usageCostUsd, type CallUsage, type ModelPrice, type UsageSettings } from './usage-pricing';

/*
 * The office's usage and its limit. Every AI call and every page read by OCR is charged here, in
 * the same transaction that records it, at what it cost the platform in micro-USD. Usage is counted
 * per window: a paid month of the plan allows `plan_usage_micro`, and an office outside any paid
 * month shares one window for its whole life, with `initial_usage_micro` to try the Lume. Extra
 * usage bought or granted raises the limit of the window it lands in. People see only how much of
 * the limit is used; dollars are for platform administrators. Platform administrators are never
 * charged; what they use is still recorded with its cost.
 */

export type UsageEntryKind = 'initial' | 'plan' | 'purchase' | 'admin_grant' | 'usage' | 'ocr' | 'refund';

export class UsageLimitError extends ApiError {
  constructor(message = 'Você atingiu o limite de uso. Abra Plano para continuar usando a IA do Tensor Jud.') { super(402, message); this.name = 'UsageLimitError'; }
}

export async function usageSettings(db: Transaction = database): Promise<UsageSettings> {
  const row = await db.prepare(`SELECT margin::float8 AS margin, tax_rate::float8 AS "taxRate", fee_rate::float8 AS "feeRate", usd_brl::float8 AS "usdBrl",
    plan_usage_micro::float8 AS "planUsageMicro", initial_usage_micro::float8 AS "initialUsageMicro", ocr_page_micro AS "ocrPageMicro" FROM usage_settings`).get<UsageSettings>();
  if (!row) throw new Error('usage_settings is missing');
  return row;
}

/** The model's own price, or the `*` row for a model nobody priced. */
export async function modelPrice(modelId: string, db: Transaction = database): Promise<ModelPrice> {
  const row = await db.prepare(`SELECT input_usd_mtok::float8 AS "inputUsdMtok", cached_input_usd_mtok::float8 AS "cachedInputUsdMtok",
    cache_write_usd_mtok::float8 AS "cacheWriteUsdMtok", output_usd_mtok::float8 AS "outputUsdMtok", web_search_usd_call::float8 AS "webSearchUsdCall",
    long_context_tokens AS "longContextTokens", long_input_multiplier::float8 AS "longInputMultiplier", long_output_multiplier::float8 AS "longOutputMultiplier"
    FROM ai_model_price WHERE model_id IN (?, '*') ORDER BY (model_id = '*') LIMIT 1`).get<ModelPrice>(modelId);
  if (!row) throw new Error('ai_model_price has no fallback row');
  return row;
}

/** A user who is not charged: platform administrators use the AI freely. */
export async function isUsageExempt(userId: string | null, db: Transaction = database) {
  return Boolean(userId) && isPlatformAdmin(db, userId!);
}

/** The office's ledger account, opened on first use. Locked when `lock` is set, so charges and grants apply one after the other. */
async function account(tx: Transaction, officeId: string, lock = false) {
  await tx.prepare(`INSERT INTO credit_account (office_id, balance) VALUES (?, 0) ON CONFLICT (office_id) DO NOTHING`).run(officeId);
  if (lock) await tx.prepare('SELECT 1 FROM credit_account WHERE office_id = ? FOR UPDATE').get(officeId);
}

type Entry = { officeId: string; kind: UsageEntryKind; amount: number; reference: string; userId?: string | null; actorUserId?: string | null; description?: string; billingOrigin?: BillingOrigin | null };

/** Applies one entry under the account's lock. Returns whether it was applied: a reference applies once. */
async function applyEntry(tx: Transaction, entry: Entry): Promise<boolean> {
  if (!Number.isSafeInteger(entry.amount) || entry.amount === 0) return false;
  const origin = await persistedBillingOrigin(tx, { officeId: entry.officeId, userId: entry.userId ?? null }, entry.billingOrigin?.id);
  const inserted = await tx.prepare(`INSERT INTO credit_entry (id, office_id, user_id, actor_user_id, kind, amount, balance_after, reference, description, conversation_id, billing_origin_id)
    SELECT ?, ?, ?, ?, ?, ?::bigint, balance + ?::bigint, ?, ?, ?, ? FROM credit_account WHERE office_id = ?
    ON CONFLICT (reference) DO NOTHING RETURNING balance_after::float8 AS "balanceAfter"`)
    .get<{ balanceAfter: number }>(randomUUID(), entry.officeId, entry.userId ?? null, entry.actorUserId ?? null, entry.kind,
      entry.amount, entry.amount, entry.reference, entry.description ?? null, origin?.conversationId ?? null, origin?.id ?? null, entry.officeId);
  if (!inserted) return false;
  await tx.prepare('UPDATE credit_account SET balance = ?::bigint, updated_at = CURRENT_TIMESTAMP WHERE office_id = ?').run(inserted.balanceAfter, entry.officeId);
  return true;
}

/** Adds (or, when negative, removes) usage or allowance once per reference. Used by payments, refunds and the admin. */
export async function postUsage(tx: Transaction, entry: Entry) {
  await account(tx, entry.officeId, true);
  return applyEntry(tx, entry);
}

export type UsageWindow = { kind: 'plan'; start: string; end: string } | { kind: 'trial'; start: null; end: null };

/** The paid month the office is in now, or the trial window when it is in none. */
export async function usageWindow(officeId: string, db: Transaction = database): Promise<UsageWindow> {
  const period = await db.prepare(`SELECT period_start AS start, period_end AS "end" FROM billing_checkout
    WHERE office_id = ? AND status = 'PAID' AND period_start IS NOT NULL AND period_start <= CURRENT_TIMESTAMP AND period_end > CURRENT_TIMESTAMP
    ORDER BY period_start DESC LIMIT 1`).get<{ start: string; end: string }>(officeId);
  return period ? { kind: 'plan', start: new Date(period.start).toISOString(), end: new Date(period.end).toISOString() } : { kind: 'trial', start: null, end: null };
}

/** Entries of the window: a paid month by its dates, the trial window as everything outside every paid month. */
function windowFilter(window: UsageWindow): { sql: string; params: string[] } {
  if (window.kind === 'plan') return { sql: 'e.created_at >= ?::timestamptz AND e.created_at < ?::timestamptz', params: [window.start, window.end] };
  return { sql: `NOT EXISTS (SELECT 1 FROM billing_checkout c WHERE c.office_id = e.office_id AND c.status = 'PAID' AND c.period_start IS NOT NULL
    AND e.created_at >= c.period_start AND e.created_at < c.period_end)`, params: [] };
}

export type UsageStatus = { window: UsageWindow; usedMicro: number; limitMicro: number; extraMicro: number };

/** What the window used and allows, in micro-USD. */
export async function usageStatus(officeId: string, db: Transaction = database): Promise<UsageStatus> {
  const [window, settings] = await Promise.all([usageWindow(officeId, db), usageSettings(db)]);
  const filter = windowFilter(window);
  const row = await db.prepare(`SELECT COALESCE(-sum(amount) FILTER (WHERE kind IN ('usage','ocr')), 0)::text AS used,
      COALESCE(sum(amount) FILTER (WHERE kind IN ('purchase','admin_grant','refund')), 0)::text AS extra
    FROM credit_entry e WHERE e.office_id = ? AND ${filter.sql}`).get<{ used: string; extra: string }>(officeId, ...filter.params);
  const usedMicro = Number(row!.used), extraMicro = Number(row!.extra);
  if (!Number.isSafeInteger(usedMicro) || !Number.isSafeInteger(extraMicro)) throw new ApiError(503, 'O uso está indisponível no momento.');
  const base = window.kind === 'plan' ? settings.planUsageMicro : settings.initialUsageMicro;
  return { window, usedMicro, extraMicro, limitMicro: Math.max(0, base + extraMicro) };
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

/** The refusal names when the limit comes back, or that the trial is over. */
function limitReached(window: UsageWindow) {
  return new UsageLimitError(window.kind === 'plan'
    ? `Você atingiu o limite de uso deste mês do plano. Ele renova em ${shortDate(window.end)}; para continuar antes, adicione uso extra em Plano.`
    : 'Você usou todo o uso inicial do Tensor Jud. Assine o plano em Plano para continuar usando a IA.');
}

/**
 * Refuses an AI call or an OCR page when the window's limit is used up. A call may still go a
 * little past the limit: it is charged what it really cost once it ends. `pending` is what the
 * caller already used and will only charge at the end, such as the pages a chat attachment has read.
 */
export async function assertUsage(officeId: string, userId: string | null, pending = 0) {
  if (await isUsageExempt(userId)) return;
  const status = await usageStatus(officeId);
  if (status.usedMicro + pending >= status.limitMicro) throw limitReached(status.window);
}

export type UsageCharge = { modelId: string; calls: CallUsage[]; webSearchCalls?: number };

/** Prices a model's usage and charges it to the office, inside the caller's transaction. */
export async function chargeUsage(tx: Transaction, owner: BillingOwner, usageId: string, charge: UsageCharge) {
  owner = await billingOwner(tx, owner);
  const price = await modelPrice(charge.modelId, tx);
  const costUsd = usageCostUsd(price, charge.calls, charge.webSearchCalls);
  const micro = microForUsd(costUsd);
  if (!micro || await isUsageExempt(owner.userId, tx)) return { costUsd, chargedMicro: 0 };
  await postUsage(tx, { officeId: owner.officeId, userId: owner.userId, billingOrigin: owner.billingOrigin, kind: 'usage', amount: -micro, reference: `usage:${usageId}` });
  return { costUsd, chargedMicro: micro };
}

/**
 * Charges one page about to be read by OCR, refusing it when the limit is used up. The reference is
 * the document and the page, so a retried extraction never pays for a page twice.
 */
export async function chargeOcrPage(owner: BillingOwner, documentId: string, page: string) {
  if (await isUsageExempt(owner.userId)) return;
  await withTransaction(async tx => {
    owner = await billingOwner(tx, owner);
    await account(tx, owner.officeId, true);
    const reference = `ocr:${documentId}:${page}`;
    if (await tx.prepare('SELECT 1 FROM credit_entry WHERE reference = ?').get(reference)) return;
    const status = await usageStatus(owner.officeId, tx);
    if (status.usedMicro >= status.limitMicro) throw limitReached(status.window);
    const { ocrPageMicro } = await usageSettings(tx);
    await applyEntry(tx, { officeId: owner.officeId, userId: owner.userId, billingOrigin: owner.billingOrigin, kind: 'ocr', amount: -ocrPageMicro, reference, description: 'OCR de uma página' });
  });
}

/**
 * Charges the pages a chat attachment was read by, in the transaction that records it. The chat
 * keeps no checkpoint of a page it paid for, so like usage it is charged after the work, once.
 */
export async function chargeOcrPages(tx: Transaction, owner: BillingOwner, attachmentId: string, pages: number) {
  if (!pages || await isUsageExempt(owner.userId, tx)) return;
  owner = await billingOwner(tx, owner);
  const { ocrPageMicro } = await usageSettings(tx);
  await postUsage(tx, { officeId: owner.officeId, userId: owner.userId, billingOrigin: owner.billingOrigin, kind: 'ocr', amount: -ocrPageMicro * pages,
    reference: `ocr:${attachmentId}`, description: `OCR de ${pages} página${pages === 1 ? '' : 's'}` });
}

/**
 * What a person sees: how much of the limit is used and when it renews, with no amounts. `used` is
 * a share of the limit, from 0 to 1 (a call may take it slightly past 1).
 */
export type UsageMeter = { kind: UsageWindow['kind']; used: number; renewsAt: string | null; exempt: boolean };

export async function usageMeter(officeId: string, userId: string): Promise<UsageMeter> {
  const [status, exempt] = await Promise.all([usageStatus(officeId), isUsageExempt(userId)]);
  const used = status.limitMicro > 0 ? status.usedMicro / status.limitMicro : 1;
  return { kind: status.window.kind, used: Math.max(0, used), renewsAt: status.window.end, exempt };
}

export type UsageEntryRow = { id: string; kind: UsageEntryKind; amount: number; description: string | null; createdAt: string; actorName: string | null };

/** The window and the latest entries in micro-USD, for the platform administrators. Usage entries name their task. */
export async function usageAdminOverview(officeId: string, limit = 20) {
  const status = await usageStatus(officeId);
  const entries = await database.prepare(`SELECT e.id, e.kind, e.amount::float8 AS amount,
      COALESCE(e.description, u.task) AS description, e.created_at AS "createdAt", a.name AS "actorName"
    FROM credit_entry e
    LEFT JOIN ai_usage u ON e.kind = 'usage' AND u.id = substring(e.reference FROM 7)
    LEFT JOIN "user" a ON a.id = e.actor_user_id
    WHERE e.office_id = ? ORDER BY e.created_at DESC, e.id LIMIT ?`).all<UsageEntryRow>(officeId, limit);
  for (const entry of entries) if (entry.kind === 'usage') entry.description = AI_TASK_DEFINITIONS[entry.description as AiTaskKey]?.label ?? 'Uso de IA';
  return { ...status, entries };
}
export type UsageAdminOverview = Awaited<ReturnType<typeof usageAdminOverview>>;

/** Extra usage a platform administrator adds by hand to the office's current window, with a reason, once per request id. */
export async function grantUsageByAdmin(actorId: string, officeId: string, input: { usd: number; reason: string; requestId: string }) {
  await assertPlatformAdmin(database, actorId);
  const micro = Math.round(input.usd * MICRO);
  if (!Number.isFinite(input.usd) || micro < 10_000 || input.usd > 1_000) throw new ApiError(400, 'Informe de US$ 0,01 a US$ 1.000.');
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(400, 'Informe o motivo.');
  return withTransaction(async tx => {
    if (!await tx.prepare('SELECT 1 FROM office WHERE id = ?').get(officeId)) throw new ApiError(404, 'Cliente não encontrado.');
    const applied = await postUsage(tx, { officeId, actorUserId: actorId, kind: 'admin_grant', amount: micro,
      reference: `admin:${input.requestId}`, description: reason.slice(0, 200) });
    if (applied) await tx.prepare('INSERT INTO platform_audit_log(id,actor_user_id,office_id,action,details_json) VALUES(?,?,?,?,?)')
      .run(randomUUID(), actorId, officeId, 'usage.granted', JSON.stringify({ usd: micro / MICRO, requestId: input.requestId }));
    return { applied };
  });
}
