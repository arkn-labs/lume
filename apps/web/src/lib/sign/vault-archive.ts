import 'server-only';
import { z } from 'zod';
import { aclReadTransaction } from '@/lib/acl-transaction';
import type { WorkspaceContext } from '@/lib/application/context';
import { copyIntoVault } from '@/lib/application/vault-service';
import { PDF_MIME } from '@/lib/artifact-file';
import { requirePortalCase } from '@/lib/client-portal/cases';
import { personPolicy } from '@/lib/content-policy';
import { database, type Transaction } from '@/lib/database';
import { captureOperationalError } from '@/lib/observability/report';
import { recordAudit } from '@/lib/office-audit/record';
import { auditRequestFrom } from '@/lib/office-audit/request';
import { appendSignAudit } from './audit';
import { SignProcessorError } from './processor-contract';
import {
  EnvelopeError, invalidEnvelopeState, readEnvelope, readVerifiedSignObject, requireSignOffice, type EnvelopeKey,
} from './records';

const hasArchiveCase = `EXISTS (SELECT 1 FROM vault_case c
  JOIN crm_client_case cc ON cc.office_id=c.office_id AND cc.case_id=c.id
  WHERE c.office_id=e.office_id AND c.id=e.case_id AND c.deleted_at IS NULL AND cc.client_id=e.client_id)`;

type ArchiveDocuments = { signedDocumentId: string | null; certificateDocumentId: string | null };
type VaultArchive = ArchiveDocuments & { status: 'queued' | 'pending' | 'archived'; archivedAt: string | null };

export async function readSignVaultArchive(tx: Transaction, key: EnvelopeKey, userId: string) {
  const row = await tx.prepare(`SELECT
    CASE WHEN e.vault_archived_at IS NOT NULL THEN 'archived' WHEN ${hasArchiveCase} THEN 'queued' ELSE 'pending' END AS status,
    e.vault_archived_at AS "archivedAt",
    CASE WHEN lume_vault_visible(e.vault_signed_document_id,?) THEN e.vault_signed_document_id END AS "signedDocumentId",
    CASE WHEN lume_vault_visible(e.vault_certificate_document_id,?) THEN e.vault_certificate_document_id END AS "certificateDocumentId"
    FROM sign_envelope e WHERE e.office_id=? AND e.id=? AND e.status='completed'`)
    .get<VaultArchive>(userId, userId, key.officeId, key.envelopeId);
  return row ?? null;
}

type ArchiveJob = EnvelopeKey & ArchiveDocuments & {
  userId: string; clientId: string; caseId: string; title: string;
  signed_pdf_key: string; signed_pdf_sha256: string; signed_pdf_size: number;
  certificate_key: string; certificate_sha256: string; certificate_size: number;
};

async function claimSignVaultArchive(scope?: EnvelopeKey) {
  return database.prepare(`WITH candidate AS (
    SELECT e.office_id,e.id,m.user_id,j.signed_pdf_key,j.signed_pdf_sha256,j.signed_pdf_size,
      j.certificate_key,j.certificate_sha256,j.certificate_size
    FROM sign_envelope e
    JOIN sign_finalization_job j ON j.office_id=e.office_id AND j.envelope_id=e.id AND j.status='completed'
    JOIN office_member m ON m.office_id=e.office_id
    WHERE e.status='completed' AND e.vault_archived_at IS NULL AND e.case_id IS NOT NULL AND ${hasArchiveCase}
      AND coalesce(e.vault_archive_retry_at,e.completed_at)<=CURRENT_TIMESTAMP
      ${scope ? 'AND e.office_id=? AND e.id=?' : ''}
    ORDER BY coalesce(e.vault_archive_retry_at,e.completed_at),e.id LIMIT 1 FOR UPDATE OF e SKIP LOCKED
  )
  UPDATE sign_envelope e SET vault_archive_retry_at=clock_timestamp()+interval '1 minute' FROM candidate c
  WHERE e.office_id=c.office_id AND e.id=c.id
  RETURNING e.office_id AS "officeId",e.id AS "envelopeId",c.user_id AS "userId",e.client_id AS "clientId",
    e.case_id AS "caseId",e.title,e.vault_signed_document_id AS "signedDocumentId",
    e.vault_certificate_document_id AS "certificateDocumentId",
    c.signed_pdf_key,c.signed_pdf_sha256,c.signed_pdf_size,c.certificate_key,c.certificate_sha256,c.certificate_size`)
    .get<ArchiveJob>(...(scope ? [scope.officeId, scope.envelopeId] : []));
}

type ArchiveKind = 'signed' | 'certificate';

async function recordArchiveCopy(tx: Transaction, job: ArchiveJob, kind: ArchiveKind, documentId: string) {
  const [column, other] = kind === 'signed'
    ? ['vault_signed_document_id', 'vault_certificate_document_id']
    : ['vault_certificate_document_id', 'vault_signed_document_id'];
  const documents = await tx.prepare(`UPDATE sign_envelope SET ${column}=?,
    vault_archived_at=CASE WHEN ${other} IS NOT NULL THEN clock_timestamp() END,
    vault_archive_retry_at=CASE WHEN ${other} IS NULL THEN vault_archive_retry_at END
    WHERE office_id=? AND id=? AND ${column} IS NULL
    RETURNING vault_signed_document_id AS "signedDocumentId",vault_certificate_document_id AS "certificateDocumentId"`)
    .get<ArchiveDocuments>(documentId, job.officeId, job.envelopeId);
  if (!documents) throw new Error('SIGN_VAULT_ARCHIVE_CONFLICT');
  if (!documents.signedDocumentId || !documents.certificateDocumentId) return;

  await appendSignAudit(tx, { officeId: job.officeId, envelopeId: job.envelopeId }, {
    event: 'archived_to_vault', actorType: 'system', metadata: documents,
  });
  await recordAudit(tx, {
    officeId: job.officeId, action: 'sign.envelope_archived_to_vault', actorKind: 'system', request: auditRequestFrom(null),
    resource: { kind: 'sign_envelope', id: job.envelopeId, label: job.title, caseId: job.caseId }, details: documents,
  });
}

async function archiveSignCopy(job: ArchiveJob, kind: ArchiveKind) {
  const internal = kind === 'certificate';
  const name = `${job.title} — ${internal ? 'certificado de assinatura' : 'assinado'}.pdf`;
  const artifact = internal
    ? { key: job.certificate_key, digest: job.certificate_sha256, size: job.certificate_size }
    : { key: job.signed_pdf_key, digest: job.signed_pdf_sha256, size: job.signed_pdf_size };
  const context = { officeId: job.officeId, userId: job.userId };
  const policy = { ...personPolicy(name, ''), digest: artifact.digest, owners: internal ? [job.userId] : [] };
  await copyIntoVault(context, { scope: 'case', caseId: job.caseId }, {
    identity: ['sign-envelope', job.envelopeId, kind], name, mimeType: PDF_MIME, extension: '.pdf', policy,
    bytes: () => readVerifiedSignObject(job.officeId, artifact.key, artifact.digest, artifact.size),
    authorize: async tx => {
      const envelope = await readEnvelope(tx, job, true);
      if (envelope.status !== 'completed' || envelope.case_id !== job.caseId) throw new Error('SIGN_VAULT_ARCHIVE_CONFLICT');
      await requirePortalCase(context, job.clientId, job.caseId, tx);
    },
    onCreate: (tx, documentId) => recordArchiveCopy(tx, job, kind, documentId),
  });
}

export async function processNextSignVaultArchive(scope?: EnvelopeKey) {
  let claimed = false;
  try {
    const job = await claimSignVaultArchive(scope);
    if (!job) return false;
    claimed = true;
    if (!job.signedDocumentId) await archiveSignCopy(job, 'signed');
    if (!job.certificateDocumentId) await archiveSignCopy(job, 'certificate');
  } catch (error) {
    const code = error instanceof SignProcessorError ? error.code
      : error instanceof EnvelopeError && error.code === 'SIGN_ARTIFACT_INTEGRITY' ? error.code
      : 'SIGN_VAULT_ARCHIVE_FAILED';
    captureOperationalError(new Error(code), 'sign.vault-archive', { code });
  }
  return claimed;
}

export async function drainSignVaultArchives() {
  const deadline = Date.now() + 15_000;
  let processed = false;
  for (let i = 0; i < 4 && Date.now() < deadline; i++) {
    if (!await processNextSignVaultArchive()) break;
    processed = true;
  }
  return processed;
}

const vaultCaseInput = z.strictObject({ caseId: z.string().trim().min(1).max(64) });

/**
 * "Salvar no Cofre" on a completed envelope whose archive is pending (no case, or one deleted or unlinked
 * from the client): files both copies in a case of the client chosen by the office, then archives now.
 * Idempotent: an envelope already archived, or already bound to a valid case, keeps its case and only
 * gets another archive attempt. Returns the archive as the envelope detail shows it.
 */
export async function fileSignEnvelopeInVault(context: WorkspaceContext, envelopeId: string, raw: unknown) {
  const { caseId } = vaultCaseInput.parse(raw);
  const key = { officeId: context.officeId, envelopeId };
  await aclReadTransaction(async tx => {
    await requireSignOffice(context, tx);
    const row = await readEnvelope(tx, key, true);
    if (row.status !== 'completed') throw invalidEnvelopeState();
    if ((await readSignVaultArchive(tx, key, context.userId))?.status !== 'pending') return;
    await requirePortalCase(context, row.client_id, caseId, tx);
    await tx.prepare(`UPDATE sign_envelope SET case_id=?,vault_archive_retry_at=NULL,version=version+1,updated_at=clock_timestamp()
      WHERE office_id=? AND id=?`).run(caseId, key.officeId, envelopeId);
    await recordAudit(tx, {
      officeId: key.officeId, action: 'sign.envelope_vault_case_chosen', actorKind: 'owner', actorUserId: context.userId,
      sessionId: context.sessionId, resource: { kind: 'sign_envelope', id: envelopeId, label: row.title, caseId },
    });
  });
  await processNextSignVaultArchive(key);
  return aclReadTransaction(tx => readSignVaultArchive(tx, key, context.userId));
}
