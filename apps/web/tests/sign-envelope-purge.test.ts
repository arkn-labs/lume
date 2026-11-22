import { testDb, testStorageRoot } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { makeZip } from 'client-zip';

import { officeExportEntries } from '../src/lib/office-export';
import { purgeOffice, requestOfficeDeletion } from '../src/lib/office-deletion';
import { generateSignThumbnail, voidSignEnvelope } from '../src/lib/sign/envelopes';
import { processNextSignFinalization } from '../src/lib/sign/finalization';
import { actOnPortalSignEnvelope } from '../src/lib/sign/portal';
import { signOutputReceiptKey } from '../src/lib/sign/processor';
import { recordSignerAction } from '../src/lib/sign/signing';
import {
  type Office, fieldOf, pngBytes, sentEnvelope, sha256, signAsExternal, sharedRecordingStorage, signRows, signWorld, until,
} from './support/sign-envelope-fixture';

/*
 * Front B3a: the office purge removes every sign_* row of the office, the append-only trail
 * included, and queues every object it stored; the export carries the records and the three signed
 * artifacts without any secret. A purge waits for a finalization that is running.
 */

let storage: Awaited<ReturnType<typeof sharedRecordingStorage>>;
test.before(async () => { storage = await sharedRecordingStorage(testStorageRoot); });
const slow = { timeout: 180_000 };

/** File names and bytes of a stored (uncompressed) ZIP, read from its central directory. */
function entries(zip: Buffer) {
  const files = new Map<string, Buffer>();
  for (let at = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])); at >= 0; at = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), at + 4)) {
    const nameLength = zip.readUInt16LE(at + 28);
    const name = zip.subarray(at + 46, at + 46 + nameLength).toString('utf8');
    const local = zip.readUInt32LE(at + 42);
    const size = zip.readUInt32LE(at + 20);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    files.set(name, zip.subarray(start, start + size));
  }
  return files;
}

type World = Awaited<ReturnType<typeof signWorld>>;

/**
 * A completed envelope with a portal signer, an external signer who drew the signature, a copy
 * recipient, a thumbnail, an e-mail code row, plus a draft and a voided envelope.
 */
async function signedOffice(w: World) {
  const office = await w.office();
  const c = await w.enroll(office);
  const done = await sentEnvelope(office, c.clientId,
    [{ name: 'Testemunha', order: 0 }, { name: 'Cliente Maria', email: c.email, order: 1, portalAccessId: c.accessId }],
    { portalAccessId: c.accessId, copyRecipients: [{ name: 'Contadora', email: 'contadora@copia.test' }] });
  await generateSignThumbnail(done.key);
  const [witness, client] = done.plan.signers;
  await testDb.prepare(`INSERT INTO sign_email_code (id,office_id,envelope_id,signer_id,code_hash,expires_at)
    VALUES (?,?,?,?,?,clock_timestamp()+interval '10 minutes')`).run(randomUUID(), office.officeId, done.key.envelopeId, witness.id, sha256(randomUUID()));
  await recordSignerAction(async () => ({ ...done.key, signerId: witness.id, method: 'email_code' as const }), {
    action: 'sign', consent: true, sourceSha256: done.sha256,
    fields: [{ kind: 'drawn', fieldId: fieldOf(done.plan, witness.id).id, pngBase64: pngBytes(16, 8).toString('base64') }],
  });
  await actOnPortalSignEnvelope(c.client, c.accessId, done.key.envelopeId,
    { action: 'sign', consent: true, sourceSha256: done.sha256, fields: [{ kind: 'text', fieldId: fieldOf(done.plan, client.id).id, value: 'Cliente Maria' }] });
  assert.equal(await processNextSignFinalization(done.key), true);
  const draft = await sentEnvelope(office, c.clientId, [{}], { send: false });
  const voided = await sentEnvelope(office, c.clientId, [{}]);
  await voidSignEnvelope(office, voided.key.envelopeId, { version: voided.envelope.version, reason: 'Substituído.' });
  return { office, client: c, done, draft, voided };
}

async function storedKeys(officeId: string) {
  const rows = await testDb.prepare(`
    SELECT source_pdf_key AS key, false AS receipt FROM sign_envelope WHERE office_id=?
    UNION ALL SELECT thumbnail_key, true FROM sign_envelope WHERE office_id=?
    UNION ALL SELECT image_key, false FROM sign_field WHERE office_id=? AND image_key IS NOT NULL
    UNION ALL SELECT signed_pdf_key, true FROM sign_finalization_job WHERE office_id=?
    UNION ALL SELECT certificate_key, true FROM sign_finalization_job WHERE office_id=?
    UNION ALL SELECT recipient_certificate_key, true FROM sign_finalization_job WHERE office_id=?`)
    .all<{ key: string; receipt: boolean }>(officeId, officeId, officeId, officeId, officeId, officeId);
  return rows.flatMap(row => row.receipt ? [row.key, signOutputReceiptKey(row.key)] : [row.key]);
}

const queued = async (officeId: string) => new Set((await testDb.prepare(`SELECT target_ref FROM vault_deletion_queue
  WHERE office_id=? AND target_kind='object'`).all<{ target_ref: string }>(officeId)).map(row => row.target_ref));

test('the office export carries the sign records and the three signed artifacts, without keys, token or code hashes', slow, async () => {
  const w = await signWorld();
  const mine = await signedOffice(w);
  const other = await signedOffice(w);
  const { officeId, userId } = mine.office;
  const archive = entries(Buffer.from(await new Response(makeZip(officeExportEntries({ officeId, userId }))).arrayBuffer()));

  const envelopes = archive.get('dados/assinaturas-envelopes.jsonl')!.toString('utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(envelopes.map(row => row.id).sort(), [mine.done.key.envelopeId, mine.draft.key.envelopeId, mine.voided.key.envelopeId].sort());
  for (const file of ['assinaturas-signatarios', 'assinaturas-campos', 'assinaturas-copias', 'assinaturas-auditoria', 'assinaturas-finalizacao']) {
    const text = archive.get(`dados/${file}.jsonl`)?.toString('utf8') ?? '';
    assert.ok(text.includes(mine.done.key.envelopeId), `${file} has the completed envelope`);
  }
  const audit = archive.get('dados/assinaturas-auditoria.jsonl')!.toString('utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.ok(audit.some(row => row.envelope_id === mine.done.key.envelopeId && row.event === 'completed' && /^[0-9a-f]{64}$/.test(row.hash)));

  const job = (await testDb.prepare(`SELECT signed_pdf_sha256, certificate_sha256, recipient_certificate_sha256 FROM sign_finalization_job WHERE envelope_id=?`)
    .get<Record<string, string>>(mine.done.key.envelopeId))!;
  const folder = `assinaturas/${mine.done.key.envelopeId}`;
  assert.equal(sha256(archive.get(`${folder}/documento-assinado.pdf`)!), job.signed_pdf_sha256);
  assert.equal(sha256(archive.get(`${folder}/certificado-interno.pdf`)!), job.certificate_sha256);
  assert.equal(sha256(archive.get(`${folder}/certificado.pdf`)!), job.recipient_certificate_sha256);
  assert.ok(![...archive.keys()].some(name => name.startsWith(`assinaturas/${mine.draft.key.envelopeId}`) || name.startsWith(`assinaturas/${mine.voided.key.envelopeId}`)),
    'only completed envelopes have artifacts');

  const everything = [...archive.values()].map(bytes => bytes.toString('latin1')).join('\n');
  assert.ok(!everything.includes(other.done.key.envelopeId), "the other office's envelope stays out");
  const seal = (await testDb.prepare('SELECT encrypted_private_key FROM sign_seal_identity WHERE retired_at IS NULL').get<{ encrypted_private_key: string }>())!;
  const secrets = await testDb.prepare(`
    SELECT access_token_hash AS value FROM sign_signer WHERE office_id=? AND access_token_hash IS NOT NULL
    UNION ALL SELECT access_token_nonce::text FROM sign_signer WHERE office_id=? AND access_token_nonce IS NOT NULL
    UNION ALL SELECT token_hash FROM sign_download_token WHERE office_id=?
    UNION ALL SELECT code_hash FROM sign_email_code WHERE office_id=?
    UNION ALL SELECT lease_token FROM sign_finalization_job WHERE office_id=? AND lease_token IS NOT NULL`)
    .all<{ value: string }>(officeId, officeId, officeId, officeId, officeId);
  assert.ok(secrets.some(row => row.value), 'the office has secrets to leak');
  for (const value of [seal.encrypted_private_key, ...secrets.map(row => row.value)]) {
    assert.ok(!everything.includes(value), `secret value ${value.slice(0, 12)}… is not exported`);
  }
  for (const column of ['encrypted_private_key', 'access_token_hash', 'access_token_nonce', 'token_hash', 'code_hash', 'PRIVATE KEY']) {
    assert.ok(!everything.includes(column), `${column} is not exported`);
  }
});

test('the purge removes every sign row of the office and queues every object, receipts included; the seal and other offices stay', slow, async () => {
  const w = await signWorld();
  const target = await signedOffice(w);
  const other = await signedOffice(w);
  const officeId = target.office.officeId;
  const keys = await storedKeys(officeId);
  assert.ok(keys.some(key => key.endsWith('.png')), 'a drawn signature image is part of the office');
  const before = await signRows(officeId);
  assert.ok(Object.values(before).every(count => count > 0), JSON.stringify(before));
  const otherBefore = await signRows(other.office.officeId);
  const seals = await testDb.prepare('SELECT id FROM sign_seal_identity ORDER BY id').all();

  const request = await requestOfficeDeletion(target.office);
  const preview = await purgeOffice(request.id, { dryRun: true });
  assert.equal(preview.deleted.sign_audit_event, before.sign_audit_event, 'the dry run counts the trail');
  assert.deepEqual(await signRows(officeId), before, 'the dry run removes nothing');

  const report = await purgeOffice(request.id, { dryRun: false });
  for (const [table, count] of Object.entries(before)) assert.equal(report.deleted[table], count, table);
  assert.ok(Object.values(await signRows(officeId)).every(count => count === 0), JSON.stringify(await signRows(officeId)));
  const queue = await queued(officeId);
  for (const key of keys) assert.ok(queue.has(key), `queued: ${key}`);
  assert.ok(keys.filter(key => key.endsWith('.signmeta')).length >= 4, `receipts are queued: ${keys.filter(key => !key.endsWith('.pdf') && !key.endsWith('.png') && !key.endsWith('.jpg')).join(', ')}`);

  assert.deepEqual(await signRows(other.office.officeId), otherBefore, "the other office's sign rows stay");
  assert.deepEqual(await testDb.prepare('SELECT id FROM sign_seal_identity ORDER BY id').all(), seals, 'the installation seal stays');
  const otherKeys = new Set(await storedKeys(other.office.officeId));
  assert.ok(![...queue].some(key => otherKeys.has(key)), "no object of the other office is queued");
  await assert.rejects(testDb.prepare('DELETE FROM sign_audit_event WHERE office_id=?').run(other.office.officeId), { code: '42501' },
    'the purge setting does not outlive its transaction');
});

test('a purge waits for a running finalization and then removes its outputs too', slow, async () => {
  const w = await signWorld();
  const office: Office = await w.office();
  const clientId = await w.client(office);
  const sent = await sentEnvelope(office, clientId, [{}]);
  await signAsExternal(sent.key, sent.plan.signers[0], sent.plan.fields[0], sent.sha256);
  const job = (await testDb.prepare('SELECT signed_pdf_key, certificate_key, recipient_certificate_key FROM sign_finalization_job WHERE envelope_id=?')
    .get<Record<string, string>>(sent.key.envelopeId))!;
  const source = (await testDb.prepare('SELECT source_pdf_key FROM sign_envelope WHERE id=?').get<{ source_pdf_key: string }>(sent.key.envelopeId))!.source_pdf_key;

  const hold = storage.holdReads(source);
  const runner = processNextSignFinalization(sent.key);
  let purge: Promise<unknown> | undefined;
  let purged = false;
  try {
    await hold.reached;
    const request = await requestOfficeDeletion(office);
    purge = purgeOffice(request.id, { dryRun: false }).finally(() => { purged = true; });
    await until(async () => Boolean(await testDb.prepare(`SELECT 1 FROM pg_locks WHERE locktype='advisory' AND mode='ExclusiveLock' AND NOT granted`).get()),
      'the purge waits on the finalization lock');
    assert.equal(purged, false);
  } finally {
    hold.release();
  }
  assert.equal(await runner, true);
  await purge;
  for (const key of Object.values(job)) assert.ok(await storage.read(key), `the runner finished ${key} before the purge`);
  const queue = await queued(office.officeId);
  for (const key of Object.values(job)) {
    assert.ok(queue.has(key), `queued: ${key}`);
    assert.ok(queue.has(signOutputReceiptKey(key)), `queued receipt of ${key}`);
  }
  assert.ok(Object.values(await signRows(office.officeId)).every(count => count === 0));
});
