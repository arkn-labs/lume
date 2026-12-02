import 'server-only';
import { database, type Database } from '@/lib/database';
import { officeSources } from '@/lib/audit';
import { auditActor, officeAuditLine, parseAuditCursor, parseSourceDocuments, type OfficeAuditSource } from '@/lib/audit-format';
export { parseSourceDocuments };
import { auditCategories, auditLine, type AuditCategory } from './catalog';
import { browserFamily, maskIp } from './request';
import { clientHref } from '@/lib/office-routes';

/*
 * Reading the office's activity (frente 5). The new trail and the five module logs are read side
 * by side, newest first, each branch limited to the page by its own index, until retention empties
 * the old ones. Every query is scoped by the office from the session; a resource filter reads only
 * the new trail, which is the only one that names resources.
 */

export const ACTIVITY_PAGE = 50;
const ZONE = 'America/Sao_Paulo';
const cursorAt = (column: string) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const legacyCategory: Record<OfficeAuditSource, AuditCategory> = {
  judicial: 'integracoes', collaboration: 'compartilhamento', google: 'integracoes', ads: 'integracoes', knowledge: 'lume',
};
const identifier = /^[A-Za-z0-9_-]{1,64}$/;
const day = /^\d{4}-\d{2}-\d{2}$/;

export type ActivityFilters = {
  category?: string | null;
  /** A person's id, `agent` for the Lume or `system` for the platform and its routines. */
  actor?: string | null;
  /** 7, 30 or 90; ignored when `from` is given. */
  days?: number | null;
  from?: string | null;
  to?: string | null;
  resource?: { kind: string; id: string } | null;
  cursor?: string | null;
  limit?: number;
};

export type ActivityEntry = {
  id: string; source: 'audit' | OfficeAuditSource; action: string; category: AuditCategory; sensitive: boolean;
  actorKind: string; actor: string; actorUserId: string | null; line: string; outcome: string; occurredAt: string;
  resource: { kind: string; id: string | null; label: string | null; caseId: string | null; href: string | null } | null;
  /** Vault documents a Lume search used as sources (frente 4): only id and name, never a passage. */
  sources: Array<{ id: string; name: string }>;
  ip: string | null; region: string | null; device: string | null; sessionId: string | null;
};

type Row = {
  source: string; id: string; action: string; category: string; sensitivity: string; actor_kind: string; actor_id: string | null;
  actor_name: string | null; target_name: string | null; resource_kind: string | null; resource_id: string | null; resource_label: string | null;
  case_id: string | null; subject: string | null; outcome: string; ip_address: string | null; region: string | null; user_agent: string | null;
  session_id: string | null; details: Record<string, unknown> | string | null; at: string | Date; cursor: string;
};

/** The filters as they arrive from a URL, checked one by one; anything malformed is ignored. */
export function parseActivityFilters(params: URLSearchParams): ActivityFilters {
  const category = params.get('categoria') ?? params.get('category');
  const actor = params.get('pessoa') ?? params.get('actor');
  const days = Number(params.get('dias') ?? params.get('days'));
  const from = params.get('de') ?? params.get('from'), to = params.get('ate') ?? params.get('to');
  const resourceKind = params.get('recurso_tipo') ?? params.get('resourceKind'), resourceId = params.get('recurso') ?? params.get('resource');
  return {
    category: category && (auditCategories as readonly string[]).includes(category) ? category : null,
    actor: actor && identifier.test(actor) ? actor : null,
    days: [7, 30, 90].includes(days) ? days : null,
    from: from && day.test(from) ? from : null,
    to: to && day.test(to) ? to : null,
    resource: resourceKind && resourceId && identifier.test(resourceKind) && identifier.test(resourceId) ? { kind: resourceKind, id: resourceId } : null,
    cursor: params.get('cursor'),
  };
}

function hrefFor(kind: string | null, id: string | null, caseId: string | null) {
  if (!kind || !id) return null;
  if (kind === 'document') return `/app/vault/files/${encodeURIComponent(id)}`;
  if (kind === 'case') return `/app/vault/cases/${encodeURIComponent(id)}`;
  if (kind === 'folder' && caseId) return `/app/vault/cases/${encodeURIComponent(caseId)}`;
  if (kind === 'client') return clientHref(id);
  return null;
}

/** Who acted, as the line starts: the person, the person through the Lume, or the platform. */
function actorName(kind: string, name: string | null) {
  if (kind === 'system') return 'Justisia';
  if (kind === 'user' || kind === 'worker') return auditActor(kind, name);
  const person = name ?? (kind === 'client' ? 'Cliente' : 'Pessoa removida');
  return kind === 'agent' ? `${person}, pela Justisia,` : person;
}

function period(filters: ActivityFilters, column: string, params: unknown[]) {
  const where: string[] = [];
  if (filters.from) { where.push(`${column} >= (?::date::timestamp AT TIME ZONE '${ZONE}')`); params.push(filters.from); }
  else if (filters.days) { where.push(`${column} > clock_timestamp() - (?::integer * INTERVAL '1 day')`); params.push(filters.days); }
  if (filters.to) { where.push(`${column} < ((?::date + 1)::timestamp AT TIME ZONE '${ZONE}')`); params.push(filters.to); }
  return where;
}

export async function listActivity(officeId: string, filters: ActivityFilters = {}, options: { fullIp?: boolean } = {}, db: Database = database) {
  const limit = Math.max(1, Math.min(filters.limit ?? ACTIVITY_PAGE, 500));
  const cursor = parseAuditCursor(filters.cursor);
  const params: unknown[] = [];
  const branches: string[] = [];

  // The new trail.
  {
    const where = ['a.office_id=?'];
    params.push(officeId);
    if (filters.category) { where.push('a.category=?'); params.push(filters.category); }
    if (filters.actor === 'agent' || filters.actor === 'system') { where.push('a.actor_kind=?'); params.push(filters.actor); }
    else if (filters.actor) { where.push('a.actor_user_id=?'); params.push(filters.actor); }
    if (filters.resource) { where.push('a.resource_kind=? AND a.resource_id=?'); params.push(filters.resource.kind, filters.resource.id); }
    where.push(...period(filters, 'a.occurred_at', params));
    if (cursor) { where.push('(a.occurred_at, a.id) < (?::timestamptz, ?)'); params.push(cursor.at, cursor.id); }
    params.push(limit + 1);
    branches.push(`(SELECT 'audit' AS source, a.id, a.action, a.category, a.sensitivity, a.actor_kind, a.actor_user_id AS actor_id, NULL AS target_id,
      a.resource_kind, a.resource_id, a.resource_label, a.case_id, NULL AS subject, a.outcome, a.ip_address, a.region, a.user_agent, a.session_id,
      a.details, a.occurred_at AS at FROM office_audit_event a WHERE ${where.join(' AND ')} ORDER BY a.occurred_at DESC, a.id DESC LIMIT ?)`);
  }

  // The module logs, until retention empties them. They name no resource and keep no address.
  if (!filters.resource) {
    for (const source of Object.keys(officeSources) as OfficeAuditSource[]) {
      const category = legacyCategory[source];
      if (filters.category && filters.category !== category) continue;
      const where: string[] = [];
      params.push(officeId);
      if (filters.actor === 'agent') where.push("l.actor_kind='agent'");
      else if (filters.actor === 'system') where.push("l.actor_kind='worker'");
      else if (filters.actor) { where.push("l.actor_id=? AND l.actor_kind='user'"); params.push(filters.actor); }
      where.push(...period(filters, 'l.created_at', params));
      if (cursor) { where.push('(l.created_at, l.id) < (?::timestamptz, ?)'); params.push(cursor.at, cursor.id); }
      params.push(limit + 1);
      branches.push(`(SELECT l.source, l.id, l.action, '${category}' AS category, 'normal' AS sensitivity, l.actor_kind, l.actor_id, l.target_id,
        NULL AS resource_kind, NULL AS resource_id, NULL AS resource_label, NULL AS case_id, l.subject, l.outcome, NULL AS ip_address, NULL AS region,
        NULL AS user_agent, NULL AS session_id, NULL::jsonb AS details, l.created_at AS at
        FROM (${officeSources[source]}) l ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY l.created_at DESC, l.id DESC LIMIT ?)`);
    }
  }

  params.push(limit + 1);
  const rows = await db.prepare(`SELECT e.*, actor.name AS actor_name, target.name AS target_name, ${cursorAt('e.at')} AS cursor
    FROM (${branches.join(' UNION ALL ')}) e
    LEFT JOIN "user" actor ON actor.id=e.actor_id LEFT JOIN "user" target ON target.id=e.target_id
    ORDER BY e.at DESC, e.id DESC LIMIT ?`).all<Row>(...params);

  const last = rows.length > limit ? rows[limit - 1] : null;
  const entries = rows.slice(0, limit).map(row => toEntry(row, options.fullIp ?? false));
  // Frente 4: a search line names the vault documents it used, fetched by id for this page only.
  const searches = entries.filter(entry => entry.source === 'knowledge');
  if (searches.length) {
    const found = await db.prepare(`SELECT id, source_documents FROM knowledge_retrieval_audit WHERE office_id=? AND id IN (${searches.map(() => '?').join(',')})`)
      .all<{ id: string; source_documents: unknown }>(officeId, ...searches.map(entry => entry.id)).catch(() => []);
    const byId = new Map(found.map(row => [row.id, parseSourceDocuments(row.source_documents)]));
    for (const entry of searches) entry.sources = byId.get(entry.id) ?? [];
  }
  return { entries, next: last ? `${last.cursor}_${last.id}` : null };
}

function toEntry(row: Row, fullIp: boolean): ActivityEntry {
  const details = typeof row.details === 'string' ? JSON.parse(row.details) as Record<string, unknown> : row.details ?? {};
  const legacy = row.source !== 'audit';
  const line = legacy
    ? officeAuditLine({ source: row.source as OfficeAuditSource, action: row.action, subject: row.subject, targetName: row.target_name })
    : auditLine(row.action, row.resource_label, details);
  return {
    id: row.id, source: row.source as ActivityEntry['source'], action: row.action, category: row.category as AuditCategory,
    sensitive: row.sensitivity === 'sensivel', actorKind: row.actor_kind, actor: actorName(row.actor_kind, row.actor_name), actorUserId: row.actor_id,
    line, outcome: row.outcome, occurredAt: new Date(row.at).toISOString(),
    resource: row.resource_kind ? { kind: row.resource_kind, id: row.resource_id, label: row.resource_label, caseId: row.case_id,
      href: hrefFor(row.resource_kind, row.resource_id, row.case_id) } : null,
    sources: [],
    ip: fullIp ? row.ip_address : maskIp(row.ip_address), region: row.region,
    device: row.user_agent ? browserFamily(row.user_agent) : null, sessionId: row.session_id,
  };
}

/** The last seven days at a glance: one pass over the period, read through the category index. */
export async function activitySummary(officeId: string, db: Database = database) {
  const row = await db.prepare(`SELECT
      count(*) FILTER (WHERE action='auth.sign_in')::int AS "signIns",
      count(*) FILTER (WHERE action='auth.sign_in_failed')::int AS "failures",
      count(DISTINCT device_id) FILTER (WHERE action IN ('auth.sign_in','auth.account_created'))::int AS devices,
      count(*) FILTER (WHERE action IN ('vault.document_downloaded','vault.document_link','artifact.exported','office.exported','audit.exported'))::int AS downloads,
      count(*) FILTER (WHERE category='lume')::int AS "agentActions",
      count(*) FILTER (WHERE sensitivity='sensivel')::int AS sensitive
    FROM office_audit_event WHERE office_id=? AND occurred_at > clock_timestamp() - INTERVAL '7 days'`)
    .get<{ signIns: number; failures: number; devices: number; downloads: number; agentActions: number; sensitive: number }>(officeId);
  // Every day of the week shows, the empty ones too, by the office's calendar.
  const daily = await db.prepare(`SELECT to_char(d,'YYYY-MM-DD') AS day, count(e.id)::int AS count
    FROM generate_series((clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date - 6, (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date, INTERVAL '1 day') d
    LEFT JOIN office_audit_event e ON e.office_id=? AND (e.occurred_at AT TIME ZONE 'America/Sao_Paulo')::date = d::date
    GROUP BY d ORDER BY d`).all<{ day: string; count: number }>(officeId);
  return { ...(row ?? { signIns: 0, failures: 0, devices: 0, downloads: 0, agentActions: 0, sensitive: 0 }), daily };
}

/** The people the trail names in the last 90 days, plus the office's owner, for the Pessoa filter. */
export async function activityPeople(officeId: string, db: Database = database) {
  return db.prepare(`SELECT u.id, u.name, CASE WHEN m.user_id IS NOT NULL THEN 'owner' ELSE p.kind END AS kind FROM (
      SELECT actor_user_id AS id, max(CASE actor_kind WHEN 'client' THEN 'client' ELSE 'associate' END) AS kind FROM office_audit_event
        WHERE office_id=? AND actor_user_id IS NOT NULL AND actor_kind IN ('owner','associate','client','agent') AND occurred_at > clock_timestamp() - INTERVAL '90 days'
        GROUP BY actor_user_id
      UNION SELECT user_id, 'owner' FROM office_member WHERE office_id=?
    ) p JOIN "user" u ON u.id=p.id LEFT JOIN office_member m ON m.office_id=? AND m.user_id=p.id
    ORDER BY (m.user_id IS NULL), u.name LIMIT 50`).all<{ id: string; name: string; kind: string }>(officeId, officeId, officeId)
    .then(rows => [...new Map(rows.map(row => [row.id, row])).values()]);
}
