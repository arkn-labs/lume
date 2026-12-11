import 'server-only';
import { extname } from 'node:path';
import { assertCapabilityAllowed, type WorkspaceContext } from '@/lib/application/context';
import { consumeUploadRef, createUploadRef, discardUploadRef } from '@/lib/application/uploads-service';
import { CapabilityError } from '@/lib/capabilities/errors';
import { requirePortalCase } from '@/lib/client-portal/cases';
import { requirePortalStaff, visiblePortalFiles } from '@/lib/client-portal/service';
import { artifactPolicy, assertExternalDelivery, personPolicy, vaultPolicy } from '@/lib/content-policy';
import { database } from '@/lib/database';
import { MAX_PDF_BYTES } from '@/lib/pdf-limits';
import { createVaultDocument } from '@/lib/vault';
import { signSourceSearchInput } from './contracts';
import { SignProcessorError } from './processor-contract';
import { invalidSignInput, requireSignOffice } from './records';
import { sourcePdfPages } from './sources';

/*
 * The documents "Pedir assinatura" can start from, one source at a time, newest first, searched and
 * paged in PostgreSQL with accents and case aside (`lume_fold`). Every query runs in the session's
 * office; the client and the case filter are looked up there, never trusted from the request.
 */

export type SignSourceItem = {
  id: string; name: string; caseId: string | null; caseName: string | null; at: string;
  byteSize: number | null; version: number | null;
};
type Row = SignSourceItem & Record<string, unknown>;

/** Drops what may not leave the office, as the source itself would refuse it when the envelope is made. */
async function deliverable(rows: Row[], allowed: (row: Row) => Promise<void>) {
  const kept: Row[] = [];
  for (const row of rows) {
    try { await allowed(row); kept.push(row); }
    catch (error) { if (!(error instanceof CapabilityError)) throw error; }
  }
  return kept;
}

const item = (row: Row): SignSourceItem => ({
  id: String(row.id), name: String(row.name), caseId: row.caseId ?? null, caseName: row.caseName ?? null,
  at: new Date(row.at).toISOString(),
  byteSize: row.byteSize === null || row.byteSize === undefined ? null : Number(row.byteSize),
  version: row.version === null || row.version === undefined ? null : Number(row.version),
});

export async function searchSignSources(context: WorkspaceContext, raw: unknown) {
  const input = signSourceSearchInput.parse(raw);
  await requireSignOffice(context);
  context = await requirePortalStaff(context, input.clientId);
  const { officeId, userId } = context;
  if (input.caseId && !await database.prepare('SELECT 1 FROM crm_client_case WHERE office_id=? AND client_id=? AND case_id=?')
    .get(officeId, input.clientId, input.caseId)) throw new CapabilityError('NOT_FOUND', 'Caso não vinculado a este cliente.');

  const where: string[] = [];
  const params: unknown[] = [];
  const match = (column: string) => { if (input.q) { where.push(`strpos(lume_fold(${column}),lume_fold(?))>0`); params.push(input.q); } };
  const inCase = (column: string) => {
    if (input.caseId) { where.push(`${column}=?`); params.push(input.caseId); }
    else if (input.scope === 'client') { where.push(`${column} IN (SELECT case_id FROM crm_client_case WHERE office_id=? AND client_id=?)`); params.push(officeId, input.clientId); }
  };
  const page = [input.limit + 1, input.offset];
  let rows: Row[];
  if (input.kind === 'vault') {
    inCase('d.case_id'); match('d.original_name');
    rows = await database.prepare(`SELECT d.id,d.original_name AS name,d.case_id AS "caseId",k.name AS "caseName",d.updated_at AS at,
      d.byte_size AS "byteSize",NULL::int AS version FROM vault_document d
      LEFT JOIN vault_case k ON k.office_id=d.office_id AND k.id=d.case_id AND k.deleted_at IS NULL
      WHERE d.office_id=? AND d.deleted_at IS NULL AND d.mime_type='application/pdf' AND lume_vault_visible(d.id,?)
      ${where.map(clause => `AND ${clause}`).join(' ')} ORDER BY d.updated_at DESC,d.id DESC LIMIT ? OFFSET ?`)
      .all<Row>(officeId, userId, ...params, ...page);
  } else if (input.kind === 'artifact') {
    // Justisia documents belong to no case: the case filters do not apply.
    match('a.title');
    rows = await database.prepare(`SELECT a.id,a.title AS name,NULL AS "caseId",NULL AS "caseName",a.updated_at AS at,
      NULL::bigint AS "byteSize",a.version FROM ai_artifact a
      WHERE a.office_id=? AND a.user_id=? AND a.drafting IS DISTINCT FROM 'running' AND length(btrim(a.content))>0
      ${where.map(clause => `AND ${clause}`).join(' ')} ORDER BY a.updated_at DESC,a.id DESC LIMIT ? OFFSET ?`)
      .all<Row>(officeId, userId, ...params, ...page);
  } else if (input.kind === 'portal') {
    if (input.caseId) { where.push('f.case_id=?'); params.push(input.caseId); }
    match('f.name');
    rows = await database.prepare(`SELECT f.id,f.name,f.case_id AS "caseId",k.name AS "caseName",f.created_at AS at,
      f.byte_size AS "byteSize",NULL::int AS version,f.content_policy,f.sha256,f.source_ref,f.created_by FROM client_portal_file f
      LEFT JOIN vault_case k ON k.office_id=f.office_id AND k.id=f.case_id AND k.deleted_at IS NULL
      WHERE f.office_id=? AND f.client_id=? AND f.kind='published' AND f.revoked_at IS NULL AND f.mime_type='application/pdf'
      ${where.map(clause => `AND ${clause}`).join(' ')} ORDER BY f.created_at DESC,f.id DESC LIMIT ? OFFSET ?`)
      .all<Row>(officeId, input.clientId, ...params, ...page);
  } else {
    // A proposal goes to its own client only (sources.ts), so the list holds only theirs.
    await assertCapabilityAllowed(context, 'k5_honorarios_quote_list');
    if (input.caseId) { where.push('q.case_id=?'); params.push(input.caseId); }
    match('q.title');
    rows = await database.prepare(`SELECT q.id,q.title AS name,q.case_id AS "caseId",k.name AS "caseName",q.updated_at AS at,
      NULL::bigint AS "byteSize",q.version FROM fee_quote q
      LEFT JOIN vault_case k ON k.office_id=q.office_id AND k.id=q.case_id AND k.deleted_at IS NULL
      WHERE q.office_id=? AND q.created_by=? AND q.client_id=?
      ${where.map(clause => `AND ${clause}`).join(' ')} ORDER BY q.updated_at DESC,q.id DESC LIMIT ? OFFSET ?`)
      .all<Row>(officeId, userId, input.clientId, ...params, ...page);
  }
  const more = rows.length > input.limit;
  const shown = rows.slice(0, input.limit);
  const kept = input.kind === 'vault' ? await deliverable(shown, async row => assertExternalDelivery(userId, await vaultPolicy(String(row.id))))
    : input.kind === 'artifact' ? await deliverable(shown, async row => assertExternalDelivery(userId, await artifactPolicy(context, String(row.id))))
    : input.kind === 'portal' ? await visiblePortalFiles(shown) as Row[]
    : shown;
  return { items: kept.map(item), nextOffset: more ? input.offset + input.limit : null };
}

/**
 * A PDF sent from the computer for a signature request. It is checked as a real PDF (header, parse,
 * pages, no password) before anything is stored, then stored like any other upload of the office:
 * in the client's case when one is chosen, otherwise in the Cofre's Library.
 */
export async function uploadSignSource(context: WorkspaceContext, input: { clientId: string; caseId: string | null; file: unknown }) {
  await requireSignOffice(context);
  context = await requirePortalStaff(context, input.clientId);
  if (input.caseId) await requirePortalCase(context, input.clientId, input.caseId);
  const file = input.file;
  if (!(file instanceof File)) throw invalidSignInput('Escolha um PDF para enviar.');
  if (extname(file.name).toLowerCase() !== '.pdf') throw invalidSignInput('Envie um arquivo PDF.');
  if (file.size > MAX_PDF_BYTES) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
  await sourcePdfPages(new Uint8Array(await file.arrayBuffer()));
  const upload = await createUploadRef(context, file);
  try {
    await consumeUploadRef(context, upload.id);
    const document = await createVaultDocument(context, upload, {
      policy: personPolicy(upload.originalName, upload.sha256), scope: input.caseId ? 'case' : 'library', caseId: input.caseId, folderId: null,
    });
    return { id: document.id, name: document.name, caseId: input.caseId, byteSize: upload.byteSize };
  } catch (error) {
    await discardUploadRef(context, upload).catch(() => undefined);
    throw error;
  }
}
