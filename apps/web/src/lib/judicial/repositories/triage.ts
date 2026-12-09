import 'server-only';
import { randomUUID } from 'node:crypto';
import { database, type Transaction } from '@/lib/database';
import { moduleAccess } from '@/lib/billing/modules';
import { hasAcceptedCurrent } from '@/lib/legal-acceptance';

/** A link must match the exact proceeding; the collector's fallback link is not authority. */
const publicationLink = `p.link_id=l.id AND p.office_id=l.office_id
  AND p.installation_id=l.installation_id AND p.cnj_number=l.cnj_number`;
const sourceAuthority = `l.status='active' AND l.confirmation='confirmed'
  AND l.cnj_number IS NOT NULL AND i.enabled=1 AND i.purpose='publications'
  AND i.permission_ai='permitido' AND i.permission_cache='permitido' AND i.permission_query='permitido'`;
const caseAuthority = `c.deleted_at IS NULL AND c.lume_enabled AND c.created_by=o.user_id`;

/** A correction itself may supersede an original even when collected silently or without consent.
 * Corrections of the same original are ordered by first observation, not by replay. */
const currentRevision = `NOT EXISTS (
  SELECT 1 FROM judicial_publication newer
  WHERE newer.office_id=p.office_id AND newer.installation_id=p.installation_id
    AND newer.cnj_number=p.cnj_number AND (
      newer.supersedes_id=p.id OR
      (newer.supersedes_id=p.supersedes_id AND (newer.created_at,newer.id)>(p.created_at,p.id))
    )
)`;

export async function publicationsModuleOpen(officeId: string, db: Transaction, userId: string | null = null) {
  return (await moduleAccess(officeId, db, userId)).some(item => item.module === 'publications' && item.open);
}

export async function canUseTriageAi(db: Transaction, userId: string) {
  return await hasAcceptedCurrent(db, userId, 'terms') && await hasAcceptedCurrent(db, userId, 'ai_notice');
}

/** Called only at the publication event, in the transaction that stores its evidence. */
export async function enqueuePublicationTriage(
  db: Transaction, officeId: string, publicationId: string, watchUserId: string | null = null,
): Promise<void> {
  const grant = await db.prepare(`SELECT o.case_id,o.user_id,o.generation,l.id AS link_id,
      c.triage_policy_version AS case_policy,l.triage_policy_version AS link_policy,i.triage_policy_version AS source_policy
    FROM judicial_publication p
    JOIN judicial_case_link l ON ${publicationLink}
    JOIN judicial_source_installation i ON i.id=l.installation_id
    JOIN vault_case c ON c.id=l.case_id AND c.office_id=l.office_id
    JOIN judicial_triage_opt_in o ON o.office_id=c.office_id AND o.case_id=c.id AND o.user_id=c.created_by
    JOIN office_member m ON m.office_id=o.office_id AND m.user_id=o.user_id
    WHERE p.office_id=? AND p.id=? AND (?::text IS NULL OR o.user_id=?) AND o.enabled
      AND ${sourceAuthority} AND ${caseAuthority} AND ${currentRevision}`)
    .get<{ case_id: string; user_id: string; generation: string; link_id: string;
      case_policy: number; link_policy: number; source_policy: number }>(
      officeId, publicationId, watchUserId, watchUserId,
    );
  if (!grant || !await publicationsModuleOpen(officeId, db, grant.user_id) || !await canUseTriageAi(db, grant.user_id)) return;
  await db.prepare(`INSERT INTO judicial_triage_job(id,office_id,case_id,user_id,generation,publication_id,link_id,
      case_policy_version,link_policy_version,source_policy_version)
    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(office_id,case_id,user_id,publication_id) DO NOTHING`)
    .run(randomUUID(), officeId, grant.case_id, grant.user_id, grant.generation,
      publicationId, grant.link_id, grant.case_policy, grant.link_policy, grant.source_policy);
}

export type TriageJob = {
  id: string; office_id: string; case_id: string; user_id: string; attempts: number; lease_token: string;
  exhausted: boolean;
};

export async function claimPublicationTriage(): Promise<TriageJob | undefined> {
  return database.prepare(`WITH candidate AS (
    SELECT id,attempts FROM judicial_triage_job
    WHERE (state='queued' AND available_at<=clock_timestamp()) OR (state='running' AND lease_until<=clock_timestamp())
    ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
  )
  UPDATE judicial_triage_job j SET state='running',lease_token=?,lease_until=clock_timestamp()+interval '2 minutes',
    attempts=LEAST(j.attempts+1,3)
  FROM candidate WHERE j.id=candidate.id
  RETURNING j.id,j.office_id,j.case_id,j.user_id,j.attempts,j.lease_token,candidate.attempts>=3 AS exhausted`)
    .get<TriageJob>(randomUUID());
}

const authorizedPublication = `
  FROM judicial_triage_job j
  JOIN judicial_triage_opt_in o ON o.office_id=j.office_id AND o.case_id=j.case_id
    AND o.user_id=j.user_id
  JOIN office_member m ON m.office_id=o.office_id AND m.user_id=o.user_id
  JOIN vault_case c ON c.id=o.case_id AND c.office_id=o.office_id
  JOIN judicial_publication p ON p.id=j.publication_id AND p.office_id=j.office_id
  JOIN judicial_case_link l ON l.id=j.link_id AND l.case_id=c.id AND ${publicationLink}
  JOIN judicial_source_installation i ON i.id=l.installation_id
`;
const currentAuthority = `${sourceAuthority} AND ${caseAuthority} AND ${currentRevision}
  AND j.case_policy_version=c.triage_policy_version AND j.link_policy_version=l.triage_policy_version
  AND j.source_policy_version=i.triage_policy_version`;
export const ownedTriageLease = `state='running' AND lease_token=? AND lease_until>clock_timestamp()`;

type TriageSource = {
  body: string; revision_kind: 'original' | 'errata' | 'republication'; supersedes_id: string | null;
  previous_body: string | null; case_name: string; case_description: string | null;
  communication_kind: string | null; document_kind: string | null; made_available_on: string | null;
  published_on: string | null;
};

export async function liveTriageSource(db: Transaction, job: TriageJob) {
  if (!await publicationsModuleOpen(job.office_id, db, job.user_id) || !await canUseTriageAi(db, job.user_id)) return undefined;
  // Lock editable authority at the admission/result boundaries, never across a provider request.
  return db.prepare(`SELECT LEFT(p.body,16001) AS body,p.revision_kind,p.supersedes_id,
    LEFT(prior.body,8001) AS previous_body,c.name AS case_name,c.description AS case_description,
    p.communication_kind,p.document_kind,p.made_available_on,p.published_on
    ${authorizedPublication}
    LEFT JOIN judicial_publication prior ON prior.id=p.supersedes_id AND prior.office_id=p.office_id
      AND prior.link_id=p.link_id AND prior.installation_id=p.installation_id AND prior.cnj_number=p.cnj_number
    WHERE j.id=? AND j.${ownedTriageLease} AND j.expires_at>clock_timestamp() AND ${currentAuthority}
      AND o.enabled AND o.generation=j.generation
    FOR SHARE OF o,m,c,l,i`).get<TriageSource>(job.id, job.lease_token);
}

export type TriageResult = {
  status: 'prepared' | 'no_action' | 'needs_review';
  summary: string; recommendation: string; sourceExcerpt: string; preparedText: string | null;
};

export async function readTriageResults(db: Transaction, officeId: string, caseId: string, userId: string) {
  const rows = await db.prepare(`SELECT j.id,j.publication_id,j.result,j.completed_at
    ${authorizedPublication}
    WHERE j.office_id=? AND j.case_id=? AND j.user_id=? AND j.state='completed' AND ${currentAuthority}
    ORDER BY j.completed_at DESC,j.id DESC LIMIT 50`)
    .all<{ id: string; publication_id: string; result: TriageResult; completed_at: string }>(officeId, caseId, userId);
  return rows.map(row => ({
    id: row.id,
    publicationId: row.publication_id,
    ...row.result,
    createdAt: new Date(row.completed_at).toISOString(),
  }));
}
