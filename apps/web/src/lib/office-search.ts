import 'server-only';
import { database } from './database';
import { assertCapabilityAllowed, type WorkspaceContext } from './application/context';
import { getClient, getActivity } from './application/agenda-service';
import { getArtifact } from './application/artifacts-service';
import { getDocument } from './application/vault-service';
import { getPage } from './case-pages/service';
import { getCaseTask } from './case-tasks/service';
import { caseAccess, contextForCase, documentAccess } from './collaboration/access';
import { findVaultCase } from './vault';
import { capabilityModules, lockedModules } from './billing/modules';
import { findCaseLink } from './judicial/repositories/links';
import { formatCnjNumber } from './judicial/normalization/cnj';
import type { OfficeSearchHit } from './office-search-contract';
import { clientHref, officeHref, taskHref } from '@/lib/office-routes';

type Candidate = { id: string; kind: string; case_id: string | null };

/**
 * Processes match on their number alone. A query shaped like a number (digits and its punctuation,
 * at least 4 digits) compares digits only, so "0001130-82.2026" and "0001130822026" find the same
 * CNJ; any other query compares as text against a native number, which may carry letters.
 */
function processQuery(q: string) {
  const digits = q.replace(/\D/g, '');
  return digits.length >= 4 && /^[\d\s./-]+$/.test(q) ? { digits, text: '' } : { digits: '', text: q };
}

export async function searchOffice(context: WorkspaceContext, query: string): Promise<{ hits: OfficeSearchHit[] }> {
  await assertCapabilityAllowed(context, 'k5_ui_open_resource');
  const q = query.trim();
  if (q.length < 2) return { hits: [] };
  // Processos is an extra module: while it is locked to the office no process is a candidate, as the
  // case's own processes view refuses it. Only the case's own office sees its links (`l.office_id`).
  const processes = !(await lockedModules(context.officeId, undefined, context.userId)).includes(capabilityModules.judicial!);
  const number = processQuery(q);
  const candidates = await database.prepare(`
    (SELECT id,'client' AS kind,NULL::text AS case_id FROM crm_client WHERE office_id=? AND strpos(lume_fold(name),lume_fold(?))>0 ORDER BY name,id LIMIT 20)
    UNION ALL (SELECT u.id,'associate',NULL FROM office_associate a JOIN "user" u ON u.id=a.user_id WHERE a.office_id=? AND strpos(lume_fold(u.name || ' ' || u.email),lume_fold(?))>0 ORDER BY u.name,u.id LIMIT 20)
    UNION ALL (SELECT c.id,'case',c.id FROM vault_case c WHERE deleted_at IS NULL AND strpos(lume_fold(name),lume_fold(?))>0 AND
      (office_id=? OR EXISTS(SELECT 1 FROM case_participant p WHERE p.case_id=c.id AND p.user_id=? AND p.revoked_at IS NULL)) ORDER BY updated_at DESC,id LIMIT 20)
    ${processes ? `UNION ALL (SELECT l.id,'process',l.case_id FROM judicial_case_link l JOIN vault_case c ON c.id=l.case_id AND c.office_id=l.office_id
      WHERE l.office_id=? AND l.status='active' AND c.deleted_at IS NULL AND (CASE WHEN ?::text<>''
        THEN strpos(regexp_replace(COALESCE(l.cnj_number,''),'[^0-9]','','g'),?)>0 OR strpos(regexp_replace(COALESCE(l.native_number,''),'[^0-9]','','g'),?)>0
        ELSE strpos(lume_fold(COALESCE(l.native_number,'')),lume_fold(?))>0 END)
      ORDER BY l.created_at DESC,l.id DESC LIMIT 20)` : ''}
    UNION ALL (SELECT id,'file',case_id FROM vault_document WHERE deleted_at IS NULL AND lume_vault_visible(id,?) AND strpos(lume_fold(original_name),lume_fold(?))>0 ORDER BY updated_at DESC,id LIMIT 20)
    UNION ALL (SELECT p.id,'page',p.case_id FROM case_page p JOIN vault_case c ON c.id=p.case_id WHERE c.deleted_at IS NULL AND strpos(lume_fold(p.title),lume_fold(?))>0
      AND (c.office_id=? OR EXISTS(SELECT 1 FROM case_participant m WHERE m.case_id=c.id AND m.user_id=? AND m.revoked_at IS NULL))
      AND (p.folder_id IS NULL OR vault_folder_visible(p.folder_id,?)) ORDER BY p.updated_at DESC,p.id LIMIT 20)
    UNION ALL (SELECT id,'draft',NULL FROM ai_artifact WHERE office_id=? AND user_id=? AND strpos(lume_fold(title),lume_fold(?))>0 ORDER BY updated_at DESC,id LIMIT 20)
    UNION ALL (SELECT id,'task',case_id FROM agenda_activity WHERE kind='task' AND lume_activity_visible(id,?) AND strpos(lume_fold(title),lume_fold(?))>0 ORDER BY updated_at DESC,id LIMIT 20)
  `).all<Candidate>(context.officeId,q,context.officeId,q,q,context.officeId,context.userId,
    ...(processes ? [context.officeId,number.digits,number.digits,number.digits,number.text] : []),
    context.userId,q,q,context.officeId,context.userId,context.userId,context.officeId,context.userId,q,context.userId,q);
  const hits: OfficeSearchHit[] = [];
  for (const item of candidates) {
    context.signal?.throwIfAborted();
    try {
      if (item.kind === 'client') {
        await assertCapabilityAllowed(context, 'k5_crm_get_client');
        const { client } = await getClient(context, { clientId: item.id });
        hits.push({ kind:'client',id:item.id,label:client.name,href:clientHref(item.id) });
      } else if (item.kind === 'associate') {
        await assertCapabilityAllowed(context, 'k5_collaboration_get');
        const person = await database.prepare('SELECT u.name FROM office_associate a JOIN "user" u ON u.id=a.user_id WHERE a.office_id=? AND u.id=?').get<{name:string}>(context.officeId,item.id);
        if (person) hits.push({kind:'associate',id:item.id,label:person.name,href:officeHref('associates',{associate:item.id})});
      } else if (item.kind === 'case') {
        const access = await caseAccess(context.userId,item.id);
        const record = await findVaultCase(access.officeId,item.id,context.userId);
        if (record) hits.push({kind:'case',id:item.id,label:record.name,href:`/app/vault/cases/${encodeURIComponent(item.id)}`});
      } else if (item.kind === 'process') {
        // The case's processes view reads through k5_judicial_list_links in the person's own office, active
        // links only (rejected ones included, as the view lists them), and only for the case's owner.
        await assertCapabilityAllowed(context,'k5_judicial_list_links');
        const link = await findCaseLink(context.officeId,item.id);
        if (link?.status === 'active') {
          const access = await caseAccess(context.userId,link.caseId);
          const record = access.owner && access.officeId === context.officeId ? await findVaultCase(access.officeId,link.caseId,context.userId) : undefined;
          if (record) hits.push({
            kind:'process',id:link.id,label:link.cnjNumber ? formatCnjNumber(link.cnjNumber) : link.nativeNumber ?? 'Sem número',
            caseId:link.caseId,caseName:record.name,href:`/app/vault/cases/${encodeURIComponent(link.caseId)}?section=processes`,
          });
        }
      } else if (item.kind === 'file') {
        const scoped = await documentAccess(context,item.id);
        await assertCapabilityAllowed(scoped,'k5_vault_get_document');
        const { document } = await getDocument(scoped,{documentId:item.id});
        hits.push({kind:'document',documentKind:'file',id:item.id,label:document.name,href:`/app/vault/files/${encodeURIComponent(item.id)}`});
      } else if (item.kind === 'page' && item.case_id) {
        const { page } = await getPage(await contextForCase(context,item.case_id),{caseId:item.case_id,pageId:item.id});
        hits.push({kind:'document',documentKind:'page',id:item.id,label:page.title,href:`/app/vault/cases/${encodeURIComponent(item.case_id)}/pages/${encodeURIComponent(item.id)}`});
      } else if (item.kind === 'draft') {
        await assertCapabilityAllowed(context,'k5_artifacts_get');
        const { artifact } = await getArtifact(context,{artifactId:item.id});
        hits.push({kind:'document',documentKind:'draft',id:item.id,label:artifact.title,href:`/app/documents/${encodeURIComponent(item.id)}`});
      } else if (item.kind === 'task') {
        const task = item.case_id
          ? (await getCaseTask(await contextForCase(context,item.case_id),{caseId:item.case_id,activityId:item.id})).task
          : (await getActivity(context,{activityId:item.id})).activity;
        hits.push({kind:'task',id:item.id,label:task.title,href:item.case_id ? `/app/vault/cases/${encodeURIComponent(item.case_id)}?section=tasks&task=${encodeURIComponent(item.id)}` : taskHref(item.id)});
      }
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN'))) throw error;
    }
  }
  return { hits: hits.slice(0,50) };
}
