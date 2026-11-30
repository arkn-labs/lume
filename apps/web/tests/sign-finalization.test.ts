import { testDb, testStorageRoot } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';

import { withTransaction } from '../src/lib/database';
import { isSignAuditIntact } from '../src/lib/sign/audit';
import { downloadSignEnvelope } from '../src/lib/sign/downloads';
import { voidSignEnvelope } from '../src/lib/sign/envelopes';
import { processNextSignFinalization } from '../src/lib/sign/finalization';
import { signOutputReceiptKey } from '../src/lib/sign/processor';
import { pinSignSeal } from '../src/lib/sign/seal';
import { lookupSignedPdfHash } from '../src/lib/sign/verification';
import { recordSignerAction } from '../src/lib/sign/signing';
import {
  type Office, fieldOf, pngBytes, sentEnvelope, sha256, signAsExternal, signWorld, sourcePdfBytes, trail, until, replaceObject, sharedRecordingStorage,
} from './support/sign-envelope-fixture';
import { extractPdfText } from './support/sign-pdf-text';

/*
 * Front B3a: the finalization queue on the local Node path. The real engine signs into the test's
 * own storage; a recording wrapper around that storage makes one write fail, as a transient R2
 * failure would, and pauses a read to hold a runner inside its transaction.
 */

let storage: Awaited<ReturnType<typeof sharedRecordingStorage>>;
test.before(async () => { storage = await sharedRecordingStorage(testStorageRoot); });

type Job = {
  id: string; status: string; attempts: number; run_after: string; lease_token: string | null; lease_until: string | null;
  signing_time: string; seal_identity_id: string | null; seal_configuration_hash: string; signed_pdf_key: string; certificate_key: string;
  recipient_certificate_key: string; last_error_code: string | null; finished_at: string | null;
  signed_pdf_sha256: string | null; certificate_sha256: string | null; recipient_certificate_sha256: string | null;
  signed_pdf_size: number | null; certificate_size: number | null; recipient_certificate_size: number | null; due_in: number;
};
const job = async (envelopeId: string) => (await testDb.prepare(`SELECT *, EXTRACT(EPOCH FROM run_after-clock_timestamp())::float8 AS due_in
  FROM sign_finalization_job WHERE envelope_id=?`).get<Job>(envelopeId))!;
const envelopeStatus = async (envelopeId: string) =>
  (await testDb.prepare('SELECT status FROM sign_envelope WHERE id=?').get<{ status: string }>(envelopeId))!.status;
const makeDue = (envelopeId: string) => testDb.prepare('UPDATE sign_finalization_job SET run_after=clock_timestamp() WHERE envelope_id=?').run(envelopeId);

let world: Awaited<ReturnType<typeof signWorld>>;
let office: Office;
let clientId: string;

/** An envelope whose signers all signed: finalizing, with one queued job. */
async function finalizing({ drawn = false } = {}) {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza', order: 0 }, { name: 'Bruno Lima', order: 1 }],
    { copyRecipients: [{ name: 'Contadora', email: 'contadora@copia.test' }] });
  const [first, second] = sent.plan.signers;
  await signAsExternal(sent.key, first, fieldOf(sent.plan, first.id), sent.sha256);
  if (drawn) {
    await recordSignerAction(async () => ({ ...sent.key, signerId: second.id, method: 'email_code' as const }), {
      action: 'sign', consent: true, sourceSha256: sent.sha256,
      fields: [{ kind: 'drawn', fieldId: fieldOf(sent.plan, second.id).id, pngBase64: pngBytes(16, 8).toString('base64') }],
    });
  } else {
    await signAsExternal(sent.key, second, fieldOf(sent.plan, second.id), sent.sha256);
  }
  assert.equal(await envelopeStatus(sent.key.envelopeId), 'finalizing');
  return sent;
}

test.before(async () => {
  world = await signWorld();
  office = await world.office();
  clientId = await world.client(office);
});

test('the installation seal is created lazily, exactly once, when several finalizations ask for it at once', { timeout: 120_000 }, async () => {
  const count = async () => (await testDb.prepare('SELECT count(*)::int AS n FROM sign_seal_identity').get<{ n: number }>())!.n;
  assert.equal(await count(), 0, 'no seal before the first finalization');
  const pinned = await Promise.all([1, 2, 3].map(() => withTransaction(tx => pinSignSeal(tx))));
  assert.equal(new Set(pinned.map(seal => seal.id)).size, 1, 'every caller gets the same seal');
  assert.ok(pinned[0].id);
  assert.equal(await count(), 1);
  assert.equal((await withTransaction(tx => pinSignSeal(tx))).id, pinned[0].id);
  assert.equal(await count(), 1);
});

test('a finalization completes the envelope with hashes and sizes that match the stored artifacts', { timeout: 120_000 }, async () => {
  const { key } = await finalizing({ drawn: true });
  const queued = await job(key.envelopeId);
  assert.deepEqual([queued.status, queued.attempts, queued.lease_token], ['queued', 0, null]);
  assert.ok(queued.seal_identity_id, 'the job pins the installation seal');

  assert.equal(await processNextSignFinalization(key), true);
  const done = await job(key.envelopeId);
  assert.deepEqual([done.status, done.attempts, done.last_error_code, done.lease_token], ['completed', 1, null, null]);
  assert.ok(done.finished_at);
  assert.equal(done.signing_time, queued.signing_time);
  for (const [name, hash, size] of [
    ['signed_pdf_key', done.signed_pdf_sha256, done.signed_pdf_size],
    ['certificate_key', done.certificate_sha256, done.certificate_size],
    ['recipient_certificate_key', done.recipient_certificate_sha256, done.recipient_certificate_size],
  ] as const) {
    const bytes = await storage.read(done[name]);
    assert.ok(bytes, `${name} is stored`);
    assert.equal(sha256(bytes), hash, name);
    assert.equal(bytes.length, size, name);
    assert.equal(bytes.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(await storage.read(signOutputReceiptKey(done[name])), `${name} has its receipt`);
  }
  assert.equal(await envelopeStatus(key.envelopeId), 'completed');
  const events = await trail(key);
  const completed = events.at(-1)!;
  assert.equal(completed.event, 'completed');
  assert.equal(completed.actorType, 'system');
  assert.deepEqual(completed.metadata, {
    signedPdfSha256: done.signed_pdf_sha256, certificateSha256: done.certificate_sha256, recipientCertificateSha256: done.recipient_certificate_sha256,
  });
  assert.ok(isSignAuditIntact(key, events));

  const signed = await downloadSignEnvelope(office, key.envelopeId, 'signed');
  assert.equal(sha256(signed.bytes), done.signed_pdf_sha256);
  const certificate = await downloadSignEnvelope(office, key.envelopeId, 'certificate');
  assert.equal(sha256(certificate.bytes), done.certificate_sha256);
  const certText = (await extractPdfText(certificate.bytes)).replace(/\s+/g, ' ');
  assert.ok(certText.includes('1. Ana Souza'), `expected 1-based first signer: ${certText}`);
  assert.ok(certText.includes('2. Bruno Lima'), `expected 1-based second signer: ${certText}`);
  assert.ok(certText.includes('/verify'), `expected /verify URL in certificate: ${certText}`);
  const lookup = await lookupSignedPdfHash(done.signed_pdf_sha256);
  assert.equal(lookup.registered, true);
  assert.equal(await processNextSignFinalization(key), false, 'a completed job is not claimed again');

  await replaceObject(storage, done.signed_pdf_key, await sourcePdfBytes('PDF trocado'));
  await assert.rejects(downloadSignEnvelope(office, key.envelopeId, 'signed'), { code: 'SIGN_ARTIFACT_INTEGRITY' },
    'a stored artifact that no longer matches its hash is not served');
});

test('a transient failure is retried after the backoff with the same signing time, seal and output keys', { timeout: 120_000 }, async () => {
  const { key } = await finalizing();
  const queued = await job(key.envelopeId);
  // The receipt of the second output fails: the first output's receipt is already written with
  // this attempt's fingerprint, so a retry with any other input would end in SIGN_OUTPUT_CONFLICT.
  storage.failNextWrite(signOutputReceiptKey(queued.certificate_key));
  assert.equal(await processNextSignFinalization(key), true);
  const retry = await job(key.envelopeId);
  assert.deepEqual([retry.status, retry.attempts, retry.last_error_code, retry.lease_token, retry.finished_at],
    ['queued', 1, 'SIGN_STORAGE_UNAVAILABLE', null, null]);
  assert.ok(retry.due_in > 55 && retry.due_in <= 60, `first backoff is 60 s, got ${retry.due_in}`);
  const firstReceipt = await storage.read(signOutputReceiptKey(queued.signed_pdf_key));
  assert.ok(firstReceipt, 'the first output was reserved');
  assert.equal(await envelopeStatus(key.envelopeId), 'finalizing');
  assert.equal(await processNextSignFinalization(key), false, 'not due before the backoff');

  await makeDue(key.envelopeId);
  assert.equal(await processNextSignFinalization(key), true);
  const done = await job(key.envelopeId);
  assert.deepEqual([done.status, done.attempts, done.last_error_code], ['completed', 2, null]);
  for (const column of ['signing_time', 'seal_identity_id', 'seal_configuration_hash', 'signed_pdf_key', 'certificate_key', 'recipient_certificate_key'] as const) {
    assert.equal(done[column], queued[column], column);
  }
  assert.deepEqual(await storage.read(signOutputReceiptKey(queued.signed_pdf_key)), firstReceipt, 'the retry had the same fingerprint');
  assert.equal(await envelopeStatus(key.envelopeId), 'completed');
  const events = (await trail(key)).map(event => event.event);
  assert.ok(!events.includes('finalization_failed'), 'a retried failure is not a failure of the envelope');
  assert.equal(events.filter(event => event === 'completed').length, 1);
});

test('five transient failures in a row fail the job with its error code; the office can then void', { timeout: 120_000 }, async () => {
  const { key, envelope } = await finalizing();
  const { signed_pdf_key } = await job(key.envelopeId);
  const backoff = [60, 300, 900, 1_800];
  for (let attempt = 1; attempt <= 5; attempt++) {
    storage.failNextWrite(signOutputReceiptKey(signed_pdf_key));
    assert.equal(await processNextSignFinalization(key), true, `attempt ${attempt}`);
    const row = await job(key.envelopeId);
    assert.equal(row.attempts, attempt);
    assert.equal(row.last_error_code, 'SIGN_STORAGE_UNAVAILABLE');
    if (attempt < 5) {
      assert.equal(row.status, 'queued');
      assert.ok(row.due_in > backoff[attempt - 1] - 5 && row.due_in <= backoff[attempt - 1], `backoff ${attempt}: ${row.due_in}`);
      await makeDue(key.envelopeId);
    } else {
      assert.equal(row.status, 'failed');
      assert.ok(row.finished_at);
    }
  }
  assert.equal(await processNextSignFinalization(key), false, 'a failed job is not claimed');
  assert.equal(await envelopeStatus(key.envelopeId), 'finalizing');
  const events = await trail(key);
  assert.deepEqual(events.filter(event => event.event === 'finalization_failed').map(event => event.metadata), [{ code: 'SIGN_STORAGE_UNAVAILABLE' }]);
  assert.ok(isSignAuditIntact(key, events));

  const version = (await testDb.prepare('SELECT version FROM sign_envelope WHERE id=?').get<{ version: number }>(key.envelopeId))!.version;
  assert.ok(version > envelope.version);
  const voided = await voidSignEnvelope(office, key.envelopeId, { version, reason: 'Finalização falhou.' });
  assert.equal(voided.status, 'voided');
});

test('an input error fails the job on the first attempt', { timeout: 120_000 }, async () => {
  const { key } = await finalizing();
  const { source_pdf_key } = (await testDb.prepare('SELECT source_pdf_key FROM sign_envelope WHERE id=?').get<{ source_pdf_key: string }>(key.envelopeId))!;
  await replaceObject(storage, source_pdf_key, await sourcePdfBytes('Outro conteúdo'));
  assert.equal(await processNextSignFinalization(key), true);
  const row = await job(key.envelopeId);
  assert.deepEqual([row.status, row.attempts, row.last_error_code], ['failed', 1, 'SIGN_INPUT_INVALID']);
  assert.ok(row.finished_at);
  assert.equal((await trail(key)).at(-1)?.event, 'finalization_failed');
});

test('two runners claim a job once; a runner skips a locked job instead of waiting', { timeout: 120_000 }, async () => {
  const { key } = await finalizing();
  const claimed = await Promise.all([processNextSignFinalization(key), processNextSignFinalization(key)]);
  assert.deepEqual(claimed.sort(), [false, true]);
  const row = await job(key.envelopeId);
  assert.deepEqual([row.status, row.attempts], ['completed', 1]);
  assert.equal((await trail(key)).filter(event => event.event === 'completed').length, 1);

  const locked = await finalizing();
  const gate = Promise.withResolvers<void>();
  const held = Promise.withResolvers<void>();
  const holder = withTransaction(async tx => {
    await tx.prepare('SELECT 1 FROM sign_finalization_job WHERE office_id=? AND envelope_id=? FOR UPDATE').get(locked.key.officeId, locked.key.envelopeId);
    held.resolve();
    await gate.promise;
  });
  await held.promise;
  try {
    const skipped = await Promise.race([
      processNextSignFinalization(locked.key),
      new Promise<'blocked'>(resolve => setTimeout(() => resolve('blocked'), 5_000)),
    ]);
    assert.equal(skipped, false, 'SKIP LOCKED: the runner finds nothing rather than waiting');
  } finally {
    gate.resolve();
    await holder;
  }
  assert.equal((await job(locked.key.envelopeId)).attempts, 0);
  assert.equal(await processNextSignFinalization(locked.key), true);
  assert.equal((await job(locked.key.envelopeId)).status, 'completed');
});

test('an expired lease is reclaimed by another runner and only the new lease completes the job', { timeout: 120_000 }, async () => {
  const { key } = await finalizing();
  const { source_pdf_key } = (await testDb.prepare('SELECT source_pdf_key FROM sign_envelope WHERE id=?').get<{ source_pdf_key: string }>(key.envelopeId))!;
  const hold = storage.holdReads(source_pdf_key);
  const first = processNextSignFinalization(key);
  let second: Promise<boolean> | undefined;
  try {
    await hold.reached;
    const claimedFirst = await job(key.envelopeId);
    assert.deepEqual([claimedFirst.status, claimedFirst.attempts], ['running', 1]);
    // The first runner is paused inside the engine; its lease runs out.
    await testDb.prepare("UPDATE sign_finalization_job SET lease_until=clock_timestamp()-interval '1 second' WHERE envelope_id=?").run(key.envelopeId);
    second = processNextSignFinalization(key);
    await until(async () => (await job(key.envelopeId)).attempts === 2, 'the second runner claims the expired lease');
    const reclaimed = await job(key.envelopeId);
    assert.notEqual(reclaimed.lease_token, claimedFirst.lease_token);
    assert.equal(reclaimed.signing_time, claimedFirst.signing_time);
  } finally {
    hold.release();
  }
  assert.deepEqual(await Promise.all([first, second!]), [true, true]);
  const row = await job(key.envelopeId);
  assert.deepEqual([row.status, row.attempts, row.lease_token], ['completed', 2, null]);
  const events = await trail(key);
  assert.equal(events.filter(event => event.event === 'completed').length, 1, 'the stale lease writes nothing');
  assert.ok(isSignAuditIntact(key, events));
  assert.equal(sha256((await storage.read(row.signed_pdf_key))!), row.signed_pdf_sha256);

  // A runner that died during the fifth attempt leaves an expired lease: the next claim fails the job.
  const crashed = await finalizing();
  await testDb.prepare(`UPDATE sign_finalization_job SET status='running', attempts=5, lease_token=gen_random_uuid()::text,
    lease_until=clock_timestamp()-interval '1 second' WHERE envelope_id=?`).run(crashed.key.envelopeId);
  assert.equal(await processNextSignFinalization(crashed.key), true);
  const exhausted = await job(crashed.key.envelopeId);
  assert.deepEqual([exhausted.status, exhausted.attempts, exhausted.last_error_code], ['failed', 5, 'SIGN_TIMEOUT']);
  assert.equal((await storage.read(exhausted.signed_pdf_key)), null, 'the exhausted job did not run the engine again');
});
