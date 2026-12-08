import 'server-only';
import { randomUUID } from 'node:crypto';
import { withTransaction, type Transaction } from '@/lib/database';
import { aclReadTransaction } from '@/lib/acl-transaction';
import { CapabilityError } from '@/lib/capabilities/errors';
import { artifactPolicy, assertPolicyAccess, contentDigest, pagePolicy, parsePolicy, visiblePolicies, type ContentPolicy } from '@/lib/content-policy';
import {
  DRIVE_MAX_DEPTH, caseHref, casePageHref, decodeDriveCursor, driveFolderHref, encodeDriveCursor, lumeDocumentHref, newestFirst, sharedThreadHref, vaultFileHref,
  type DriveCrumb, type DriveCursor, type DriveFolderCreate, type DriveFolderEntry, type DriveFolderUpdate, type DriveItem, type DriveItemMove,
  type DriveListQuery, type DriveListing,
} from '@/lib/drive';
import { assertWorkspaceSession, type WorkspaceContext } from './context';

/**
 * Meu Drive belongs to the office of the session. Every read and write here takes the office and
 * the person from the server-built context, never from the request: a folder id or item id only
 * picks a row inside that office. A Drive folder organizes and nothing else. It is not an access
 * rule, so moving an item never shares it and never hides it from its owner. Library files keep
 * `lume_vault_visible`, Lume documents keep their author and content policy, and the only way a
 * Lume document reaches a case is still "Liberar para o caso" (case pages publication).
 */

const folderMissing = () => new CapabilityError('NOT_FOUND', 'Pasta não encontrada no seu Drive.');
const depthExceeded = () => new CapabilityError('CONFLICT', `Limite de ${DRIVE_MAX_DEPTH} níveis de pastas atingido neste caminho.`);
const duplicateName = () => new CapabilityError('CONFLICT', 'Já existe uma pasta com esse nome neste lugar.');

const DEFAULT_LIMIT = { 'meu-drive': 200, casos: 200, arquivos: 200, compartilhados: 200, recentes: 30 } as const;
const MAX_CASES = 500;
const READ_BATCH = 100;

type FolderRow = { id: string; parentId: string | null; name: string };

/** The Drive is the office owner's: no case-scoped guest context, a live session, the office's member. */
async function assertDriveOwner(context: WorkspaceContext, tx: Transaction) {
  if (context.caseScope) throw new CapabilityError('FORBIDDEN', 'O Drive é do seu escritório; ele não abre dentro de um caso compartilhado.');
  await assertWorkspaceSession(context, tx);
  if (!await tx.prepare('SELECT 1 FROM office_member WHERE user_id=? AND office_id=?').get(context.userId, context.officeId))
    throw new CapabilityError('FORBIDDEN', 'Seu acesso a este escritório foi removido.');
}

/** Same lock the database triggers take, so the checks below see what the write will see. */
async function lockDrive(tx: Transaction, officeId: string) {
  await tx.prepare("SELECT pg_advisory_xact_lock(hashtextextended('lume:drive:' || ?, 0))").get(officeId);
}

/** Database guards and unique names surface as the same product messages the service writes. */
function asDriveError(error: unknown): unknown {
  const pg = error as { code?: string; message?: string };
  if (pg?.code === '23505') return duplicateName();
  if (typeof pg?.message === 'string' && pg.message.startsWith('drive:')) {
    if (pg.message.includes('limite')) return depthExceeded();
    if (pg.message.includes('vazia')) return new CapabilityError('CONFLICT', 'Esvazie a pasta antes de removê-la.');
    if (pg.message.includes('mesma')) return new CapabilityError('CONFLICT', 'Uma pasta não pode ir para dentro dela mesma.');
    return folderMissing();
  }
  return error;
}

async function findFolder(tx: Transaction, officeId: string, folderId: string): Promise<FolderRow | undefined> {
  return tx.prepare('SELECT id,parent_id AS "parentId",name FROM drive_folder WHERE id=? AND office_id=? AND deleted_at IS NULL')
    .get<FolderRow>(folderId, officeId);
}

/** Root-to-folder path. A broken chain (deleted ancestor, other office, cycle) reads as missing. */
async function folderPath(tx: Transaction, officeId: string, folderId: string): Promise<DriveCrumb[]> {
  const rows = await tx.prepare(`WITH RECURSIVE chain AS (
      SELECT id,parent_id,name,office_id,deleted_at,ARRAY[id] AS path,false AS cycle FROM drive_folder WHERE id=? AND office_id=?
      UNION ALL SELECT f.id,f.parent_id,f.name,f.office_id,f.deleted_at,c.path||f.id,f.id=ANY(c.path)
        FROM drive_folder f JOIN chain c ON f.id=c.parent_id WHERE NOT c.cycle AND cardinality(c.path)<=?
    ) SELECT id,parent_id AS "parentId",name,office_id AS "officeId",deleted_at AS "deletedAt",cycle,cardinality(path) AS depth FROM chain ORDER BY depth DESC`)
    .all<{ id: string; parentId: string | null; name: string; officeId: string; deletedAt: string | null; cycle: boolean; depth: number }>(folderId, officeId, DRIVE_MAX_DEPTH * 2);
  if (!rows.length || rows[0].parentId !== null || rows.some(row => row.cycle || row.deletedAt || row.officeId !== officeId)) throw folderMissing();
  return rows.map(row => ({ id: row.id, name: row.name }));
}

/** Levels below a folder, itself excluded: 0 for a folder with no live subfolder. */
async function subtreeHeight(tx: Transaction, officeId: string, folderId: string) {
  const row = await tx.prepare(`WITH RECURSIVE below AS (
      SELECT id,1 AS level FROM drive_folder WHERE parent_id=? AND office_id=? AND deleted_at IS NULL
      UNION ALL SELECT f.id,b.level+1 FROM drive_folder f JOIN below b ON f.parent_id=b.id WHERE f.deleted_at IS NULL AND b.level<?
    ) SELECT COALESCE(max(level),0) AS height FROM below`).get<{ height: number | string }>(folderId, officeId, DRIVE_MAX_DEPTH * 2);
  return Number(row?.height ?? 0);
}

async function folderEntries(tx: Transaction, context: WorkspaceContext, parentId: string | null, onlyId?: string, tab: 'meu-drive' | 'arquivos' = 'meu-drive'): Promise<DriveFolderEntry[]> {
  const rows = await tx.prepare(`SELECT f.id,f.name,f.updated_at AS "updatedAt",
      (SELECT count(*) FROM drive_folder c WHERE c.parent_id=f.id AND c.office_id=f.office_id AND c.deleted_at IS NULL) AS "folderCount",
      (SELECT count(*) FROM vault_document d WHERE d.drive_folder_id=f.id AND d.office_id=f.office_id AND d.deleted_at IS NULL)
        + (SELECT count(*) FROM ai_artifact a WHERE a.drive_folder_id=f.id AND a.office_id=f.office_id AND a.user_id=?) AS "itemCount"
    FROM drive_folder f WHERE f.office_id=? AND f.deleted_at IS NULL
      AND ${onlyId ? 'f.id=?' : 'f.parent_id IS NOT DISTINCT FROM ?::text'}
    ORDER BY lower(f.name),f.id`)
    .all<{ id: string; name: string; updatedAt: string; folderCount: number | string; itemCount: number | string }>(context.userId, context.officeId, onlyId ?? parentId);
  return rows.map(row => ({ id: row.id, kind: 'drive-folder', name: row.name, updatedAt: String(row.updatedAt), href: driveFolderHref(row.id, tab),
    meta: { folderCount: Number(row.folderCount), itemCount: Number(row.itemCount) } }));
}

/**
 * Cases as folders: the office's own, or (shared) the ones of other offices where the person is a
 * live participant. Tasks count only what the person may see (`lume_activity_visible`).
 */
async function caseEntries(tx: Transaction, context: WorkspaceContext, shared: boolean): Promise<DriveFolderEntry[]> {
  const scope = shared
    ? `c.office_id<>? AND EXISTS(SELECT 1 FROM case_participant p WHERE p.case_id=c.id AND p.office_id=c.office_id AND p.user_id=? AND p.revoked_at IS NULL)`
    : `c.office_id=? AND EXISTS(SELECT 1 FROM office_member m WHERE m.office_id=c.office_id AND m.user_id=?)`;
  const rows = await tx.prepare(`SELECT c.id,c.name,c.updated_at AS "updatedAt",o.name AS "officeName",
      (SELECT count(*) FROM agenda_activity a WHERE a.case_id=c.id AND a.office_id=c.office_id AND a.kind='task'
        AND a.status IN ('pending','in_progress') AND lume_activity_visible(a.id,?)) AS "openTasks",
      (SELECT count(*) FROM agenda_activity a WHERE a.case_id=c.id AND a.office_id=c.office_id AND a.kind='task' AND a.due_on IS NOT NULL
        AND a.status IN ('pending','in_progress') AND lume_activity_visible(a.id,?)) AS "openDeadlines",
      (SELECT min(a.due_on)::text FROM agenda_activity a WHERE a.case_id=c.id AND a.office_id=c.office_id AND a.kind='task' AND a.due_on IS NOT NULL
        AND a.status IN ('pending','in_progress') AND lume_activity_visible(a.id,?)) AS "nextDueOn",
      (SELECT count(*) FROM case_participant p WHERE p.case_id=c.id AND p.office_id=c.office_id AND p.revoked_at IS NULL) AS participants
    FROM vault_case c JOIN office o ON o.id=c.office_id
    WHERE c.deleted_at IS NULL AND ${scope}
    ORDER BY c.updated_at DESC,c.id LIMIT ?`)
    .all<{ id: string; name: string; updatedAt: string; officeName: string; openTasks: number | string; openDeadlines: number | string; nextDueOn: string | null; participants: number | string }>(
      context.userId, context.userId, context.userId, context.officeId, context.userId, MAX_CASES);
  return rows.map(row => ({ id: row.id, kind: 'case', name: row.name, updatedAt: String(row.updatedAt), href: caseHref(row.id),
    meta: { openTasks: Number(row.openTasks), openDeadlines: Number(row.openDeadlines), nextDueOn: row.nextDueOn ?? null, participants: Number(row.participants),
      ...(shared ? { ownerOfficeName: row.officeName } : {}) } }));
}

/*
 * Keyset paging. Every source orders by the key the listing shows and `newestFirst` sorts by: the
 * timestamp cut to milliseconds (Postgres keeps microseconds, the ISO text and the cursor do not;
 * comparing the raw column would skip items sharing the cursor's millisecond), then the id in
 * code-unit order. Each source returns its first `limit + 1` visible items after the cursor, so the
 * merged page and its last item are exact across sources.
 */
const sortKey = (alias: string, column: string) => `date_trunc('milliseconds',${alias}.${column})`;
const afterCursor = (alias: string, column: string, cursor: DriveCursor | null) => cursor
  ? `AND (${sortKey(alias, column)}<?::timestamptz OR (${sortKey(alias, column)}=?::timestamptz AND ${alias}.id COLLATE "C">?))`
  : '';
const cursorParams = (cursor: DriveCursor | null) => cursor ? [cursor.updatedAt, cursor.updatedAt, cursor.id] : [];
const pageOrder = (alias: string, column: string) => `ORDER BY ${sortKey(alias, column)} DESC,${alias}.id COLLATE "C" ASC`;

type PlaceRow = { caseId: string | null; caseName: string | null; driveFolderId: string | null };
/** `scope='case'` exactly when `case_id` is set, so the case id alone decides the place. */
const place = (row: PlaceRow): Pick<DriveItem, 'place' | 'caseId' | 'caseName' | 'driveFolderId'> => row.caseId
  ? { place: 'case', caseId: row.caseId, ...(row.caseName ? { caseName: row.caseName } : {}) }
  : { place: 'library', driveFolderId: row.driveFolderId };

type FileRow = PlaceRow & { id: string; title: string; updatedAt: string; mediaType: string };
const fileItem = (row: FileRow): DriveItem => ({
  id: row.id, kind: 'file', title: row.title, updatedAt: String(row.updatedAt), href: vaultFileHref(row.id), mediaType: row.mediaType, private: false,
  ...place(row),
});

/**
 * Library files at one Drive level (`undefined` = every file of the office, cases included, for
 * Recentes). `lume_vault_visible` already requires seeing the case, so its name comes with the file.
 */
async function fileItems(tx: Transaction, context: WorkspaceContext, level: { folderId: string | null } | undefined, limit: number, cursor: DriveCursor | null) {
  const where = level ? `AND d.scope='library' AND d.case_id IS NULL AND d.drive_folder_id IS NOT DISTINCT FROM ?::text` : '';
  const rows = await tx.prepare(`SELECT d.id,d.original_name AS title,d.updated_at AS "updatedAt",d.mime_type AS "mediaType",
      d.case_id AS "caseId",c.name AS "caseName",d.drive_folder_id AS "driveFolderId"
    FROM vault_document d LEFT JOIN vault_case c ON c.id=d.case_id AND c.office_id=d.office_id AND c.deleted_at IS NULL
    WHERE d.office_id=? AND d.deleted_at IS NULL ${where} AND lume_vault_visible(d.id,?) ${afterCursor('d', 'updated_at', cursor)}
    ${pageOrder('d', 'updated_at')} LIMIT ?`)
    .all<FileRow>(context.officeId, ...(level ? [level.folderId] : []), context.userId, ...cursorParams(cursor), limit);
  return rows.map(fileItem);
}

/**
 * The person's own Lume documents, each passed through its content policy, so one whose sources the
 * person lost is left out exactly as everywhere else. Another user's document is never selected.
 */
async function lumeDocumentItems(tx: Transaction, context: WorkspaceContext, level: { folderId: string | null } | undefined, limit: number, cursor: DriveCursor | null) {
  const items: DriveItem[] = [];
  for (let offset = 0; items.length < limit; offset += READ_BATCH) {
    const rows = await tx.prepare(`SELECT a.id,a.title,a.content,a.version,a.content_policy,a.updated_at AS "updatedAt",a.drive_folder_id AS "driveFolderId",
        EXISTS(SELECT 1 FROM case_page p JOIN vault_case c ON c.id=p.case_id AND c.office_id=p.office_id AND c.deleted_at IS NULL
          WHERE p.source_artifact_id=a.id) AS released
      FROM ai_artifact a WHERE a.office_id=? AND a.user_id=? ${level ? 'AND a.drive_folder_id IS NOT DISTINCT FROM ?::text' : ''}
        ${afterCursor('a', 'updated_at', cursor)}
      ${pageOrder('a', 'updated_at')} LIMIT ? OFFSET ?`)
      .all<{ id: string; title: string; content: string; version: number; content_policy: unknown; updatedAt: string; driveFolderId: string | null; released: boolean }>(
        context.officeId, context.userId, ...(level ? [level.folderId] : []), ...cursorParams(cursor), READ_BATCH, offset);
    const candidates: { row: (typeof rows)[number]; policy: ContentPolicy }[] = [];
    for (const row of rows) {
      try {
        const policy = row.content_policy
          ? parsePolicy(row.content_policy, contentDigest(row.title, row.content))
          : await artifactPolicy(context, row.id, tx);
        candidates.push({ row, policy });
      } catch (error) { if (!(error instanceof CapabilityError && error.code === 'NOT_FOUND')) throw error; }
    }
    const visible = await visiblePolicies(candidates.map(({ policy }) => ({ userId: context.userId, policy })), tx);
    for (const [index, { row }] of candidates.entries()) {
      if (!visible[index]) continue;
      items.push({ id: row.id, kind: 'lume-document', title: row.title, updatedAt: String(row.updatedAt), href: lumeDocumentHref(row.id),
        place: 'library', driveFolderId: row.driveFolderId, private: true, released: Boolean(row.released) });
      if (items.length === limit) break;
    }
    if (rows.length < READ_BATCH) break;
  }
  return items;
}

/** Notes of the office's cases the person sees: case and folder access, then the note's own policy. */
async function casePageItems(tx: Transaction, context: WorkspaceContext, limit: number, cursor: DriveCursor | null) {
  const items: DriveItem[] = [];
  for (let offset = 0; items.length < limit; offset += READ_BATCH) {
    const rows = await tx.prepare(`SELECT p.id,p.case_id AS "caseId",c.name AS "caseName",p.title,p.content,p.version,p.updated_at AS "updatedAt",p.source_dependencies,p.content_policy
      FROM case_page p JOIN vault_case c ON c.id=p.case_id AND c.office_id=p.office_id AND c.deleted_at IS NULL
      WHERE p.office_id=? AND lume_resource_visible('page',p.id,p.case_id,?) ${afterCursor('p', 'updated_at', cursor)}
      ${pageOrder('p', 'updated_at')} LIMIT ? OFFSET ?`)
      .all<{ id: string; caseId: string; caseName: string; title: string; content: string; version: number; updatedAt: string; source_dependencies: unknown; content_policy: unknown }>(
        context.officeId, context.userId, ...cursorParams(cursor), READ_BATCH, offset);
    const candidates: { row: (typeof rows)[number]; policy: ContentPolicy }[] = [];
    for (const row of rows) {
      try { candidates.push({ row, policy: await pagePolicy(row, tx) }); }
      catch (error) { if (!(error instanceof CapabilityError && error.code === 'NOT_FOUND')) throw error; }
    }
    const visible = await visiblePolicies(candidates.map(({ policy }) => ({ userId: context.userId, policy })), tx);
    for (const [index, { row }] of candidates.entries()) {
      if (!visible[index]) continue;
      items.push({ id: row.id, kind: 'case-page', title: row.title, updatedAt: String(row.updatedAt), href: casePageHref(row.caseId, row.id),
        place: 'case', caseId: row.caseId, caseName: row.caseName });
      if (items.length === limit) break;
    }
    if (rows.length < READ_BATCH) break;
  }
  return items;
}

/**
 * Files other people sent to this person through Mensagens, with the same checks as opening the
 * share: active, addressed to this person, the sender still in their office and still seeing the
 * file, and both the sender's access policy and the disclosure policy still holding. The case name
 * shows only when the recipient sees that case; the Drive folder id only for the session's own
 * office (another office's folders are never exposed, so its library file reads as `null`).
 */
async function sharedFileItems(tx: Transaction, context: WorkspaceContext, limit: number, cursor: DriveCursor | null) {
  const items: DriveItem[] = [];
  for (let offset = 0; items.length < limit; offset += READ_BATCH) {
    const rows = await tx.prepare(`SELECT s.id,s.conversation_id AS "threadId",v.original_name AS title,v.mime_type AS "mediaType",s.created_at AS "updatedAt",
        s.granted_by AS "grantedBy",s.access_policy AS "accessPolicy",s.disclosure_policy AS "disclosurePolicy",
        d.case_id AS "caseId",CASE WHEN d.office_id=? THEN d.drive_folder_id END AS "driveFolderId",
        CASE WHEN d.case_id IS NOT NULL AND lume_resource_visible('case',d.case_id,d.case_id,?) THEN dc.name END AS "caseName"
      FROM vault_document_share s
      JOIN vault_document d ON d.id=s.document_id AND d.office_id=s.office_id AND d.deleted_at IS NULL
      JOIN vault_document_version v ON v.id=s.document_version_id AND v.document_id=s.document_id AND v.office_id=s.office_id
      LEFT JOIN vault_case dc ON dc.id=d.case_id AND dc.office_id=d.office_id AND dc.deleted_at IS NULL
      WHERE s.recipient_user_id=? AND s.state='active' AND d.case_id IS NOT DISTINCT FROM s.source_case_id
        AND (s.source_case_id IS NULL OR EXISTS(SELECT 1 FROM vault_case c WHERE c.id=s.source_case_id AND c.office_id=s.office_id AND c.deleted_at IS NULL))
        AND EXISTS(SELECT 1 FROM office_member m WHERE m.office_id=s.office_id AND m.user_id=s.granted_by)
        AND lume_vault_visible(d.id,s.granted_by) ${afterCursor('s', 'created_at', cursor)}
      ${pageOrder('s', 'created_at')} LIMIT ? OFFSET ?`)
      .all<PlaceRow & { id: string; threadId: string; title: string; mediaType: string; updatedAt: string; grantedBy: string; accessPolicy: unknown; disclosurePolicy: unknown }>(
        context.officeId, context.userId, context.userId, ...cursorParams(cursor), READ_BATCH, offset);
    const candidates: { row: (typeof rows)[number]; accessPolicy: ContentPolicy; disclosurePolicy: ContentPolicy }[] = [];
    for (const row of rows) {
      try {
        if (!row.accessPolicy || !row.disclosurePolicy) continue;
        candidates.push({ row, accessPolicy: parsePolicy(row.accessPolicy), disclosurePolicy: parsePolicy(row.disclosurePolicy) });
      } catch (error) { if (!(error instanceof CapabilityError && error.code === 'NOT_FOUND')) throw error; }
    }
    const visible = await visiblePolicies(candidates.flatMap(({ row, accessPolicy, disclosurePolicy }) => [
      { userId: row.grantedBy, policy: accessPolicy },
      { userId: context.userId, policy: disclosurePolicy },
    ]), tx);
    for (const [index, { row }] of candidates.entries()) {
      if (!visible[index * 2] || !visible[index * 2 + 1]) continue;
      items.push({ id: row.id, kind: 'file', title: row.title, updatedAt: String(row.updatedAt), href: sharedThreadHref(row.threadId), mediaType: row.mediaType,
        ...place(row) });
      if (items.length === limit) break;
    }
    if (rows.length < READ_BATCH) break;
  }
  return items;
}

/** One page of the merged sources; the cursor is the last item shown, so the next page starts after it. */
function cut(items: DriveItem[], limit: number) {
  const sorted = [...items].sort(newestFirst);
  const page = sorted.slice(0, limit);
  const last = page.at(-1);
  const nextCursor = sorted.length > limit && last ? encodeDriveCursor(last) : null;
  return { items: page, hasMore: nextCursor !== null, nextCursor };
}

export async function listDrive(context: WorkspaceContext, query: DriveListQuery): Promise<DriveListing> {
  const limit = query.limit ?? DEFAULT_LIMIT[query.tab];
  const supportsFolders = query.tab === 'meu-drive' || query.tab === 'arquivos';
  if (query.folderId && !supportsFolders) throw new CapabilityError('INVALID', 'Só Início e Arquivos têm pastas para abrir aqui. Abra o caso para ver as pastas dele.');
  // A cursor is only a position: everything below still filters by session, folder and tab.
  const cursor = query.cursor ? decodeDriveCursor(query.cursor) : null;
  if (query.cursor && !cursor) throw new CapabilityError('INVALID', 'Cursor de paginação inválido.');
  return aclReadTransaction(async tx => {
    await assertDriveOwner(context, tx);
    if (query.tab === 'meu-drive' || query.tab === 'arquivos') {
      const folderId = query.folderId ?? null;
      const path = folderId ? await folderPath(tx, context.officeId, folderId) : [];
      const includeCases = query.tab === 'meu-drive' && !folderId;
      const folders = cursor ? [] : [
        ...await folderEntries(tx, context, folderId, undefined, query.tab),
        ...(includeCases ? await caseEntries(tx, context, false) : []),
      ];
      const level = { folderId };
      const [files, documents] = [
        await fileItems(tx, context, level, limit + 1, cursor),
        await lumeDocumentItems(tx, context, level, limit + 1, cursor),
      ];
      return { path, folders, ...cut([...files, ...documents], limit) };
    }
    if (query.tab === 'casos') return { path: [], folders: cursor ? [] : await caseEntries(tx, context, false), items: [], hasMore: false, nextCursor: null };
    if (query.tab === 'compartilhados') {
      return { path: [], folders: cursor ? [] : await caseEntries(tx, context, true), ...cut(await sharedFileItems(tx, context, limit + 1, cursor), limit) };
    }
    const sources = [
      ...await fileItems(tx, context, undefined, limit + 1, cursor),
      ...await lumeDocumentItems(tx, context, undefined, limit + 1, cursor),
      ...await casePageItems(tx, context, limit + 1, cursor),
    ];
    return { path: [], folders: [], ...cut(sources, limit) };
  });
}

export async function createDriveFolder(context: WorkspaceContext, input: DriveFolderCreate): Promise<DriveFolderEntry> {
  try {
    return await withTransaction(async tx => {
      await assertDriveOwner(context, tx);
      await lockDrive(tx, context.officeId);
      if (input.parentId && (await folderPath(tx, context.officeId, input.parentId)).length >= DRIVE_MAX_DEPTH) throw depthExceeded();
      const id = randomUUID();
      await tx.prepare('INSERT INTO drive_folder(id,office_id,parent_id,name,created_by) VALUES(?,?,?,?,?)')
        .run(id, context.officeId, input.parentId, input.name.trim(), context.userId);
      return (await folderEntries(tx, context, null, id))[0];
    });
  } catch (error) { throw asDriveError(error); }
}

/** Rename and/or move a folder. Moving keeps the whole subtree within the depth limit and out of itself. */
export async function updateDriveFolder(context: WorkspaceContext, folderId: string, input: DriveFolderUpdate): Promise<DriveFolderEntry> {
  try {
    return await withTransaction(async tx => {
      await assertDriveOwner(context, tx);
      await lockDrive(tx, context.officeId);
      const folder = await findFolder(tx, context.officeId, folderId);
      if (!folder) throw folderMissing();
      const parentId = input.parentId === undefined ? folder.parentId : input.parentId;
      if (parentId !== folder.parentId && parentId) {
        const destination = await folderPath(tx, context.officeId, parentId);
        if (destination.some(crumb => crumb.id === folderId)) throw new CapabilityError('CONFLICT', 'Uma pasta não pode ir para dentro dela mesma.');
        if (destination.length + 1 + await subtreeHeight(tx, context.officeId, folderId) > DRIVE_MAX_DEPTH) throw depthExceeded();
      }
      await tx.prepare('UPDATE drive_folder SET name=?,parent_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND office_id=? AND deleted_at IS NULL')
        .run(input.name?.trim() ?? folder.name, parentId, folderId, context.officeId);
      return (await folderEntries(tx, context, null, folderId))[0];
    });
  } catch (error) { throw asDriveError(error); }
}

/** Soft-deletes an empty folder. Nothing inside is ever moved or deleted along with it. */
export async function deleteDriveFolder(context: WorkspaceContext, folderId: string): Promise<void> {
  try {
    await withTransaction(async tx => {
      await assertDriveOwner(context, tx);
      await lockDrive(tx, context.officeId);
      if (!await findFolder(tx, context.officeId, folderId)) throw folderMissing();
      const busy = await tx.prepare(`SELECT 1 WHERE
          EXISTS(SELECT 1 FROM drive_folder WHERE parent_id=? AND office_id=? AND deleted_at IS NULL)
          OR EXISTS(SELECT 1 FROM vault_document WHERE drive_folder_id=? AND office_id=? AND deleted_at IS NULL)
          OR EXISTS(SELECT 1 FROM ai_artifact WHERE drive_folder_id=? AND office_id=?)`)
        .get(folderId, context.officeId, folderId, context.officeId, folderId, context.officeId);
      if (busy) throw new CapabilityError('CONFLICT', 'Esvazie a pasta antes de removê-la.');
      // A deleted file keeps no place in a removed folder, so restoring it lands at the Drive root.
      await tx.prepare('UPDATE vault_document SET drive_folder_id=NULL WHERE drive_folder_id=? AND office_id=? AND deleted_at IS NOT NULL').run(folderId, context.officeId);
      await tx.prepare('UPDATE drive_folder SET deleted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND office_id=? AND deleted_at IS NULL')
        .run(folderId, context.officeId);
    });
  } catch (error) { throw asDriveError(error); }
}

/**
 * Puts a Library file or the person's own Lume document in a Drive folder or at the root. Only the
 * location changes: no access, policy, case or share is touched, and `updated_at` stays the content's.
 */
export async function moveDriveItem(context: WorkspaceContext, input: DriveItemMove): Promise<{ id: string; kind: DriveItemMove['kind']; folderId: string | null }> {
  try {
    return await aclReadTransaction(async tx => {
      await assertDriveOwner(context, tx);
      await lockDrive(tx, context.officeId);
      if (input.folderId && !await findFolder(tx, context.officeId, input.folderId)) throw folderMissing();
      if (input.kind === 'file') {
        const file = await tx.prepare(`SELECT id FROM vault_document WHERE id=? AND office_id=? AND scope='library' AND case_id IS NULL AND folder_id IS NULL
            AND deleted_at IS NULL AND lume_vault_visible(id,?) FOR UPDATE`).get(input.id, context.officeId, context.userId);
        if (!file) throw new CapabilityError('NOT_FOUND', 'Arquivo não encontrado na Biblioteca do seu escritório.');
        await tx.prepare('UPDATE vault_document SET drive_folder_id=? WHERE id=? AND office_id=? AND deleted_at IS NULL').run(input.folderId, input.id, context.officeId);
      } else {
        const artifact = await tx.prepare('SELECT id FROM ai_artifact WHERE id=? AND office_id=? AND user_id=? FOR UPDATE').get(input.id, context.officeId, context.userId);
        if (!artifact) throw new CapabilityError('NOT_FOUND', 'Documento não encontrado.');
        await assertPolicyAccess(context.userId, await artifactPolicy(context, input.id, tx), tx);
        await tx.prepare('UPDATE ai_artifact SET drive_folder_id=? WHERE id=? AND office_id=? AND user_id=?').run(input.folderId, input.id, context.officeId, context.userId);
      }
      return { id: input.id, kind: input.kind, folderId: input.folderId };
    });
  } catch (error) { throw asDriveError(error); }
}
