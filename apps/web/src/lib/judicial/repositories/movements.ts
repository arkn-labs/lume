import 'server-only';
import { randomUUID } from 'node:crypto';
import { database, withTransaction, type Transaction } from '@/lib/database';
import {
  ConnectorError,
  type CaseLawyer,
  type ConnectorResult,
  type InstallationRef,
  type NormalizedCase,
} from '../contracts';
import type { PublicationParty } from '../oab-contracts';
import { alertDedupeKey, movementFingerprint } from '../normalization/fingerprint';
import { courtTimeZone, nowIso, resolveEventInstant, utcToZonedTime } from '../normalization/dates';
import { persistSnapshot } from './evidence';

/**
 * Persistence of a proceeding looked up by number: its cover and its movements. Like the
 * publication path, one collection lands atomically — the stored original, the cover, the
 * movements and the event that announces them commit together or not at all.
 *
 * The record of a proceeding is one per office, installation and number. Two cases of the same
 * office linked to the same proceeding read the same movements; nothing is stored twice.
 */

/** Deliberate re-read of the previous days: a court may register a movement late. */
const SINCE_OVERLAP_DAYS = 2;
const SUMMARY_TEXT_LIMIT = 200;

export type IngestCaseInput = {
  officeId: string;
  installation: InstallationRef;
  /** The confirmed link this collection was run for. The alert and the audience come from it. */
  linkId: string;
  jobId: string | null;
  result: ConnectorResult<NormalizedCase>;
  /** `dataReferencia` the query was made with, kept beside the snapshot. Null for a full read. */
  since: string | null;
};

export type IngestCaseOutcome = {
  snapshotIds: string[];
  recordId: string;
  inserted: number;
  /** Already stored under the same fingerprint. The overlap and every retry land here. */
  duplicates: number;
  alerts: number;
  /** True for the first collection of the proceeding: what it brought is history, not news. */
  historical: boolean;
  /** Newest movement this collection saw, as a UTC instant. Null when it saw none. */
  newestEventAt: string | null;
};

function oneLine(value: string, limit: number): string {
  const collapsed = value.replace(/\s+/g, ' ').trim();
  return collapsed.length > limit ? `${collapsed.slice(0, limit).trimEnd()}…` : collapsed;
}

/**
 * One pt-BR line for the inbox per collection, however many movements it found: the count and
 * the latest one. A proceeding that moves five times in a morning is one item to read, not five.
 */
function summarize(installation: InstallationRef, count: number, latestText: string): string {
  const text = oneLine(latestText, SUMMARY_TEXT_LIMIT);
  return count === 1
    ? `Movimentação nova em ${installation.courtName}: ${text}`
    : `${count} movimentações novas em ${installation.courtName}. A mais recente: ${text}`;
}

export async function ingestCase(input: IngestCaseInput, db: Transaction = database): Promise<IngestCaseOutcome> {
  if (db === database) return withTransaction((tx) => ingestCase(input, tx));

  const item = input.result.items[0];
  if (!item || input.result.items.length !== 1) {
    throw new ConnectorError('schema_changed', 'A consulta de processo deve devolver exatamente um processo.');
  }
  const cnjNumber = item.identity.cnjNumber;
  if (!cnjNumber) throw new ConnectorError('unsupported', 'A capa do processo veio sem número CNJ.');

  // Every instant is resolved before anything is written. A court's local time with no known
  // zone is refused outright: stored as UTC it would be wrong by hours and look right.
  const courtZone = courtTimeZone(input.installation.courtCode);
  const movements = item.movements.map((movement) => {
    const instant = resolveEventInstant(movement.eventAt, movement.eventTimezone, courtZone);
    if (!instant) {
      throw new ConnectorError(
        'unsupported',
        `O fuso horário de ${input.installation.courtName} não está mapeado; os andamentos não foram gravados para não registrar horários errados.`,
      );
    }
    return { movement, instant, fingerprint: movementFingerprint(movement).value };
  });
  const filedAt = item.filedAt ? resolveEventInstant(item.filedAt, null, courtZone)?.utc ?? null : null;

  const snapshotIds: string[] = [];
  for (const raw of input.result.rawPayloads) {
    snapshotIds.push(await persistSnapshot({
      officeId: input.officeId,
      installationId: input.installation.id,
      jobId: input.jobId,
      operation: input.result.source.operation,
      contentType: raw.contentType,
      body: raw.body,
      parserVersion: input.result.source.parserVersion,
      requestSummary: { since: input.since, pagesFetched: input.result.coverage.pagesFetched },
      collectedAt: input.result.source.collectedAt,
      visibility: input.installation.authKind === 'none' ? 'public' : 'restricted',
      usageConditions: input.installation.permissions,
    }, db));
  }
  const snapshotId = snapshotIds[0];
  if (!snapshotId) throw new Error('Processo sem snapshot de origem; a coleta não pode ser gravada.');

  // Locked so two collections of the same proceeding cannot both believe they are the first.
  const prior = await db.prepare(`
    SELECT id, collected_at FROM judicial_source_record
    WHERE office_id = ? AND installation_id = ? AND source_record_id = ? FOR UPDATE
  `).get(input.officeId, input.installation.id, item.sourceRecordId) as { id: string; collected_at: string | null } | undefined;
  const historical = !prior?.collected_at;

  const record = await db.prepare(`
    INSERT INTO judicial_source_record (
      id, office_id, installation_id, link_id, source_record_id, record_kind,
      cnj_number, native_number, title, source_updated_at,
      class_code, subject_codes, organ_name, filed_at, secrecy_level, claim_value,
      parties, lawyers, court_timezone, collected_at
    ) VALUES (?, ?, ?, ?, ?, 'case', ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(office_id, installation_id, source_record_id) DO UPDATE SET
      last_seen_at = CURRENT_TIMESTAMP,
      link_id = COALESCE(judicial_source_record.link_id, excluded.link_id),
      cnj_number = excluded.cnj_number,
      title = excluded.title,
      source_updated_at = COALESCE(excluded.source_updated_at, judicial_source_record.source_updated_at),
      class_code = excluded.class_code,
      subject_codes = excluded.subject_codes,
      organ_name = excluded.organ_name,
      filed_at = excluded.filed_at,
      secrecy_level = excluded.secrecy_level,
      claim_value = excluded.claim_value,
      parties = excluded.parties,
      lawyers = excluded.lawyers,
      court_timezone = excluded.court_timezone,
      collected_at = excluded.collected_at
    RETURNING id
  `).get(
    randomUUID(), input.officeId, input.installation.id, input.linkId, item.sourceRecordId,
    cnjNumber, item.title, item.sourceUpdatedAt,
    item.classCode, JSON.stringify(item.subjectCodes), item.organName ?? null, filedAt,
    item.secrecyLevel ?? null, item.claimValue ?? null,
    JSON.stringify(item.parties ?? []), JSON.stringify(item.lawyers ?? []),
    courtZone, input.result.source.collectedAt,
  ) as { id: string };
  const recordId = record.id;

  for (const id of snapshotIds) {
    await db.prepare('UPDATE judicial_snapshot SET record_id = COALESCE(record_id, ?) WHERE id = ? AND office_id = ?')
      .run(recordId, id, input.officeId);
  }

  const outcome: IngestCaseOutcome = {
    snapshotIds, recordId, inserted: 0, duplicates: 0, alerts: 0, historical, newestEventAt: null,
  };
  let latest: { id: string; utc: string; text: string } | null = null;

  for (const { movement, instant, fingerprint } of movements) {
    if (!outcome.newestEventAt || instant.utc > outcome.newestEventAt) outcome.newestEventAt = instant.utc;
    const id = randomUUID();
    const result = await db.prepare(`
      INSERT INTO judicial_movement (
        id, office_id, record_id, snapshot_id, source_movement_id, source_code, source_text,
        tpu_code, tpu_source, event_at, event_precision, event_timezone, fingerprint,
        linked_document_ids, secrecy_level
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(office_id, record_id, fingerprint) DO NOTHING
    `).run(
      id, input.officeId, recordId, snapshotId, movement.sourceMovementId, movement.sourceCode, movement.sourceText,
      movement.tpuCode, movement.tpuSource, instant.utc, movement.eventPrecision, instant.zone, fingerprint,
      movement.linkedDocumentIds?.length ? JSON.stringify(movement.linkedDocumentIds) : null,
      movement.secrecyLevel ?? null,
    );
    if (!result.changes) { outcome.duplicates += 1; continue; }
    outcome.inserted += 1;
    // The source lists movements oldest first, so on a tie the later one wins.
    if (!latest || instant.utc >= latest.utc) latest = { id, utc: instant.utc, text: movement.sourceText };
  }

  // The first collection brings the whole history of the proceeding. Announcing it would be
  // hundreds of "new" movements that happened months ago; it is stored and read, not announced.
  if (historical || !latest) return outcome;

  const caseId = (await db.prepare('SELECT case_id FROM judicial_case_link WHERE id = ? AND office_id = ?')
    .get(input.linkId, input.officeId) as { case_id: string } | undefined)?.case_id ?? null;
  const followers = caseId ? await db.prepare(`SELECT f.user_id FROM notification_follow f
    JOIN office_member m ON m.office_id=f.office_id AND m.user_id=f.user_id
    WHERE f.office_id=? AND f.case_id=? AND f.ended_at IS NULL`)
    .all<{ user_id: string }>(input.officeId, caseId) : [];
  const recipients = JSON.stringify(followers.map((follower) => follower.user_id));

  const alertId = randomUUID();
  // Keyed by the latest new movement: a movement is inserted once, so it can announce only once.
  const dedupe = alertDedupeKey('new_movement', 'movement', latest.id);
  const alert = await db.prepare(`
    INSERT INTO judicial_alert (id, office_id, link_id, event_kind, subject_kind, subject_id, summary, dedupe_key)
    VALUES (?, ?, ?, 'new_movement', 'movement', ?, ?, ?)
    ON CONFLICT(office_id, dedupe_key) DO NOTHING
  `).run(alertId, input.officeId, input.linkId, latest.id, summarize(input.installation, outcome.inserted, latest.text), dedupe);
  if (!alert.changes) return outcome;
  outcome.alerts = 1;

  const now = nowIso();
  await db.prepare(`INSERT INTO notification_event(
      id,office_id,event_type,payload_version,source_kind,source_id,source_version,actor_user_id,
      intended_recipients_json,data_json,dedupe_key,historical,push_eligible,created_at,expires_at
    ) SELECT ?,?,'judicial.movement.new',1,'judicial_alert',?,1,NULL,?,?,?,0,1,?,? WHERE json_array_length(?)>0
      ON CONFLICT(office_id,dedupe_key) DO NOTHING`).run(
    randomUUID(), input.officeId, alertId, recipients,
    JSON.stringify({ caseId, movementCount: outcome.inserted }),
    `notification:${dedupe}`, now, new Date(Date.parse(now) + 24 * 60 * 60 * 1000).toISOString(), recipients,
  );

  return outcome;
}

/**
 * `since` for the next lookup of a proceeding: the newest stored movement, moved back by the
 * overlap, in the court's local time as the source expects it. Null means "ask for everything",
 * which is the answer for a proceeding never collected and for a court with no mapped zone.
 *
 * Read from what is stored at the moment the job runs rather than carried in the job, because a
 * job reused under its idempotency key keeps the request it was first queued with.
 */
export async function caseCollectionSince(officeId: string, installation: InstallationRef, cnjNumber: string): Promise<string | null> {
  const row = await database.prepare(`
    SELECT r.collected_at,
           (SELECT max(m.event_at) FROM judicial_movement m WHERE m.office_id = r.office_id AND m.record_id = r.id) AS newest
    FROM judicial_source_record r
    WHERE r.office_id = ? AND r.installation_id = ? AND r.source_record_id = ? AND r.record_kind = 'case'
  `).get(officeId, installation.id, cnjNumber) as { collected_at: string | null; newest: string | null } | undefined;
  if (!row?.collected_at) return null;

  const zone = courtTimeZone(installation.courtCode);
  const reference = Date.parse(row.newest ?? row.collected_at);
  if (!zone || Number.isNaN(reference)) return null;
  return utcToZonedTime(reference - SINCE_OVERLAP_DAYS * 86_400_000, zone);
}

/** When the proceeding's cover was last collected for this office, in epoch ms; null before the first. */
export async function caseCollectedAt(officeId: string, installationId: string, cnjNumber: string): Promise<number | null> {
  const row = await database.prepare(`
    SELECT collected_at FROM judicial_source_record
    WHERE office_id = ? AND installation_id = ? AND source_record_id = ? AND record_kind = 'case'
  `).get(officeId, installationId, cnjNumber) as { collected_at: string | null } | undefined;
  const at = row?.collected_at ? Date.parse(row.collected_at) : NaN;
  return Number.isNaN(at) ? null : at;
}

export type MovementRow = {
  id: string;
  linkId: string;
  eventAt: string;
  eventPrecision: 'date' | 'minute' | 'second';
  eventTimezone: string | null;
  text: string;
  tpuCode: string | null;
  sourceCode: string | null;
  hasLinkedDocuments: boolean;
  ingestedAt: string;
};

/**
 * Movements of the given links, newest first. The office scopes every table in the join, and a
 * link reaches its movements through the proceeding's number on the link's own installation.
 * `cursor` is the id of the last movement of the previous page.
 */
export async function listMovements(
  officeId: string,
  filter: { linkIds: string[]; limit?: number; cursor?: string },
): Promise<MovementRow[]> {
  if (filter.linkIds.length === 0) return [];
  const clauses = ['m.office_id = ?', `l.id IN (${filter.linkIds.map(() => '?').join(', ')})`];
  const params: (string | number)[] = [officeId, ...filter.linkIds];
  if (filter.cursor) {
    clauses.push(`(m.event_at, m.id) < (
      SELECT cursor_movement.event_at, cursor_movement.id
      FROM judicial_movement cursor_movement
      WHERE cursor_movement.id = ? AND cursor_movement.office_id = ?
    )`);
    params.push(filter.cursor, officeId);
  }
  // Callers may request one extra row to determine whether a bounded page has a continuation.
  const limit = Math.max(1, Math.min(filter.limit ?? 50, 101));
  const rows = await database.prepare(`
    SELECT m.id, l.id AS link_id, m.event_at, m.event_precision, m.event_timezone, m.source_text,
           m.tpu_code, m.source_code, m.linked_document_ids, m.ingested_at
    FROM judicial_movement m
    JOIN judicial_source_record r ON r.id = m.record_id AND r.office_id = m.office_id AND r.record_kind = 'case'
    JOIN judicial_case_link l ON l.office_id = r.office_id AND l.installation_id = r.installation_id
      AND l.cnj_number = r.cnj_number
    WHERE ${clauses.join(' AND ')}
    ORDER BY m.event_at DESC, m.id DESC LIMIT ?
  `).all(...params, limit) as Array<{
    id: string; link_id: string; event_at: string; event_precision: string; event_timezone: string | null;
    source_text: string; tpu_code: string | null; source_code: string | null;
    linked_document_ids: string | null; ingested_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    linkId: row.link_id,
    eventAt: row.event_at,
    eventPrecision: row.event_precision as MovementRow['eventPrecision'],
    eventTimezone: row.event_timezone,
    text: row.source_text,
    tpuCode: row.tpu_code,
    sourceCode: row.source_code,
    hasLinkedDocuments: row.linked_document_ids !== null,
    ingestedAt: row.ingested_at,
  }));
}

export type CaseCover = {
  linkId: string;
  /** Whether the installation cleared its content for a model. Read by the agent paths only. */
  aiPermitted: boolean;
  title: string | null;
  organName: string | null;
  classCode: string | null;
  subjectCodes: string[];
  filedAt: string | null;
  courtTimezone: string | null;
  parties: PublicationParty[];
  lawyers: CaseLawyer[];
  secrecyLevel: number | null;
  claimValue: number | null;
  lastCollectedAt: string | null;
};

function jsonArray<T>(value: string | null): T[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed as T[] : [];
  } catch {
    return [];
  }
}

/** The stored cover of each link's proceeding. A link never collected still gets its row, empty. */
export async function listCaseCovers(officeId: string, linkIds: string[]): Promise<CaseCover[]> {
  if (linkIds.length === 0) return [];
  const rows = await database.prepare(`
    SELECT l.id AS link_id, i.permission_ai, r.title, r.organ_name, r.class_code, r.subject_codes,
           r.filed_at, r.court_timezone, r.parties, r.lawyers, r.secrecy_level, r.claim_value, r.collected_at
    FROM judicial_case_link l
    JOIN judicial_source_installation i ON i.id = l.installation_id
    LEFT JOIN judicial_source_record r ON r.office_id = l.office_id AND r.installation_id = l.installation_id
      AND r.cnj_number = l.cnj_number AND r.record_kind = 'case'
    WHERE l.office_id = ? AND l.id IN (${linkIds.map(() => '?').join(', ')})
  `).all(officeId, ...linkIds) as Array<{
    link_id: string; permission_ai: string; title: string | null; organ_name: string | null;
    class_code: string | null; subject_codes: string | null; filed_at: string | null;
    court_timezone: string | null; parties: string | null; lawyers: string | null;
    secrecy_level: number | null; claim_value: number | null; collected_at: string | null;
  }>;
  return rows.map((row) => ({
    linkId: row.link_id,
    aiPermitted: row.permission_ai === 'permitido',
    title: row.title,
    organName: row.organ_name,
    classCode: row.class_code,
    subjectCodes: jsonArray<string>(row.subject_codes),
    filedAt: row.filed_at,
    courtTimezone: row.court_timezone,
    parties: jsonArray<PublicationParty>(row.parties),
    lawyers: jsonArray<CaseLawyer>(row.lawyers),
    secrecyLevel: row.secrecy_level === null ? null : Number(row.secrecy_level),
    claimValue: row.claim_value === null ? null : Number(row.claim_value),
    lastCollectedAt: row.collected_at,
  }));
}
