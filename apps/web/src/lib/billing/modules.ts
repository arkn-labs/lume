import 'server-only';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../api-error';
import { database, withTransaction, type Transaction } from '../database';
import { assertPlatformAdmin, isPlatformAdmin } from '../platform-core';
import { appNavigation, extraModuleSlugs, historicalModuleLabels, isExtraModule, type ExtraModule } from '../navigation';
import type { Capability } from '../capabilities/contracts';

/*
 * Extra modules: the modules sold apart from the plan. An office opens one during a month it bought,
 * while its plan is paid, or during a period a platform administrator granted, plan or not. Platform
 * administrators have automatic access to every extra module, just as they are exempt from the plan.
 * Every other module comes with the plan. Locked modules keep their data; they only stop opening,
 * and the office's API, the agent's tools and the module's pages all refuse them from here.
 */

export type ModuleAccess = {
  module: ExtraModule;
  label: string;
  open: boolean;
  /** When the period that opens the module ends; a bought one past an unpaid plan is still shown. */
  until: string | null;
  source: 'purchase' | 'grant' | null;
  /** A bought month that does not count because the plan is not paid. */
  waitingPlan: boolean;
};

const labels = Object.fromEntries(appNavigation.map(item => [item.slug, item.label])) as Record<ExtraModule, string>;
/** A module's name, also for one no longer sold whose old records remain (`historicalModuleLabels`). */
export const moduleLabel = (module: string) => (labels as Record<string, string>)[module] ?? historicalModuleLabels[module] ?? module;

/** Each extra module's access, in the navigation's order. */
export async function moduleAccess(officeId: string, db: Transaction = database, userId: string | null = null): Promise<ModuleAccess[]> {
  const [rows, plan, exempt] = await Promise.all([
    db.prepare(`
      SELECT module, source, max(ends_at) AS until FROM office_module_access
      WHERE office_id = ? AND revoked_at IS NULL AND ends_at > CURRENT_TIMESTAMP
        AND (source = 'purchase' OR starts_at <= CURRENT_TIMESTAMP)
      GROUP BY module, source
    `).all<{ module: string; source: 'purchase' | 'grant'; until: string }>(officeId),
    db.prepare('SELECT paid_until > CURRENT_TIMESTAMP AS active FROM office_billing WHERE office_id = ?').get<{ active: boolean | null }>(officeId),
    userId ? isPlatformAdmin(db, userId) : Promise.resolve(false),
  ]);
  const planActive = Boolean(plan?.active);
  return extraModuleSlugs.map(module => {
    const grant = rows.find(row => row.module === module && row.source === 'grant')?.until ?? null;
    const purchase = rows.find(row => row.module === module && row.source === 'purchase')?.until ?? null;
    const counted = [grant, planActive ? purchase : null].filter((value): value is string => Boolean(value));
    const until = counted.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
    return {
      module, label: labels[module], open: exempt || Boolean(until), until: until ?? purchase,
      source: until ? (until === grant ? 'grant' : 'purchase') : purchase ? 'purchase' : null,
      waitingPlan: Boolean(purchase) && !planActive,
    };
  });
}

/** The extra modules the office cannot open now. */
export async function lockedModules(officeId: string, db: Transaction = database, userId: string | null = null): Promise<ExtraModule[]> {
  return (await moduleAccess(officeId, db, userId)).filter(item => !item.open).map(item => item.module);
}

export class ModuleLockedError extends ApiError {
  constructor(public module: ExtraModule) {
    super(403, `${labels[module]} é um módulo extra. Contrate um mês em Plano para usá-lo.`);
    this.name = 'ModuleLockedError';
  }
}

export async function assertModuleOpen(officeId: string, module: ExtraModule, db: Transaction = database, userId: string | null = null) {
  if (await lockedModules(officeId, db, userId).then(locked => locked.includes(module))) throw new ModuleLockedError(module);
}

/** The extra module each capability group belongs to. Research is not released, so it is not sold yet. */
export const capabilityModules: Partial<Record<Capability['module'], ExtraModule>> = {
  judicial: 'publications', calc: 'calc',
};

/** The office API routes that belong to an extra module. */
const apiPrefixes: [string, ExtraModule][] = [
  ['/api/judicial', 'publications'], ['/api/calc', 'calc'],
  ['/api/petition-models', 'petition-models'], ['/api/dataset-review', 'dataset-review'], ['/api/ads', 'ads'],
];
export function moduleOfApiPath(pathname: string): ExtraModule | null {
  return apiPrefixes.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.[1] ?? null;
}

export type ModulePrice = { module: ExtraModule; label: string; priceCents: number };

export async function modulePrices(db: Transaction = database): Promise<ModulePrice[]> {
  const rows = await db.prepare('SELECT module, price_cents AS "priceCents" FROM module_price').all<{ module: string; priceCents: number }>();
  return extraModuleSlugs.flatMap(module => {
    const row = rows.find(item => item.module === module);
    return row ? [{ module, label: labels[module], priceCents: row.priceCents }] : [];
  });
}

/** A platform administrator sets what a month of a module costs; checkouts already opened keep their price. */
export async function setModulePrice(actorId: string, module: string, priceCents: number) {
  await assertPlatformAdmin(database, actorId);
  if (!isExtraModule(module)) throw new ApiError(400, 'Módulo desconhecido.');
  if (!Number.isInteger(priceCents) || priceCents < 100 || priceCents > 10_000_000) throw new ApiError(400, 'Informe um preço de R$ 1,00 a R$ 100.000,00.');
  return withTransaction(async tx => {
    const before = await tx.prepare('SELECT price_cents AS "priceCents" FROM module_price WHERE module = ? FOR UPDATE').get<{ priceCents: number }>(module);
    if (!before) throw new ApiError(404, 'Módulo desconhecido.');
    await tx.prepare('UPDATE module_price SET price_cents = ?, updated_at = CURRENT_TIMESTAMP WHERE module = ?').run(priceCents, module);
    await tx.prepare('INSERT INTO platform_audit_log(id,actor_user_id,office_id,action,details_json) VALUES(?,?,NULL,?,?)')
      .run(randomUUID(), actorId, 'module.price_changed', JSON.stringify({ module, from: before.priceCents, to: priceCents }));
    return { module, priceCents };
  });
}

export type ModuleGrantRow = {
  /** A module no longer sold (see `historicalModuleLabels`) may still appear in old periods. */
  id: string; module: ExtraModule | (string & {}); source: 'purchase' | 'grant'; startsAt: string; endsAt: string;
  revokedAt: string | null; reason: string | null; actorName: string | null;
};

/** The office's module periods for the platform administrator, newest first. */
export async function moduleHistory(officeId: string, limit = 20, db: Transaction = database): Promise<ModuleGrantRow[]> {
  return db.prepare(`
    SELECT a.id, a.module, a.source, a.starts_at AS "startsAt", a.ends_at AS "endsAt", a.revoked_at AS "revokedAt", a.reason, u.name AS "actorName"
    FROM office_module_access a LEFT JOIN "user" u ON u.id = a.actor_user_id
    WHERE a.office_id = ? ORDER BY a.created_at DESC LIMIT ?
  `).all<ModuleGrantRow>(officeId, limit);
}

/** A platform administrator opens a module for an office until a date, with a reason, once per request id. */
export async function grantModule(actorId: string, officeId: string, input: { module: string; until: string; reason: string; requestId: string }) {
  await assertPlatformAdmin(database, actorId);
  const { module } = input;
  if (!isExtraModule(module)) throw new ApiError(400, 'Módulo desconhecido.');
  const until = new Date(input.until);
  if (Number.isNaN(until.getTime()) || until.getTime() <= Date.now() || until.getTime() > Date.now() + 366 * 86_400_000) throw new ApiError(400, 'Escolha uma data entre amanhã e um ano.');
  const reason = input.reason.trim();
  if (!reason) throw new ApiError(400, 'Informe o motivo.');
  return withTransaction(async tx => {
    if (!await tx.prepare('SELECT 1 FROM office WHERE id = ?').get(officeId)) throw new ApiError(404, 'Cliente não encontrado.');
    const applied = (await tx.prepare(`INSERT INTO office_module_access(id,office_id,module,source,actor_user_id,reason,starts_at,ends_at)
      VALUES(?,?,?,'grant',?,?,CURRENT_TIMESTAMP,?) ON CONFLICT (id) DO NOTHING`).run(input.requestId, officeId, module, actorId, reason.slice(0, 200), until.toISOString())).changes > 0;
    if (applied) await tx.prepare('INSERT INTO platform_audit_log(id,actor_user_id,office_id,action,details_json) VALUES(?,?,?,?,?)')
      .run(randomUUID(), actorId, officeId, 'module.granted', JSON.stringify({ module, until: until.toISOString(), requestId: input.requestId }));
    return { applied };
  });
}

/** Ends a grant early. Bought months are ended only by refunding their payment. */
export async function revokeModuleGrant(actorId: string, officeId: string, grantId: string) {
  await assertPlatformAdmin(database, actorId);
  return withTransaction(async tx => {
    const row = await tx.prepare(`UPDATE office_module_access SET revoked_at = CURRENT_TIMESTAMP
      WHERE id = ? AND office_id = ? AND source = 'grant' AND revoked_at IS NULL AND ends_at > CURRENT_TIMESTAMP RETURNING module`).get<{ module: string }>(grantId, officeId);
    if (!row) throw new ApiError(404, 'Cortesia não encontrada ou já encerrada.');
    await tx.prepare('INSERT INTO platform_audit_log(id,actor_user_id,office_id,action,details_json) VALUES(?,?,?,?,?)')
      .run(randomUUID(), actorId, officeId, 'module.revoked', JSON.stringify({ module: row.module, grantId }));
    return { revoked: true };
  });
}
