import { database } from '@/lib/database';
import { apiError, apiWorkspace } from '@/lib/workspace-api';
import { auditCategoryLabels } from '@/lib/office-audit/catalog';
import { listActivity, parseActivityFilters, type ActivityEntry } from '@/lib/office-audit/query';
import { recordAudit } from '@/lib/office-audit/record';
import { auditRequestFrom } from '@/lib/office-audit/request';

export const runtime = 'nodejs';

const MAX_DAYS = 90;
const MAX_ROWS = 20_000;
const header = ['data_hora_utc', 'categoria', 'quem', 'o_que', 'resultado', 'recurso', 'ip', 'regiao', 'dispositivo', 'sessao', 'acao'];

/** A spreadsheet cell: quoted, and never read as a formula (OWASP CSV injection). */
function cell(value: string | null) {
  const text = value ?? '';
  const safe = /^\s*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}
const line = (entry: ActivityEntry) => [entry.occurredAt, auditCategoryLabels[entry.category], entry.actor, entry.line, entry.outcome,
  entry.resource?.label ?? entry.resource?.id ?? (entry.sources.length ? entry.sources.map(source => source.name).join('; ') : null), entry.ip, entry.region, entry.device, entry.sessionId, entry.action].map(cell).join(',');

/**
 * The filtered activity as CSV, up to 90 days at a time, with full addresses: it is the office's
 * own trail. The export is itself an event, written before the file is built.
 */
export async function GET(request: Request) {
  try {
    const { office, user, session } = await apiWorkspace(request);
    const filters = parseActivityFilters(new URL(request.url).searchParams);
    const days = filters.from ? null : Math.min(filters.days ?? 30, MAX_DAYS);
    if (filters.from) {
      const span = (Date.parse(filters.to ?? new Date().toISOString().slice(0, 10)) - Date.parse(filters.from)) / 86_400_000;
      if (span > MAX_DAYS) return Response.json({ error: 'Exporte no máximo 90 dias por vez.' }, { status: 400 });
    }
    const rows: string[] = [header.join(',')];
    let cursor: string | null = null;
    do {
      const page = await listActivity(office.officeId, { ...filters, days, cursor, limit: 500 }, { fullIp: true });
      rows.push(...page.entries.map(line));
      cursor = page.next;
    } while (cursor && rows.length <= MAX_ROWS);
    await recordAudit(database, { officeId: office.officeId, action: 'audit.exported', actorKind: 'owner', actorUserId: user.id, sessionId: session.id ?? null,
      details: { ...(days ? { days } : {}), rows: rows.length - 1 }, request: auditRequestFrom(request.headers) });
    const day = new Date().toISOString().slice(0, 10);
    // The BOM makes spreadsheet apps read the accents as UTF-8.
    return new Response(`﻿${rows.join('\r\n')}\r\n`, { headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="tensor-jud-atividade-${day}.csv"`,
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    } });
  } catch (error) { return apiError(error); }
}
