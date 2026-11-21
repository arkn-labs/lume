import { testDb, testStorageRoot } from './test-setup';
import './support/sign-public-fixture';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { purgeOffice, requestOfficeDeletion } from '../src/lib/office-deletion';
import { getSignEnvelope } from '../src/lib/sign/envelopes';
import { processNextSignFinalization } from '../src/lib/sign/finalization';
import { processNextSignVaultArchive } from '../src/lib/sign/vault-archive';
import {
  type Office, fieldOf, replaceObject, sentEnvelope, sharedRecordingStorage, signAsExternal, signWorld, sourcePdfBytes, trail,
} from './support/sign-envelope-fixture';

/*
 * Front B5a: after completion the signed PDF and the internal certificate are copied into the
 * envelope's case in the Cofre, once, with the SHA-256 of the finalization outputs. Without a valid
 * case the copy stays pending; a failure leaves only the missing copy for the next run.
 */

let storage: Awaited<ReturnType<typeof sharedRecordingStorage>>;
let world: Awaited<ReturnType<typeof signWorld>>;
let office: Office;

test.before(async () => {
  storage = await sharedRecordingStorage(testStorageRoot);
  world = await signWorld();
  office = await world.office();
});

const slow = { timeout: 120_000 };
type Job = { signed_pdf_key: string; signed_pdf_sha256: string; certificate_key: string; certificate_sha256: string; recipient_certificate_sha256: string };
type Archive = { vault_signed_document_id: string | null; vault_certificate_document_id: string | null; vault_archived_at: string | null; retry_in: number | null };
const archive = async (envelopeId: string) => (await testDb.prepare(`SELECT vault_signed_document_id,vault_certificate_document_id,vault_archived_at,
  EXTRACT(EPOCH FROM vault_archive_retry_at-clock_timestamp())::float8 AS retry_in FROM sign_envelope WHERE id=?`).get<Archive>(envelopeId))!;
const caseDocuments = (officeId: string, caseId: string) => testDb.prepare(`SELECT id,original_name,sha256,stored_name FROM vault_document
  WHERE office_id=? AND case_id=? AND deleted_at IS NULL ORDER BY original_name`).all<{ id: string; original_name: string; sha256: string; stored_name: string }>(officeId, caseId);
const unlink = (context: Office, caseId: string) => testDb.prepare('DELETE FROM crm_client_case WHERE office_id=? AND case_id=?').run(context.officeId, caseId);
const relink = (context: Office, clientId: string, caseId: string) =>
  testDb.prepare('INSERT INTO crm_client_case(office_id,client_id,case_id) VALUES(?,?,?)').run(context.officeId, clientId, caseId);
const archivedEvents = async (key: { officeId: string; envelopeId: string }) => (await trail(key)).filter(event => event.event === 'archived_to_vault');

/**
 * A completed envelope in a case of its client. With `holdArchive`, the case is unlinked while the
 * envelope completes, so the copy is still to be made when the test hands it back.
 */
async function completed(context: Office, { holdArchive = false } = {}) {
  const clientId = await world.client(context);
  const caseId = await world.linkedCase(context, clientId, `Caso ${randomUUID()}`);
  const sent = await sentEnvelope(context, clientId, [{ name: 'Ana Souza' }], { caseId });
  const [ana] = sent.plan.signers;
  await signAsExternal(sent.key, ana, fieldOf(sent.plan, ana.id), sent.sha256);
  if (holdArchive) await unlink(context, caseId);
  assert.equal(await processNextSignFinalization(sent.key), true);
  const job = (await testDb.prepare(`SELECT signed_pdf_key,signed_pdf_sha256,certificate_key,certificate_sha256,recipient_certificate_sha256
    FROM sign_finalization_job WHERE envelope_id=? AND status='completed'`).get<Job>(sent.key.envelopeId))!;
  assert.ok(job, 'the envelope completed');
  return { sent, clientId, caseId, job };
}

test('after completion, the case gets the signed PDF and the internal certificate, with the finalization SHA-256', slow, async () => {
  const { sent, caseId, job } = await completed(office);
  const documents = await caseDocuments(office.officeId, caseId);
  assert.deepEqual(documents.map(document => document.original_name),
    ['Contrato de honorários — assinado.pdf', 'Contrato de honorários — certificado de assinatura.pdf']);
  assert.deepEqual(documents.map(document => document.sha256), [job.signed_pdf_sha256, job.certificate_sha256]);
  assert.ok(!documents.some(document => document.sha256 === job.recipient_certificate_sha256), 'not the recipient certificate');
  assert.ok(!documents.some(document => [job.signed_pdf_key, job.certificate_key].includes(document.stored_name)), 'the Cofre keeps its own copies');

  const row = await archive(sent.key.envelopeId);
  assert.deepEqual([row.vault_signed_document_id, row.vault_certificate_document_id], documents.map(document => document.id));
  assert.ok(row.vault_archived_at);
  const events = await archivedEvents(sent.key);
  assert.deepEqual(events.map(event => event.metadata), [{ signedDocumentId: documents[0].id, certificateDocumentId: documents[1].id }]);
  const officeAudit = await testDb.prepare(`SELECT count(*)::int AS n FROM office_audit_event WHERE office_id=? AND action='sign.envelope_archived_to_vault'`)
    .get<{ n: number }>(office.officeId);
  assert.equal(officeAudit!.n, 1);

  const detail = await getSignEnvelope(office, sent.key.envelopeId);
  assert.deepEqual(detail.vaultArchive, { status: 'archived', archivedAt: detail.vaultArchive!.archivedAt,
    signedDocumentId: documents[0].id, certificateDocumentId: documents[1].id });
  assert.equal(new Date(String(detail.vaultArchive!.archivedAt)).toISOString(), new Date(row.vault_archived_at!).toISOString());

  assert.equal(await processNextSignVaultArchive(sent.key), false, 'nothing left to archive');
  assert.equal((await caseDocuments(office.officeId, caseId)).length, 2);
});

test('concurrent runners and repeated runs create no duplicate', slow, async () => {
  const { sent, clientId, caseId } = await completed(office, { holdArchive: true });
  assert.equal((await getSignEnvelope(office, sent.key.envelopeId)).vaultArchive?.status, 'pending');
  await relink(office, clientId, caseId);
  assert.equal((await getSignEnvelope(office, sent.key.envelopeId)).vaultArchive?.status, 'queued');
  const claimed = await Promise.all([1, 2, 3, 4].map(() => processNextSignVaultArchive(sent.key)));
  assert.equal(claimed.filter(Boolean).length, 1, 'one runner claims it');
  assert.equal((await caseDocuments(office.officeId, caseId)).length, 2);
  await testDb.prepare('UPDATE sign_envelope SET vault_archive_retry_at=NULL WHERE id=?').run(sent.key.envelopeId);
  await Promise.all([processNextSignVaultArchive(sent.key), processNextSignVaultArchive()]);
  assert.equal((await caseDocuments(office.officeId, caseId)).length, 2, 'still two');
  assert.equal((await archivedEvents(sent.key)).length, 1);
});

test('a failure on the second copy keeps the first and leaves only the second for the next run', slow, async () => {
  const { sent, clientId, caseId, job } = await completed(office, { holdArchive: true });
  const certificate = (await storage.read(job.certificate_key))!;
  await replaceObject(storage, job.certificate_key, await sourcePdfBytes('Certificado adulterado'));
  await relink(office, clientId, caseId);
  assert.equal(await processNextSignVaultArchive(sent.key), true);
  const half = await archive(sent.key.envelopeId);
  assert.ok(half.vault_signed_document_id, 'the signed PDF was copied');
  assert.deepEqual([half.vault_certificate_document_id, half.vault_archived_at], [null, null]);
  assert.ok(half.retry_in! > 55 && half.retry_in! <= 60, `retried in a minute, got ${half.retry_in}`);
  assert.deepEqual((await caseDocuments(office.officeId, caseId)).map(document => document.sha256), [job.signed_pdf_sha256]);
  assert.equal((await getSignEnvelope(office, sent.key.envelopeId)).vaultArchive?.status, 'queued');
  assert.equal(await processNextSignVaultArchive(sent.key), false, 'not before the minute');

  await replaceObject(storage, job.certificate_key, certificate);
  await testDb.prepare('UPDATE sign_envelope SET vault_archive_retry_at=clock_timestamp() WHERE id=?').run(sent.key.envelopeId);
  assert.equal(await processNextSignVaultArchive(sent.key), true);
  const done = await archive(sent.key.envelopeId);
  assert.equal(done.vault_signed_document_id, half.vault_signed_document_id, 'the first copy is kept as it was');
  assert.ok(done.vault_certificate_document_id && done.vault_archived_at);
  assert.deepEqual((await caseDocuments(office.officeId, caseId)).map(document => document.sha256), [job.signed_pdf_sha256, job.certificate_sha256]);
  assert.equal((await archivedEvents(sent.key)).length, 1);
});

test('without a valid case the archive stays pending and nothing is copied', slow, async () => {
  const clientId = await world.client(office);
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }]);
  const [ana] = sent.plan.signers;
  await signAsExternal(sent.key, ana, fieldOf(sent.plan, ana.id), sent.sha256);
  assert.equal((await getSignEnvelope(office, sent.key.envelopeId)).vaultArchive, null, 'no archive state before completion');
  assert.equal(await processNextSignFinalization(sent.key), true);
  assert.deepEqual((await getSignEnvelope(office, sent.key.envelopeId)).vaultArchive,
    { status: 'pending', archivedAt: null, signedDocumentId: null, certificateDocumentId: null }, 'no case');
  assert.equal(await processNextSignVaultArchive(sent.key), false);

  const unlinked = await completed(office, { holdArchive: true });
  assert.equal((await getSignEnvelope(office, unlinked.sent.key.envelopeId)).vaultArchive?.status, 'pending', 'a case of another client');
  const other = await world.client(office);
  await relink(office, other, unlinked.caseId);
  assert.equal((await getSignEnvelope(office, unlinked.sent.key.envelopeId)).vaultArchive?.status, 'pending', 'linked to another client');
  assert.equal(await processNextSignVaultArchive(unlinked.sent.key), false);
  assert.deepEqual(await caseDocuments(office.officeId, unlinked.caseId), []);

  const deleted = await completed(office, { holdArchive: true });
  await relink(office, deleted.clientId, deleted.caseId);
  await testDb.prepare('UPDATE vault_case SET deleted_at=clock_timestamp() WHERE office_id=? AND id=?').run(office.officeId, deleted.caseId);
  assert.equal((await getSignEnvelope(office, deleted.sent.key.envelopeId)).vaultArchive?.status, 'pending', 'a deleted case');
  assert.equal(await processNextSignVaultArchive(deleted.sent.key), false);
  assert.deepEqual((await archive(deleted.sent.key.envelopeId)).vault_signed_document_id, null);
});

test('an office purge queues each object once, the archived copies included', { timeout: 180_000 }, async () => {
  const target = await world.office();
  const { caseId, job } = await completed(target);
  const documents = await caseDocuments(target.officeId, caseId);
  assert.equal(documents.length, 2);
  const request = await requestOfficeDeletion(target);
  await purgeOffice(request.id, { dryRun: false });
  const queued = await testDb.prepare(`SELECT target_ref, count(*)::int AS n FROM vault_deletion_queue
    WHERE office_id=? AND target_kind='object' GROUP BY target_ref`).all<{ target_ref: string; n: number }>(target.officeId);
  assert.deepEqual(queued.filter(row => row.n > 1), [], 'no object is queued twice');
  const refs = new Set(queued.map(row => row.target_ref));
  for (const key of [job.signed_pdf_key, job.certificate_key, ...documents.map(document => document.stored_name)]) {
    assert.ok(refs.has(key), `queued: ${key}`);
  }
});
