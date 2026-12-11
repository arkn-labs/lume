import { testDb, testStorageRoot } from './test-setup';
import {
  accepted, bodyOf, downloadLinkOf, mailTo, origin, outbox, randomIp, recordConsole, recordTelemetry, replyToMail, sleep, throttled, uncertain,
} from './support/sign-public-fixture';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import { authStore, withPostgres, withTransaction } from '../src/lib/database';
import { managePortal, revokePortal } from '../src/lib/client-portal/service';
import { deliverSignNotices, enqueueSignDownloads } from '../src/lib/sign/delivery';
import { processNextSignFinalization } from '../src/lib/sign/finalization';
import { actOnPortalSignEnvelope } from '../src/lib/sign/portal';
import { GET as downloadRoute } from '../src/app/api/sign/download/[kind]/route';
import { GET as portalEnvelopeRoute } from '../src/app/api/client-portal/[accessId]/envelopes/[envelopeId]/route';
import { GET as portalDownloadRoute } from '../src/app/api/client-portal/[accessId]/envelopes/[envelopeId]/downloads/[kind]/route';
import {
  type Office, type PortalClient, fieldOf, sentEnvelope, sha256, sharedRecordingStorage, signAsExternal, signWorld,
} from './support/sign-envelope-fixture';

/*
 * Front B3b, after the last signature: download links for 30 days for every signer (the portal
 * client included, whose e-mail also points to the portal) and the copy recipients, the e-mails that
 * carry them, the older portal notice, and the public download route. Envelopes are completed
 * through the signing core and the local finalization.
 */

let world: Awaited<ReturnType<typeof signWorld>>;
let office: Office;
const secrets = new Set<string>();
const logged = recordConsole();
let telemetry: Awaited<ReturnType<typeof recordTelemetry>>;

test.before(async () => {
  telemetry = await recordTelemetry();
  await sharedRecordingStorage(testStorageRoot);
  // The app's own secret, so the portal routes' auth accepts the portal cookies.
  world = await signWorld({ secret: process.env.BETTER_AUTH_SECRET });
  office = await world.office();
});
test.after(() => logged.restore());

const slow = { timeout: 120_000 };
const notFound = { status: 404, code: 'SIGN_ENVELOPE_NOT_FOUND' };
const summary = async (response: Response | Promise<Response>) => {
  const { status, body } = await bodyOf(await response);
  return { status, code: body.code };
};

type Job = { signed_pdf_sha256: string; certificate_sha256: string; recipient_certificate_sha256: string };
type Token = { id: string; signer_id: string | null; copy_recipient_id: string | null; token_hash: string; created_at: string;
  expires_at: string; days: number; notice_claimed_at: string | null; notice_retry_in: number | null };
const tokens = (envelopeId: string) => testDb.prepare(`SELECT id,signer_id,copy_recipient_id,token_hash,created_at,expires_at,
  EXTRACT(EPOCH FROM expires_at-created_at)/86400 AS days,notice_claimed_at,
  EXTRACT(EPOCH FROM notice_retry_at-clock_timestamp())::float8 AS notice_retry_in
  FROM sign_download_token WHERE envelope_id=? ORDER BY id`).all<Token>(envelopeId);

/** A completed envelope: two signers by e-mail around a portal signer, plus a copy recipient. */
async function completed(portal?: PortalClient) {
  const client = portal ?? await world.enroll(office);
  const sent = await sentEnvelope(office, client.clientId, [
    { name: 'Ana Souza', order: 0 }, { name: 'Cliente Maria', order: 0, portalAccessId: client.accessId, email: client.email },
    { name: 'Bruno Lima', order: 1 },
  ], { portalAccessId: client.accessId, copyRecipients: [{ name: 'Contadora', email: `${randomUUID()}@copia.test` }] });
  const [ana, portalSigner, bruno] = sent.plan.signers;
  await signAsExternal(sent.key, ana, fieldOf(sent.plan, ana.id), sent.sha256);
  await actOnPortalSignEnvelope(client.client, client.accessId, sent.key.envelopeId, { action: 'sign', consent: true,
    sourceSha256: sent.sha256, fields: [{ kind: 'text', fieldId: fieldOf(sent.plan, portalSigner.id).id, value: 'Cliente Maria' }] });
  await signAsExternal(sent.key, bruno, fieldOf(sent.plan, bruno.id), sent.sha256);
  assert.equal(await processNextSignFinalization(sent.key), true);
  const job = (await testDb.prepare(`SELECT signed_pdf_sha256,certificate_sha256,recipient_certificate_sha256 FROM sign_finalization_job
    WHERE envelope_id=? AND status='completed'`).get<Job>(sent.key.envelopeId))!;
  assert.ok(job, 'the envelope is completed');
  return { sent, client, ana, bruno, portalSigner, copy: sent.plan.copyRecipients[0], job };
}

function download(kind: string, token: string | null, { ip = randomIp(), header }: { ip?: string; header?: string } = {}) {
  const headers = new Headers({ 'x-forwarded-for': ip });
  if (header) headers.set('X-Signum-Sign-Token', header);
  const query = token === null ? '' : `?${new URLSearchParams({ token })}`;
  return downloadRoute(new Request(`${origin}/api/sign/download/${kind}${query}`, { headers }), { params: Promise.resolve({ kind }) });
}

const subjects = { download: 'Documento assinado disponível na Justisia', portal: 'Documento assinado disponível no portal do cliente' };
const mailsOf = (email: string, subject: string) => mailTo(email).filter(mail => mail.subject === subject);

test('completion creates one 30-day download link per signer, the portal client included, and copy recipient, once', slow, async () => {
  const { sent, ana, bruno, portalSigner, copy } = await completed();
  const rows = await tokens(sent.key.envelopeId);
  assert.deepEqual(rows.map(row => row.signer_id ?? row.copy_recipient_id).sort(), [ana.id, bruno.id, portalSigner.id, copy.id].sort());
  const { completed_at } = (await testDb.prepare('SELECT completed_at FROM sign_envelope WHERE id=?').get<{ completed_at: string }>(sent.key.envelopeId))!;
  for (const row of rows) {
    assert.equal(Number(row.days), 30);
    assert.equal(new Date(row.created_at).toISOString(), new Date(completed_at).toISOString(), 'counted from the completion');
    assert.match(row.token_hash, /^[0-9a-f]{64}$/);
  }

  // A second enqueue, as a repeated completion would run, adds nothing.
  await withTransaction(tx => enqueueSignDownloads(tx, sent.key, completed_at));
  assert.deepEqual((await tokens(sent.key.envelopeId)).map(row => row.token_hash), rows.map(row => row.token_hash));
  const duplicate = (column: 'signer_id' | 'copy_recipient_id', id: string) => testDb.prepare(`INSERT INTO sign_download_token
    (office_id,envelope_id,id,${column},token_hash,created_at,expires_at) VALUES (?,?,?,?,?,clock_timestamp(),clock_timestamp()+interval '1 day')`)
    .run(sent.key.officeId, sent.key.envelopeId, randomUUID(), id, sha256(randomUUID()));
  await assert.rejects(duplicate('signer_id', ana.id), { code: '23505' }, 'one link per signer');
  await assert.rejects(duplicate('copy_recipient_id', copy.id), { code: '23505' }, 'one link per copy recipient');
});

test('concurrent runners e-mail each recipient one download link; the portal client\'s also opens the portal', slow, async () => {
  const { sent, client, ana, bruno, portalSigner, copy } = await completed();
  // A slow provider keeps the runners overlapping while each holds its claim.
  replyToMail(async mail => { await sleep(40); return accepted(mail); });
  try {
    await Promise.all([deliverSignNotices(sent.key), deliverSignNotices(sent.key), deliverSignNotices(), deliverSignNotices()]);
    await deliverSignNotices(sent.key);
  } finally { replyToMail(accepted); }
  const rows = await tokens(sent.key.envelopeId);
  for (const recipient of [ana, bruno, portalSigner, copy]) {
    const mails = mailsOf(recipient.email, subjects.download);
    assert.equal(mails.length, 1, `${recipient.name} gets one e-mail`);
    const [mail] = mails;
    assert.deepEqual(mail.keys, ['from', 'html', 'subject', 'text', 'to'], 'no attachment');
    const token = downloadLinkOf(recipient.email);
    secrets.add(token);
    assert.ok(mail.text.includes(`${origin}/api/sign/download/recipient-certificate?token=${token}`), 'the certificate link');
    assert.ok(mail.text.includes('Contrato de honorários'));
    const row = rows.find(item => (item.signer_id ?? item.copy_recipient_id) === recipient.id)!;
    assert.equal(sha256(token), row.token_hash, 'the e-mailed link is the stored one');
    assert.ok(row.notice_claimed_at);
  }
  const [portalMail] = mailsOf(client.email, subjects.download);
  const portalLink = new URL('/client', origin);
  portalLink.searchParams.set('acesso', client.accessId);
  portalLink.searchParams.set('item', `assinatura:${sent.key.envelopeId}`);
  assert.ok(portalMail.text.includes(portalLink.toString()), 'the portal client is also pointed to the envelope in the portal');
  for (const recipient of [ana, bruno, copy]) assert.ok(!mailsOf(recipient.email, subjects.download)[0].text.includes('/client?'), `${recipient.name} gets no portal link`);
  assert.equal(mailsOf(client.email, subjects.portal).length, 0, 'no second e-mail for the same moment');
  const before = outbox.length;
  assert.equal(await deliverSignNotices(sent.key), false);
  assert.equal(outbox.length, before, 'nothing is sent twice');
});

test('a throttled download notice is requeued after a minute; an uncertain one is never sent again', slow, async () => {
  const throttledRun = await completed();
  const sentBefore = outbox.length;
  replyToMail(throttled);
  try { await deliverSignNotices(throttledRun.sent.key); } finally { replyToMail(accepted); }
  const attempted = outbox.slice(sentBefore);
  assert.equal(attempted.length, 4, 'four download links were attempted, the portal client\'s among them');
  for (const row of await tokens(throttledRun.sent.key.envelopeId)) {
    assert.equal(row.notice_claimed_at, null, 'the claim is released');
    assert.ok(row.notice_retry_in! > 55 && row.notice_retry_in! <= 60, `retry in a minute, got ${row.notice_retry_in}`);
  }
  const portalNotice = (await testDb.prepare('SELECT portal_completion_notice_at,portal_completion_retry_at FROM sign_envelope WHERE id=?')
    .get<{ portal_completion_notice_at: string | null; portal_completion_retry_at: string | null }>(throttledRun.sent.key.envelopeId))!;
  assert.deepEqual(portalNotice, { portal_completion_notice_at: null, portal_completion_retry_at: null }, 'the older portal notice is not used');

  const waiting = outbox.length;
  await deliverSignNotices(throttledRun.sent.key);
  assert.equal(outbox.length, waiting, 'not before the minute passes');
  await testDb.prepare('UPDATE sign_download_token SET notice_retry_at=clock_timestamp() WHERE envelope_id=?').run(throttledRun.sent.key.envelopeId);
  await testDb.prepare('UPDATE sign_envelope SET portal_completion_retry_at=clock_timestamp() WHERE id=?').run(throttledRun.sent.key.envelopeId);
  await deliverSignNotices(throttledRun.sent.key);
  for (const recipient of [throttledRun.ana, throttledRun.bruno, throttledRun.portalSigner, throttledRun.copy]) {
    assert.equal(mailsOf(recipient.email, subjects.download).length, 2, `${recipient.name}: the throttled try and the retry`);
    secrets.add(downloadLinkOf(recipient.email));
  }
  assert.equal(mailsOf(throttledRun.client.email, subjects.portal).length, 0);

  const unknownRun = await completed();
  replyToMail(uncertain);
  try { await deliverSignNotices(unknownRun.sent.key); } finally { replyToMail(accepted); }
  for (const row of await tokens(unknownRun.sent.key.envelopeId)) assert.ok(row.notice_claimed_at, 'an uncertain send keeps its claim');
  for (const recipient of [unknownRun.ana, unknownRun.bruno, unknownRun.portalSigner, unknownRun.copy]) secrets.add(downloadLinkOf(recipient.email));
  const afterUnknown = outbox.length;
  await testDb.prepare('UPDATE sign_download_token SET notice_retry_at=NULL WHERE envelope_id=?').run(unknownRun.sent.key.envelopeId);
  assert.equal(await deliverSignNotices(unknownRun.sent.key), false);
  assert.equal(outbox.length, afterUnknown, 'the provider may have accepted it: no second e-mail');
});

test('an envelope completed before the portal client had a download link still gets the portal notice, once', slow, async () => {
  const { sent, client, portalSigner } = await completed();
  // As the runner left envelopes sealed before this change: links only for the signers outside the portal.
  await testDb.prepare('DELETE FROM sign_download_token WHERE envelope_id=? AND signer_id=?').run(sent.key.envelopeId, portalSigner.id);
  await deliverSignNotices(sent.key);
  await deliverSignNotices(sent.key);
  const notices = mailsOf(client.email, subjects.portal);
  assert.equal(notices.length, 1, 'the portal notice goes once');
  assert.ok(!notices[0].text.includes('token='), 'the portal notice carries no download link');
  assert.equal(mailsOf(client.email, subjects.download).length, 0);
});

test('the download route serves the signed PDF and the recipient certificate, never the internal one; expired and revoked links fail', slow, async () => {
  const { sent, ana, bruno, copy, job } = await completed();
  await deliverSignNotices(sent.key);
  const anaToken = downloadLinkOf(ana.email);
  const copyToken = downloadLinkOf(copy.email);
  const brunoToken = downloadLinkOf(bruno.email);
  for (const token of [anaToken, copyToken, brunoToken]) secrets.add(token);

  for (const [kind, digest] of [['signed', job.signed_pdf_sha256], ['recipient-certificate', job.recipient_certificate_sha256]] as const) {
    for (const token of [anaToken, copyToken]) {
      const response = await download(kind, token);
      assert.equal(response.status, 200, kind);
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(sha256(bytes), digest, `${kind} matches the finalization output`);
      assert.notEqual(sha256(bytes), job.certificate_sha256, 'not the internal certificate');
      assert.equal(response.headers.get('Content-Type'), 'application/pdf');
      assert.match(response.headers.get('Content-Disposition') ?? '', /^attachment;/);
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
      assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
      assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
    }
  }
  for (const kind of ['certificate', 'source', 'thumbnail']) {
    assert.deepEqual(await summary(download(kind, anaToken)), { status: 400, code: 'SIGN_INPUT_INVALID' }, `no ${kind} download`);
  }
  assert.deepEqual(await summary(download('signed', null, { header: anaToken })), notFound, 'the token is read from the query only');
  for (const value of ['', 'curto', `${anaToken}x`, randomBytes(32).toString('base64url')]) {
    assert.deepEqual(await summary(download('signed', value)), notFound, `token ${JSON.stringify(value)}`);
  }

  await testDb.prepare(`UPDATE sign_download_token SET expires_at=clock_timestamp()-interval '1 second' WHERE token_hash=?`).run(sha256(anaToken));
  assert.deepEqual(await summary(download('signed', anaToken)), notFound, 'an expired link');
  await testDb.prepare('UPDATE sign_download_token SET revoked_at=clock_timestamp() WHERE token_hash=?').run(sha256(copyToken));
  assert.deepEqual(await summary(download('recipient-certificate', copyToken)), notFound, 'a revoked link');
  assert.equal((await download('signed', brunoToken)).status, 200, 'the other links still work');

  const ip = '203.0.113.150';
  for (let i = 0; i < 30; i++) await download('signed', randomBytes(32).toString('base64url'), { ip });
  assert.deepEqual(await summary(download('signed', brunoToken, { ip })), { status: 429, code: 'SIGN_RATE_LIMITED' }, 'thirty downloads a minute per IP');
});

test('the portal routes serve the signed PDF and its certificate; another client, a re-invited or a revoked access cannot', slow, async () => {
  const pool = await authStore();
  const portalGet = (cookie: string | null, accessId: string, envelopeId: string, kind?: string, query = '') => {
    const headers = new Headers({ 'x-forwarded-for': randomIp(), ...(cookie ? { cookie } : {}) });
    const path = `${origin}/api/client-portal/${accessId}/envelopes/${envelopeId}${kind ? `/downloads/${kind}` : ''}${query}`;
    return withPostgres(pool, () => kind
      ? portalDownloadRoute(new Request(path, { headers }), { params: Promise.resolve({ accessId, envelopeId, kind }) })
      : portalEnvelopeRoute(new Request(path, { headers }), { params: Promise.resolve({ accessId, envelopeId }) }));
  };
  const { sent, client, job } = await completed();
  const id = sent.key.envelopeId;
  const read = await bodyOf(await portalGet(client.cookie, client.accessId, id));
  assert.equal(read.status, 200, JSON.stringify(read.body));
  assert.deepEqual([read.body.status, (read.body.signer as { status: string }).status, read.body.canSign], ['completed', 'signed', false]);

  for (const [kind, digest] of [['signed', job.signed_pdf_sha256], ['recipient-certificate', job.recipient_certificate_sha256]] as const) {
    const response = await portalGet(client.cookie, client.accessId, id, kind);
    assert.equal(response.status, 200, kind);
    assert.equal(sha256(Buffer.from(await response.arrayBuffer())), digest, kind);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
    assert.match(response.headers.get('Content-Disposition') ?? '', /^attachment;/);
  }
  assert.match((await portalGet(client.cookie, client.accessId, id, 'source', '?inline=1')).headers.get('Content-Disposition') ?? '', /^inline;/,
    'the source may open in the browser');
  assert.deepEqual(await summary(portalGet(client.cookie, client.accessId, id, 'certificate')), { status: 400, code: 'SIGN_INPUT_INVALID' },
    'never the internal certificate');
  assert.equal((await portalGet(null, client.accessId, id, 'signed')).status, 401, 'a session is required');

  const refused = (status: number) => status === 404 || status === 401;
  const other = await world.enroll(office);
  for (const kind of [undefined, 'signed', 'recipient-certificate']) {
    assert.ok(refused((await portalGet(other.cookie, other.accessId, id, kind)).status), `another client: ${kind ?? 'read'}`);
    assert.ok(refused((await portalGet(other.cookie, client.accessId, id, kind)).status), `another client on this access: ${kind ?? 'read'}`);
  }
  const moved = await world.reinvite(office, client.clientId);
  for (const kind of [undefined, 'signed', 'recipient-certificate']) {
    assert.ok(refused((await portalGet(moved.cookie, moved.accessId, id, kind)).status), `the re-invited person: ${kind ?? 'read'}`);
    assert.ok(refused((await portalGet(client.cookie, client.accessId, id, kind)).status), `the previous person: ${kind ?? 'read'}`);
  }

  const revoked = await completed();
  assert.equal((await portalGet(revoked.client.cookie, revoked.client.accessId, revoked.sent.key.envelopeId, 'signed')).status, 200);
  const access = (await managePortal(office, revoked.client.clientId)).access!;
  await revokePortal(office, { clientId: revoked.client.clientId, version: access.version });
  for (const kind of [undefined, 'signed', 'recipient-certificate']) {
    assert.ok(refused((await portalGet(revoked.client.cookie, revoked.client.accessId, revoked.sent.key.envelopeId, kind)).status), `revoked: ${kind ?? 'read'}`);
  }
});

test('no download link reached a log line or a Sentry event', async () => {
  await telemetry.flush();
  assert.ok(secrets.size >= 9, 'the suite saw download links');
  assert.ok(telemetry.sent.length > 0, 'the throttled notices were reported');
  const text = [...logged.lines, ...telemetry.sent].join('\n');
  for (const secret of secrets) assert.ok(!text.includes(secret), 'a download link was logged or captured');
});
