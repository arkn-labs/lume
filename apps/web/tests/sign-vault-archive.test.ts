import { testDb, testStorageRoot } from './test-setup';
import { bodyOf, origin, randomIp } from './support/sign-public-fixture';
import { requestHeaders } from './support/request-headers';
import './support/next-headers-hook';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { authStore, withPostgres } from '../src/lib/database';
import { purgeOffice, requestOfficeDeletion } from '../src/lib/office-deletion';
import { getSignEnvelope } from '../src/lib/sign/envelopes';
import { processNextSignFinalization } from '../src/lib/sign/finalization';
import { drainSignVaultArchives, fileSignEnvelopeInVault, processNextSignVaultArchive } from '../src/lib/sign/vault-archive';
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
let officeCookie: string;
let pool: Awaited<ReturnType<typeof authStore>>;

test.before(async () => {
  storage = await sharedRecordingStorage(testStorageRoot);
  // The app's own secret, so the office routes' auth accepts the office cookie.
  world = await signWorld({ secret: process.env.BETTER_AUTH_SECRET });
  ({ office, cookie: officeCookie } = await world.officeWithCookie());
  pool = await authStore();
  const backend = globalThis as typeof globalThis & { k5Postgres?: { database: typeof testDb; store: typeof pool } };
  backend.k5Postgres = { database: testDb, store: pool };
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

/*
 * Front B5b, "Salvar no Cofre": the office picks a case of the envelope's client for a pending
 * archive, through the route with a real office session.
 */

async function saveInVault(envelopeId: string, body: unknown, cookie = officeCookie) {
  // Imported after next-headers-hook, so the route's next/headers serves the scoped request headers.
  const { POST: vaultPost } = await import('../src/app/api/sign/envelopes/[envelopeId]/vault/route');
  const headers = new Headers({ origin, cookie, 'content-type': 'application/json', 'x-forwarded-for': randomIp() });
  return withPostgres(pool, () => requestHeaders.run(headers, async () => bodyOf(await vaultPost(
    new Request(`${origin}/api/sign/envelopes/${envelopeId}/vault`, { method: 'POST', headers, body: JSON.stringify(body) }),
    { params: Promise.resolve({ envelopeId }) }))));
}
const refusal = async (reply: Promise<{ status: number; body: Record<string, unknown> }>) => {
  const { status, body } = await reply;
  return { status, code: body.code };
};

type VaultArchiveBody = { status: string; archivedAt: string | null; signedDocumentId: string | null; certificateDocumentId: string | null };
const vaultArchiveOf = (reply: { body: Record<string, unknown> }) => reply.body.vaultArchive as VaultArchiveBody;
const finalJob = async (envelopeId: string) => (await testDb.prepare(`SELECT signed_pdf_key,signed_pdf_sha256,certificate_key,certificate_sha256,
  recipient_certificate_sha256 FROM sign_finalization_job WHERE envelope_id=? AND status='completed'`).get<Job>(envelopeId))!;
const envelopeRow = async (envelopeId: string) => (await testDb.prepare(`SELECT case_id,version,vault_archive_retry_at,vault_signed_document_id,
  vault_certificate_document_id,vault_archived_at,updated_at FROM sign_envelope WHERE id=?`).get<{ case_id: string | null; version: number }>(envelopeId))!;
const caseChosen = (officeId: string, envelopeId: string) => testDb.prepare(`SELECT actor_kind,actor_user_id,resource_kind,resource_label,case_id,session_id
  FROM office_audit_event WHERE office_id=? AND action='sign.envelope_vault_case_chosen' AND resource_id=?`)
  .all<{ actor_kind: string; actor_user_id: string; resource_kind: string; resource_label: string; case_id: string; session_id: string }>(officeId, envelopeId);
/** Everything a refused call must leave as it was. */
const snapshot = async (officeId: string, envelopeId: string) => ({
  envelope: await envelopeRow(envelopeId),
  documents: (await testDb.prepare('SELECT count(*)::int AS n FROM vault_document WHERE office_id=?').get<{ n: number }>(officeId))!.n,
  audit: (await testDb.prepare(`SELECT count(*)::int AS n FROM office_audit_event WHERE office_id=? AND action LIKE 'sign.envelope_%'`)
    .get<{ n: number }>(officeId))!.n,
  trail: (await trail({ officeId, envelopeId })).length,
});

/** A case of the client; a unique name, since cases of the same name are one case. */
const freshCase = (context: Office, clientId: string) => world.linkedCase(context, clientId, `Caso ${randomUUID()}`);

/** A completed envelope created without a case: its archive is pending. */
async function completedWithoutCase(context: Office) {
  const clientId = await world.client(context);
  const sent = await sentEnvelope(context, clientId, [{ name: 'Ana Souza' }]);
  const [ana] = sent.plan.signers;
  await signAsExternal(sent.key, ana, fieldOf(sent.plan, ana.id), sent.sha256);
  assert.equal(await processNextSignFinalization(sent.key), true);
  assert.equal((await getSignEnvelope(context, sent.key.envelopeId)).vaultArchive?.status, 'pending');
  return { sent, clientId, job: await finalJob(sent.key.envelopeId) };
}

test('Salvar no Cofre refuses an envelope that is not completed', slow, async () => {
  const clientId = await world.client(office);
  const caseId = await freshCase(office, clientId);
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }]);
  const before = await snapshot(office.officeId, sent.key.envelopeId);
  assert.deepEqual(await refusal(saveInVault(sent.key.envelopeId, { caseId })), { status: 409, code: 'SIGN_ENVELOPE_STATE' });
  assert.deepEqual(await snapshot(office.officeId, sent.key.envelopeId), before);
});

test('Salvar no Cofre refuses a case it may not use, another office envelope and a shared-case scope, changing nothing', slow, async () => {
  const { sent, clientId } = await completedWithoutCase(office);
  const id = sent.key.envelopeId;
  const before = await snapshot(office.officeId, id);
  const unchanged = async (label: string) => assert.deepEqual(await snapshot(office.officeId, id), before, label);
  const notFound = { status: 404, code: 'SIGN_NOT_FOUND' };

  const otherClientCase = await freshCase(office, await world.client(office));
  assert.deepEqual(await refusal(saveInVault(id, { caseId: otherClientCase })), notFound, 'a case of another client');
  await unchanged('a case of another client');
  assert.deepEqual(await caseDocuments(office.officeId, otherClientCase), []);

  const unlinkedCase = await freshCase(office, clientId);
  await unlink(office, unlinkedCase);
  assert.deepEqual(await refusal(saveInVault(id, { caseId: unlinkedCase })), notFound, 'a case not linked to the client');
  await unchanged('a case not linked to the client');

  const elsewhere = await world.officeWithCookie();
  const foreignCase = await freshCase(elsewhere.office, await world.client(elsewhere.office));
  assert.deepEqual(await refusal(saveInVault(id, { caseId: foreignCase })), notFound, 'a case of another office');
  assert.deepEqual(await refusal(saveInVault(id, { caseId: randomUUID() })), notFound, 'a case that does not exist');
  await unchanged('a case the user cannot access');
  assert.deepEqual(await caseDocuments(elsewhere.office.officeId, foreignCase), []);

  assert.deepEqual(await refusal(saveInVault(id, { caseId: foreignCase }, elsewhere.cookie)),
    { status: 404, code: 'SIGN_ENVELOPE_NOT_FOUND' }, 'another office envelope');
  await unchanged('another office envelope');

  for (const body of [{}, { caseId: '' }, { caseId: unlinkedCase, extra: 1 }]) {
    assert.deepEqual(await refusal(saveInVault(id, body)), { status: 400, code: 'SIGN_INPUT_INVALID' }, JSON.stringify(body));
  }
  await unchanged('an invalid body');

  // The route never builds a shared-case context, so the service is called with one directly.
  const caseId = await freshCase(office, clientId);
  await assert.rejects(fileSignEnvelopeInVault({ ...office, caseScope: { caseId, homeOfficeId: elsewhere.office.officeId } }, id, { caseId }),
    (error: { code?: string; status?: number }) => error.code === 'SIGN_FORBIDDEN' && error.status === 403);
  await unchanged('a shared-case scope');
  assert.deepEqual(await caseDocuments(office.officeId, caseId), []);
});

test('Salvar no Cofre files a pending envelope in the chosen case, archives it and audits the choice', slow, async () => {
  const { sent, clientId, job } = await completedWithoutCase(office);
  const id = sent.key.envelopeId;
  const caseId = await freshCase(office, clientId);
  const { version } = await envelopeRow(id);

  const reply = await saveInVault(id, { caseId });
  assert.equal(reply.status, 200, JSON.stringify(reply.body));
  const documents = await caseDocuments(office.officeId, caseId);
  assert.deepEqual(documents.map(document => document.original_name),
    ['Contrato de honorários — assinado.pdf', 'Contrato de honorários — certificado de assinatura.pdf']);
  assert.deepEqual(documents.map(document => document.sha256), [job.signed_pdf_sha256, job.certificate_sha256]);
  const archived = vaultArchiveOf(reply);
  assert.deepEqual({ ...archived, archivedAt: null },
    { status: 'archived', archivedAt: null, signedDocumentId: documents[0].id, certificateDocumentId: documents[1].id });
  assert.ok(archived.archivedAt);

  const row = await envelopeRow(id);
  assert.equal(row.case_id, caseId);
  assert.equal(row.version, version + 1, 'the version is bumped');
  assert.deepEqual(await caseChosen(office.officeId, id), [{ actor_kind: 'owner', actor_user_id: office.userId, resource_kind: 'sign_envelope',
    resource_label: 'Contrato de honorários', case_id: caseId, session_id: office.sessionId }]);
  assert.equal((await archivedEvents(sent.key)).length, 1);
});

test('Salvar no Cofre is idempotent: repeated and concurrent calls, and an envelope that already has its case', slow, async () => {
  const sequential = await completedWithoutCase(office);
  const caseA = await freshCase(office, sequential.clientId);
  assert.equal(vaultArchiveOf(await saveInVault(sequential.sent.key.envelopeId, { caseId: caseA })).status, 'archived');
  const { version } = await envelopeRow(sequential.sent.key.envelopeId);
  assert.equal(vaultArchiveOf(await saveInVault(sequential.sent.key.envelopeId, { caseId: caseA })).status, 'archived');
  assert.equal((await caseDocuments(office.officeId, caseA)).length, 2, 'sequential: two documents');
  assert.equal((await envelopeRow(sequential.sent.key.envelopeId)).version, version, 'the second call changes nothing');
  assert.equal((await caseChosen(office.officeId, sequential.sent.key.envelopeId)).length, 1);

  const concurrent = await completedWithoutCase(office);
  const caseB = await freshCase(office, concurrent.clientId);
  const replies = await Promise.all([1, 2].map(() => saveInVault(concurrent.sent.key.envelopeId, { caseId: caseB })));
  assert.deepEqual(replies.map(reply => reply.status), [200, 200], JSON.stringify(replies));
  assert.equal((await caseDocuments(office.officeId, caseB)).length, 2, 'concurrent: two documents');
  assert.equal((await caseChosen(office.officeId, concurrent.sent.key.envelopeId)).length, 1);
  assert.equal((await getSignEnvelope(office, concurrent.sent.key.envelopeId)).vaultArchive?.status, 'archived');

  // Already archived: the case stays, nothing is copied to the other case.
  const done = await completed(office);
  const otherCase = await freshCase(office, done.clientId);
  const doneBefore = await envelopeRow(done.sent.key.envelopeId);
  assert.equal(vaultArchiveOf(await saveInVault(done.sent.key.envelopeId, { caseId: otherCase })).status, 'archived');
  assert.deepEqual(await envelopeRow(done.sent.key.envelopeId), doneBefore);
  assert.deepEqual(await caseDocuments(office.officeId, otherCase), []);
  assert.deepEqual(await caseChosen(office.officeId, done.sent.key.envelopeId), []);

  // Queued on a valid case: it keeps that case and is archived there.
  const queued = await completed(office, { holdArchive: true });
  await relink(office, queued.clientId, queued.caseId);
  const alternative = await freshCase(office, queued.clientId);
  assert.equal(vaultArchiveOf(await saveInVault(queued.sent.key.envelopeId, { caseId: alternative })).status, 'archived');
  assert.equal((await envelopeRow(queued.sent.key.envelopeId)).case_id, queued.caseId);
  assert.equal((await caseDocuments(office.officeId, queued.caseId)).length, 2);
  assert.deepEqual(await caseDocuments(office.officeId, alternative), []);
  assert.deepEqual(await caseChosen(office.officeId, queued.sent.key.envelopeId), []);
});

test('a case deleted or unlinked after completion leaves the archive pending; the route files only the missing copies in the new case', slow, async () => {
  // Deleted before any copy: both copies go to the new case.
  const deleted = await completed(office, { holdArchive: true });
  await relink(office, deleted.clientId, deleted.caseId);
  await testDb.prepare('UPDATE vault_case SET deleted_at=clock_timestamp() WHERE office_id=? AND id=?').run(office.officeId, deleted.caseId);
  assert.equal((await getSignEnvelope(office, deleted.sent.key.envelopeId)).vaultArchive?.status, 'pending');
  const replacement = await freshCase(office, deleted.clientId);
  assert.equal(vaultArchiveOf(await saveInVault(deleted.sent.key.envelopeId, { caseId: replacement })).status, 'archived');
  assert.deepEqual((await caseDocuments(office.officeId, replacement)).map(document => document.sha256),
    [deleted.job.signed_pdf_sha256, deleted.job.certificate_sha256]);
  assert.equal((await envelopeRow(deleted.sent.key.envelopeId)).case_id, replacement);

  // Unlinked after the first copy: the new case gets only the certificate.
  const half = await completed(office, { holdArchive: true });
  const certificate = (await storage.read(half.job.certificate_key))!;
  await replaceObject(storage, half.job.certificate_key, await sourcePdfBytes('Certificado adulterado'));
  await relink(office, half.clientId, half.caseId);
  assert.equal(await processNextSignVaultArchive(half.sent.key), true);
  const first = await archive(half.sent.key.envelopeId);
  assert.ok(first.vault_signed_document_id && !first.vault_certificate_document_id);
  await unlink(office, half.caseId);
  assert.equal((await getSignEnvelope(office, half.sent.key.envelopeId)).vaultArchive?.status, 'pending');
  await replaceObject(storage, half.job.certificate_key, certificate);

  const newCase = await freshCase(office, half.clientId);
  assert.equal(vaultArchiveOf(await saveInVault(half.sent.key.envelopeId, { caseId: newCase })).status, 'archived');
  assert.deepEqual((await caseDocuments(office.officeId, newCase)).map(document => document.sha256), [half.job.certificate_sha256], 'only the missing copy');
  assert.deepEqual((await caseDocuments(office.officeId, half.caseId)).map(document => document.sha256), [half.job.signed_pdf_sha256]);
  const done = await archive(half.sent.key.envelopeId);
  assert.equal(done.vault_signed_document_id, first.vault_signed_document_id, 'the first copy is kept');
  assert.ok(done.vault_certificate_document_id && done.vault_archived_at);
  assert.equal((await archivedEvents(half.sent.key)).length, 1);
});

test('a copy failure during Salvar no Cofre answers queued; the drain finishes it', slow, async () => {
  const { sent, clientId, job } = await completedWithoutCase(office);
  const caseId = await freshCase(office, clientId);
  const certificate = (await storage.read(job.certificate_key))!;
  await replaceObject(storage, job.certificate_key, await sourcePdfBytes('Certificado adulterado'));
  const reply = await saveInVault(sent.key.envelopeId, { caseId });
  assert.equal(reply.status, 200, JSON.stringify(reply.body));
  assert.deepEqual(vaultArchiveOf(reply), { status: 'queued', archivedAt: null,
    signedDocumentId: (await archive(sent.key.envelopeId)).vault_signed_document_id, certificateDocumentId: null });
  assert.deepEqual((await caseDocuments(office.officeId, caseId)).map(document => document.sha256), [job.signed_pdf_sha256]);
  assert.equal((await caseChosen(office.officeId, sent.key.envelopeId)).length, 1);

  await replaceObject(storage, job.certificate_key, certificate);
  await testDb.prepare('UPDATE sign_envelope SET vault_archive_retry_at=clock_timestamp() WHERE id=?').run(sent.key.envelopeId);
  for (let i = 0; i < 5 && !(await archive(sent.key.envelopeId)).vault_archived_at; i++) await drainSignVaultArchives();
  assert.deepEqual((await caseDocuments(office.officeId, caseId)).map(document => document.sha256), [job.signed_pdf_sha256, job.certificate_sha256]);
  assert.equal((await getSignEnvelope(office, sent.key.envelopeId)).vaultArchive?.status, 'archived');
  assert.equal((await archivedEvents(sent.key)).length, 1);
});
