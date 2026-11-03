import 'server-only';
import { type Transaction } from './database';
import { aclReadTransaction } from './acl-transaction';
import { caseAccess } from './collaboration/access';
import { artifactPolicy, assertPolicyAccess, pagePolicy } from './content-policy';
import { documentHref } from '@k5/contracts/document-ref';
import { CapabilityError } from './capabilities/errors';
import type { Owner } from './ai-store';

export type CaseArtifact = { id: string; title: string; version: number; updatedAt: string; href: string; place: 'private' | 'vault' | 'case-page'; conversationId?: string | null; released?: boolean };

export type ArtifactCase = { caseId: string; caseName: string };

export async function caseArtifacts(owner: Owner, caseId: string, tx?: Transaction): Promise<CaseArtifact[]> {
  if (!tx) return aclReadTransaction(reader => caseArtifacts(owner, caseId, reader));
  const access = await caseAccess(owner.userId, caseId, tx);
  const originals = await tx.prepare(`SELECT a.id,a.title,a.version,a.updated_at AS "updatedAt",a.conversation_id AS "conversationId",EXISTS (SELECT 1 FROM case_page released WHERE released.source_artifact_id=a.id AND released.case_id=?) AS released FROM ai_artifact a
    WHERE a.office_id=? AND a.user_id=? AND (
      EXISTS (SELECT 1 FROM jsonb_array_elements(a.content_policy->'guards') g
        WHERE g->>'caseId'=? OR (g->>'kind'='case' AND g->>'id'=?)
          OR (g->>'kind'='document' AND EXISTS (SELECT 1 FROM vault_document source WHERE source.id=g->>'id' AND source.case_id=?)))
      OR EXISTS (SELECT 1 FROM vault_agent_origin o JOIN vault_document d ON d.id=o.document_id
        WHERE o.source_id=a.id AND o.user_id=? AND o.source_kind IN ('artifact_pdf','artifact_docx')
          AND d.case_id=? AND d.deleted_at IS NULL AND lume_vault_visible(d.id,?)))
    ORDER BY a.updated_at DESC`).all<{ id: string; title: string; version: number; updatedAt: string; conversationId: string | null; released: boolean }>(caseId, owner.officeId, owner.userId, caseId, caseId, caseId, owner.userId, caseId, owner.userId);
  const items: CaseArtifact[] = [];
  for (const row of originals) {
    try {
      await assertPolicyAccess(owner.userId, await artifactPolicy(owner, row.id, tx), tx);
      items.push({ ...row, released: Boolean((row as { released?: boolean }).released), updatedAt: String(row.updatedAt), href: `/app/documents/${encodeURIComponent(row.id)}`, place: 'private' });
    } catch (error) { if (!(error instanceof CapabilityError && error.code === 'NOT_FOUND')) throw error; }
  }
  const copies = await tx.prepare(`SELECT d.id,d.original_name AS title,d.updated_at AS "updatedAt",
      (SELECT o.source_version FROM vault_agent_origin o WHERE o.document_id=d.id) AS version
    FROM vault_document d WHERE d.office_id=? AND d.case_id=? AND d.deleted_at IS NULL
      AND lume_vault_visible(d.id,?) AND EXISTS (SELECT 1 FROM vault_agent_origin o
        WHERE o.document_id=d.id AND o.source_kind IN ('artifact_pdf','artifact_docx'))
    ORDER BY d.updated_at DESC`).all<{ id: string; title: string; version: number; updatedAt: string }>(access.officeId, caseId, owner.userId);
  const pageRows = await tx.prepare(`SELECT id,title,content,version,updated_at AS "updatedAt",folder_id AS "folderId",source_dependencies,content_policy FROM case_page
      WHERE office_id=? AND case_id=? AND source_artifact_id IS NOT NULL ORDER BY updated_at DESC`)
    .all<{ id: string; title: string; content: string; version: number; updatedAt: string; folderId: string | null; source_dependencies: unknown; content_policy: unknown }>(access.officeId, caseId);
  const pages: CaseArtifact[] = [];
  for (const row of pageRows) {
    try {
      if (row.folderId) {
        const folder = await tx.prepare('SELECT vault_folder_visible(?,?) AS visible').get<{ visible: boolean }>(row.folderId, owner.userId);
        if (!folder?.visible) continue;
      }
      await assertPolicyAccess(owner.userId, await pagePolicy(row, tx), tx);
      pages.push({ id: row.id, title: row.title, version: row.version, updatedAt: String(row.updatedAt), href: documentHref({ kind: 'case-page', caseId, id: row.id }), place: 'case-page' });
    } catch (error) { if (!(error instanceof CapabilityError && error.code === 'NOT_FOUND')) throw error; }
  }
  return [...items, ...copies.map(row => ({ ...row, updatedAt: String(row.updatedAt), href: `/app/vault/files/${encodeURIComponent(row.id)}`, place: 'vault' as const })), ...pages]
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

/**
 * The case a Lume document belongs to, by the same links `caseArtifacts` reads in reverse: a case
 * guard on the document, a guard on a Cofre file of the case, or a copy saved in the case. The
 * artifact and the case are both scoped by the person's session, never by a client-supplied office.
 */
export async function artifactCaseId(owner: Owner, artifactId: string, tx?: Transaction): Promise<ArtifactCase | null> {
  if (!tx) return aclReadTransaction(reader => artifactCaseId(owner, artifactId, reader));
  try {
    await assertPolicyAccess(owner.userId, await artifactPolicy(owner, artifactId, tx), tx);
  } catch (error) {
    if (error instanceof CapabilityError && error.code === 'NOT_FOUND') return null;
    throw error;
  }
  const rows = await tx.prepare(`SELECT c.id AS "caseId", c.name AS "caseName" FROM vault_case c
    WHERE c.deleted_at IS NULL AND (
      EXISTS (SELECT 1 FROM ai_artifact a, jsonb_array_elements(a.content_policy->'guards') g
        WHERE a.id=? AND a.office_id=? AND a.user_id=?
          AND (g->>'caseId'=c.id OR (g->>'kind'='case' AND g->>'id'=c.id)
            OR (g->>'kind'='document' AND EXISTS (SELECT 1 FROM vault_document source
              WHERE source.id=g->>'id' AND source.case_id=c.id AND source.office_id=c.office_id))))
      OR EXISTS (SELECT 1 FROM vault_agent_origin o JOIN vault_document d ON d.id=o.document_id
        WHERE o.source_id=? AND o.user_id=? AND o.source_kind IN ('artifact_pdf','artifact_docx')
          AND d.case_id=c.id AND d.deleted_at IS NULL AND lume_vault_visible(d.id,?)))
    ORDER BY c.updated_at DESC`).all<{ caseId: string; caseName: string }>(artifactId, owner.officeId, owner.userId, artifactId, owner.userId, owner.userId);
  for (const row of rows) {
    try {
      await caseAccess(owner.userId, row.caseId, tx);
      return { caseId: row.caseId, caseName: row.caseName };
    } catch (error) {
      if (!(error instanceof CapabilityError && error.code === 'NOT_FOUND')) throw error;
    }
  }
  return null;
}
