
import 'server-only';
import { randomUUID } from 'node:crypto';
import { aclReadTransaction } from '@/lib/acl-transaction';
import { database, withTransaction, type Transaction } from '@/lib/database';
import { captureOperationalError } from '@/lib/observability/report';
import { storageKey } from '@/lib/storage';
import { appendSignAudit, isSignAuditIntact, readSignAudit } from './audit';
import { enqueueSignDownloads } from './delivery';
import { signEmailOrigin } from './emails';
import { signFinalize, SignProcessorError, type SignFinalizeInput, type SignFinalizeResult, type SignProcessorCode } from './processor';
import { readCopyRecipients, readEnvelope, readFields, readSigners, unixSeconds, type EnvelopeKey } from './records';
import { pinSignSeal, readPinnedSignSeal, signSealConfiguration } from './seal';
import { processNextSignVaultArchive } from './vault-archive';

const LEASE_SECONDS = 180;
const RETRY_SECONDS = [60, 300, 900, 1_800];
const MAX_ATTEMPTS = RETRY_SECONDS.length + 1;
const retryable = new Set<SignProcessorCode>(['SIGN_BUSY', 'SIGN_TIMEOUT', 'SIGN_PROCESSOR_UNAVAILABLE', 'SIGN_STORAGE_UNAVAILABLE']);


type Job = {
  office_id: string; envelope_id: string; id: string; attempts: number; exhausted: boolean; lease_token: string; signing_time: string;
  seal_identity_id: string | null; seal_configuration_hash: string;
  signed_pdf_key: string; certificate_key: string; recipient_certificate_key: string;
};

export async function enqueueSignFinalization(tx: Transaction, key: EnvelopeKey, signingTime: string) {
  const seal = await pinSignSeal(tx);
  const objectId = key.envelopeId.slice('env-'.length);
  const output = () => storageKey(key.officeId, objectId, 'pdf');
  await tx.prepare(`INSERT INTO sign_finalization_job (id,office_id,envelope_id,signing_time,seal_identity_id,seal_configuration_hash,
    signed_pdf_key,certificate_key,recipient_certificate_key) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(randomUUID(), key.officeId, key.envelopeId, signingTime, seal.id, seal.hash, output(), output(), output());
}

// An office purge takes the exclusive form of this lock before collecting storage keys.
export async function lockSignFinalizationForPurge(tx: Transaction, officeId: string) {
  await tx.prepare("SELECT pg_advisory_xact_lock(hashtextextended('lume:sign-finalization:' || current_schema() || ':' || ?,0))").get(officeId);
}

async function claimSignJob(scope?: EnvelopeKey) {
  return database.prepare(`WITH candidate AS (
    SELECT office_id,id,attempts FROM sign_finalization_job
    WHERE ((status='queued' AND run_after<=CURRENT_TIMESTAMP) OR (status='running' AND lease_until<=CURRENT_TIMESTAMP))
    ${scope ? 'AND office_id=? AND envelope_id=?' : ''}
    ORDER BY run_after,id LIMIT 1 FOR UPDATE SKIP LOCKED
  )
  UPDATE sign_finalization_job j SET status='running', lease_token=?, lease_until=clock_timestamp()+make_interval(secs=>?),
    attempts=LEAST(j.attempts+1,?::integer)
  FROM candidate c WHERE j.office_id=c.office_id AND j.id=c.id
  RETURNING j.office_id,j.envelope_id,j.id,j.attempts,j.lease_token,j.signing_time,j.seal_identity_id,
    j.seal_configuration_hash,j.signed_pdf_key,j.certificate_key,j.recipient_certificate_key,c.attempts>=?::integer AS exhausted`)
    .get<Job>(...(scope ? [scope.officeId, scope.envelopeId] : []), randomUUID(), LEASE_SECONDS, MAX_ATTEMPTS, MAX_ATTEMPTS);
}

async function processorInput(tx: Transaction, key: EnvelopeKey, job: Job): Promise<SignFinalizeInput> {
  const config = signSealConfiguration();
  if (config.hash !== job.seal_configuration_hash || config.external !== (job.seal_identity_id === null)) {
    throw new SignProcessorError('SIGN_SEAL_UNAVAILABLE');
  }
  const sealIdentity = job.seal_identity_id ? await readPinnedSignSeal(tx, job.seal_identity_id) : undefined;
  if (job.seal_identity_id && !sealIdentity) throw new SignProcessorError('SIGN_SEAL_UNAVAILABLE');
  const envelope = await readEnvelope(tx, key);
  const signers = await readSigners(tx, key);
  const fields = await readFields(tx, key);
  const audit = await readSignAudit(tx, key);
  const copyRecipients = await readCopyRecipients(tx, key);
  if (envelope.status !== 'finalizing' || signers.some(signer => signer.status !== 'signed') || !audit.length || !isSignAuditIntact(key, audit)) {
    throw new SignProcessorError('SIGN_INPUT_INVALID');
  }

  return {
    envelope: { id: envelope.id, title: envelope.title, status: 'finalizing',
      sourcePdfFilename: envelope.source_pdf_filename, sourcePdfHash: envelope.source_pdf_sha256 },
    sourcePdfKey: envelope.source_pdf_key,
    signers: signers.map(signer => ({ id: signer.id, name: signer.name, email: signer.email, signOrder: signer.sign_order + 1,
      status: signer.status, signedAt: signer.signed_at ? unixSeconds(signer.signed_at) : null })),
    fields: fields.map(field => ({
      id: field.id, signerId: field.signer_id, page: field.page, type: field.type,
      x: field.x, y: field.y, width: field.width, height: field.height, value: field.value, checked: field.checked,
      inputMethod: field.input_method, imageKey: field.image_key, submittedAt: field.submitted_at ? unixSeconds(field.submitted_at) : null,
    })),
    images: fields.flatMap(field => field.image_key && field.image_sha256 ? [{ key: field.image_key, sha256: field.image_sha256 }] : []),
    // Eventos da fila entram na trilha, mas não mudam a entrada dos recibos já gravados.
    auditEvents: audit.filter(({ event }) => event !== 'finalization_failed' && event !== 'finalization_retried')
      .map(({ id, event, actorType, actorEmail, ipAddress, userAgent, createdAt, metadata }) =>
      ({ id, event, actorType, actorEmail, ipAddress, userAgent, createdAt: unixSeconds(createdAt), metadata })),
    copyRecipients: copyRecipients.map(({ name, email }) => ({ name, email })),
    includeAuditTrail: true,
    verifyUrl: `${signEmailOrigin()}/verify`,
    sealIdentity,
    signingTime: unixSeconds(job.signing_time),
    outputs: { signedPdf: job.signed_pdf_key, certificate: job.certificate_key, recipientCertificate: job.recipient_certificate_key },
  };
}

async function completeSignJob(tx: Transaction, key: EnvelopeKey, job: Job, result: SignFinalizeResult) {
  const { signedPdf, certificate, recipientCertificate } = result;
  const updated = await tx.prepare(`UPDATE sign_finalization_job SET status='completed', lease_token=NULL, lease_until=NULL,
    signed_pdf_sha256=?, signed_pdf_size=?, certificate_sha256=?, certificate_size=?,
    recipient_certificate_sha256=?, recipient_certificate_size=?, finished_at=clock_timestamp(), last_error_code=NULL
    WHERE office_id=? AND id=? AND status='running' AND lease_token=? AND lease_until>clock_timestamp()`)
    .run(signedPdf.sha256, signedPdf.byteSize, certificate.sha256, certificate.byteSize, recipientCertificate.sha256,
      recipientCertificate.byteSize, key.officeId, job.id, job.lease_token);
  if (!updated.changes) return;

  const completed = await tx.prepare(`UPDATE sign_envelope SET status='completed', completed_at=clock_timestamp(),
    updated_at=clock_timestamp(), version=version+1 WHERE office_id=? AND id=? AND status='finalizing'
    RETURNING completed_at`).get<{ completed_at: string }>(key.officeId, key.envelopeId);
  if (!completed) throw new SignProcessorError('SIGN_INPUT_INVALID');
  await enqueueSignDownloads(tx, key, completed.completed_at);
  await appendSignAudit(tx, key, { event: 'completed', actorType: 'system', metadata: {
    signedPdfSha256: signedPdf.sha256, certificateSha256: certificate.sha256, recipientCertificateSha256: recipientCertificate.sha256,
  } }, completed.completed_at);
  return true;
}

async function failSignJob(tx: Transaction, key: EnvelopeKey, job: Job, code: SignProcessorCode) {
  const delay = retryable.has(code) ? RETRY_SECONDS[job.attempts - 1] : undefined;
  const updated = await tx.prepare(`UPDATE sign_finalization_job SET status=?, lease_token=NULL, lease_until=NULL,
    run_after=clock_timestamp()+make_interval(secs=>?), last_error_code=?, finished_at=CASE WHEN ? THEN clock_timestamp() END
    WHERE office_id=? AND id=? AND status='running' AND lease_token=? AND lease_until>clock_timestamp()`)
    .run(delay === undefined ? 'failed' : 'queued', delay ?? 0, code, delay === undefined, key.officeId, job.id, job.lease_token);
  if (updated.changes && delay === undefined) {
    await appendSignAudit(tx, key, { event: 'finalization_failed', actorType: 'system', metadata: { code } });
    captureOperationalError(new SignProcessorError(code), 'sign.finalization.failed', { code });
  }
}

export async function processNextSignFinalization(scope?: EnvelopeKey): Promise<boolean> {
  const job = await claimSignJob(scope);
  if (!job) return false;
  const key = { officeId: job.office_id, envelopeId: job.envelope_id };
  const completed = await withTransaction(async tx => {
    await tx.prepare("SELECT pg_advisory_xact_lock_shared(hashtextextended('lume:sign-finalization:' || current_schema() || ':' || ?,0))").get(key.officeId);
    if (!await tx.prepare(`SELECT 1 FROM sign_finalization_job WHERE office_id=? AND id=? AND status='running'
      AND lease_token=? AND lease_until>clock_timestamp()`).get(key.officeId, job.id, job.lease_token)) return;
    let result: SignFinalizeResult;
    try {
      if (job.exhausted) throw new SignProcessorError('SIGN_TIMEOUT');
      const input = await processorInput(tx, key, job);
      result = await signFinalize(input);
      if (result.signedPdf.key !== input.outputs.signedPdf || result.certificate.key !== input.outputs.certificate
        || result.recipientCertificate.key !== input.outputs.recipientCertificate) throw new SignProcessorError('SIGN_OUTPUT_CONFLICT');
    } catch (error) {
      if (!(error instanceof SignProcessorError)) throw error;
      await failSignJob(tx, key, job, error.code);
      return;
    }
    return completeSignJob(tx, key, job, result);
  });
  if (completed) await processNextSignVaultArchive(key);
  return true;
}

export async function drainSignFinalizations() {
  const deadline = Date.now() + 45_000;
  let processed = false;
  for (let i = 0; i < 6 && Date.now() < deadline; i++) {
    if (!await processNextSignFinalization()) break;
    processed = true;
  }
  return processed;
}

export async function expireSignEnvelopes(limit = 50) {
  return aclReadTransaction(async tx => {
    const due = await tx.prepare(`SELECT office_id,id FROM sign_envelope WHERE status IN ('sent','in_progress')
      AND expires_at<=clock_timestamp() ORDER BY expires_at,id LIMIT ? FOR UPDATE SKIP LOCKED`).all<{ office_id: string; id: string }>(limit);
    for (const row of due) {
      await tx.prepare(`UPDATE sign_envelope SET status='expired',expired_at=clock_timestamp(),
        updated_at=clock_timestamp(),version=version+1 WHERE office_id=? AND id=?`).run(row.office_id, row.id);
      await appendSignAudit(tx, { officeId: row.office_id, envelopeId: row.id }, { event: 'expired', actorType: 'system' });
    }
    return due.length;
  });
}
