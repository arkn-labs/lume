import { testDb, testStorageRoot } from './test-setup';
import {
  accepted, bodyOf, mailTo, origin, outbox, randomIp, recordConsole, recordTelemetry, replyToMail, signLinkOf, sleep, throttled, uncertain,
} from './support/sign-public-fixture';
import { requestHeaders } from './support/request-headers';
import './support/next-headers-hook';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { authStore, withPostgres } from '../src/lib/database';
import { createAuth } from '../src/lib/auth-core';
import { LEGAL_VERSION } from '../src/lib/legal-version';
import { findOfficeForUser } from '../src/lib/offices';
import { isSignAuditIntact } from '../src/lib/sign/audit';
import { deliverSignNotices } from '../src/lib/sign/delivery';
import { drainSignFinalizations, processNextSignFinalization } from '../src/lib/sign/finalization';
import {
  type Office, fieldOf, replaceObject, sentEnvelope, sha256, sharedRecordingStorage, signAsExternal, signWorld, sourcePdfBytes, trail, until,
} from './support/sign-envelope-fixture';

/*
 * Front B3b: the notice queue (links in signing order, reminders, the deadline warning, provider
 * throttling and uncertain answers) and the finalization queue around it (the cron drain and the
 * office's retry of a failed job). The retry route runs with a real office session.
 */

let storage: Awaited<ReturnType<typeof sharedRecordingStorage>>;
let world: Awaited<ReturnType<typeof signWorld>>;
let office: Office;
let clientId: string;
const secrets = new Set<string>();
const logged = recordConsole();
let telemetry: Awaited<ReturnType<typeof recordTelemetry>>;

test.before(async () => {
  telemetry = await recordTelemetry();
  storage = await sharedRecordingStorage(testStorageRoot);
  world = await signWorld();
  office = await world.office();
  clientId = await world.client(office);
});
test.after(() => logged.restore());

const slow = { timeout: 180_000 };
const subjects = {
  initial: 'Documento para assinar na Justisia', reminder: 'Lembrete de assinatura na Justisia',
  deadline: 'Seu prazo de assinatura termina em breve', portalReminder: 'Lembrete de assinatura no portal do cliente',
};
const mailsOf = (email: string, subject: string) => mailTo(email).filter(mail => mail.subject === subject);

type SignerRow = { id: string; status: string; notified_at: string | null; reminder_count: number; expiry_notice_at: string | null;
  last_reminded_at: string | null; notice_retry_in: number | null };
const signer = async (id: string) => (await testDb.prepare(`SELECT id,status,notified_at,reminder_count,expiry_notice_at,last_reminded_at,
  EXTRACT(EPOCH FROM notice_retry_at-clock_timestamp())::float8 AS notice_retry_in FROM sign_signer WHERE id=?`).get<SignerRow>(id))!;
/** Moves a signer's notice clock back, as time passing would; the retry pause is cleared as well. */
const ago = (id: string, column: 'notified_at' | 'last_reminded_at', hours: number) =>
  testDb.prepare(`UPDATE sign_signer SET ${column}=clock_timestamp()-make_interval(secs=>?),notice_retry_at=NULL WHERE id=?`).run(hours * 3600, id);

type Job = { id: string; status: string; attempts: number; last_error_code: string | null; signing_time: string; seal_identity_id: string | null;
  seal_configuration_hash: string; signed_pdf_key: string; certificate_key: string; recipient_certificate_key: string };
const job = async (envelopeId: string) => (await testDb.prepare('SELECT * FROM sign_finalization_job WHERE envelope_id=?').get<Job>(envelopeId))!;
const envelopeStatus = async (envelopeId: string) =>
  (await testDb.prepare('SELECT status FROM sign_envelope WHERE id=?').get<{ status: string }>(envelopeId))!.status;

/** An envelope whose only signer by e-mail signed: finalizing, its job queued and untouched. */
async function finalizing(context: Office, client: string) {
  const sent = await sentEnvelope(context, client, [{ name: 'Ana Souza' }]);
  const [ana] = sent.plan.signers;
  await signAsExternal(sent.key, ana, fieldOf(sent.plan, ana.id), sent.sha256);
  assert.equal(await envelopeStatus(sent.key.envelopeId), 'finalizing');
  return sent;
}

test('the cron drain finalizes up to six queued jobs in one run', slow, async () => {
  const queued = async () => (await testDb.prepare(`SELECT count(*)::int AS n FROM sign_finalization_job WHERE status='queued'`).get<{ n: number }>())!.n;
  assert.equal(await queued(), 0, 'no other job in the queue');
  const envelopes = [];
  for (let i = 0; i < 7; i++) envelopes.push(await finalizing(office, clientId));
  assert.equal(await queued(), 7);
  assert.equal(await drainSignFinalizations(), true);
  const statuses = await Promise.all(envelopes.map(item => envelopeStatus(item.key.envelopeId)));
  assert.deepEqual(statuses.filter(status => status === 'completed').length, 6, statuses.join(', '));
  assert.equal(await queued(), 1, 'the seventh waits for the next minute');
  assert.equal(await drainSignFinalizations(), true);
  assert.equal(await drainSignFinalizations(), false, 'an empty queue');
  for (const item of envelopes) assert.equal(await envelopeStatus(item.key.envelopeId), 'completed');
});

test('concurrent runners send each signer one link, in the signing order', slow, async () => {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }, { name: 'Bruno Lima' }, { name: 'Carla Dias' }, { name: 'Davi Reis', order: 1 }]);
  const [ana, bruno, carla, davi] = sent.plan.signers;
  replyToMail(async mail => { await sleep(40); return accepted(mail); });
  try {
    await Promise.all([deliverSignNotices(sent.key), deliverSignNotices(sent.key), deliverSignNotices(), deliverSignNotices(), deliverSignNotices(sent.key)]);
    await deliverSignNotices(sent.key);
  } finally { replyToMail(accepted); }
  for (const person of [ana, bruno, carla]) {
    assert.equal(mailsOf(person.email, subjects.initial).length, 1, `${person.name} gets one link`);
    secrets.add(signLinkOf(person.email));
    assert.equal((await signer(person.id)).status, 'notified');
  }
  assert.equal(mailTo(davi.email).length, 0, 'the second order waits');
  assert.equal((await signer(davi.id)).status, 'pending');
});

test('a throttled link is requeued after a minute; an uncertain send keeps its claim and is not repeated', slow, async () => {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }]);
  const [ana] = sent.plan.signers;
  replyToMail(throttled);
  try { await deliverSignNotices(sent.key); } finally { replyToMail(accepted); }
  assert.equal(mailsOf(ana.email, subjects.initial).length, 1, 'one attempt reached the provider');
  secrets.add(signLinkOf(ana.email));
  const paused = await signer(ana.id);
  assert.equal(paused.status, 'pending', 'throttled initial notice reverts status until delivered');
  assert.equal(paused.notified_at, null, 'the notice is due again');
  assert.ok(paused.notice_retry_in! > 55 && paused.notice_retry_in! <= 60, `after a minute, got ${paused.notice_retry_in}`);
  await deliverSignNotices(sent.key);
  assert.equal(mailsOf(ana.email, subjects.initial).length, 1, 'not before the minute');
  await testDb.prepare('UPDATE sign_signer SET notice_retry_at=clock_timestamp() WHERE id=?').run(ana.id);
  await deliverSignNotices(sent.key);
  assert.equal(mailsOf(ana.email, subjects.initial).length, 2, 'the retry goes out');
  const delivered = await signer(ana.id);
  assert.equal(delivered.status, 'notified');
  assert.ok(delivered.notified_at);

  const unsure = await sentEnvelope(office, clientId, [{ name: 'Bruno Lima' }]);
  const [bruno] = unsure.plan.signers;
  replyToMail(uncertain);
  try { await deliverSignNotices(unsure.key); } finally { replyToMail(accepted); }
  assert.equal(mailsOf(bruno.email, subjects.initial).length, 1);
  secrets.add(signLinkOf(bruno.email));
  assert.ok((await signer(bruno.id)).notified_at, 'the provider may have accepted it: the claim stays');
  await testDb.prepare('UPDATE sign_signer SET notice_retry_at=NULL WHERE id=?').run(bruno.id);
  assert.equal(await deliverSignNotices(unsure.key), false);
  assert.equal(mailsOf(bruno.email, subjects.initial).length, 1, 'no second e-mail');
});

test('reminders go out after 3 days, then every 3 days, up to 3; the deadline warning once, 24 hours before', slow, async () => {
  const portal = await world.enroll(office);
  const sent = await sentEnvelope(office, portal.clientId, [{ name: 'Ana Souza' }, { name: 'Cliente Maria', portalAccessId: portal.accessId, email: portal.email }],
    { portalAccessId: portal.accessId, expiresAt: new Date(Date.now() + 20 * 86_400_000).toISOString() });
  const [ana, client] = sent.plan.signers;
  await deliverSignNotices(sent.key);
  const token = signLinkOf(ana.email);
  secrets.add(token);
  const portalMails = () => mailTo(portal.email).filter(mail => mail.subject === subjects.portalReminder).length;

  for (const person of [ana, client]) await ago(person.id, 'notified_at', 71);
  assert.equal(await deliverSignNotices(sent.key), false, 'not before 72 hours');
  for (const person of [ana, client]) await ago(person.id, 'notified_at', 73);
  await deliverSignNotices(sent.key);
  assert.equal(mailsOf(ana.email, subjects.reminder).length, 1, 'the first reminder');
  assert.equal(signLinkOf(ana.email), token, 'the reminder carries the same link');
  assert.equal(portalMails(), 1, 'the portal signer is reminded in the portal');
  assert.deepEqual([(await signer(ana.id)).reminder_count, (await signer(client.id)).reminder_count], [1, 1]);
  assert.equal(await deliverSignNotices(sent.key), false, 'nothing more is due right away');

  for (const person of [ana, client]) await ago(person.id, 'last_reminded_at', 71);
  assert.equal(await deliverSignNotices(sent.key), false, 'the next one waits 72 hours after the last');
  for (const round of [2, 3]) {
    for (const person of [ana, client]) await ago(person.id, 'last_reminded_at', 73);
    await deliverSignNotices(sent.key);
    assert.equal(mailsOf(ana.email, subjects.reminder).length, round, `reminder ${round}`);
    assert.equal(portalMails(), round);
  }
  for (const person of [ana, client]) await ago(person.id, 'last_reminded_at', 30 * 24);
  assert.equal(await deliverSignNotices(sent.key), false, 'no fourth reminder');
  assert.equal((await signer(ana.id)).reminder_count, 3);

  await testDb.prepare(`UPDATE sign_envelope SET expires_at=clock_timestamp()+interval '23 hours' WHERE id=?`).run(sent.key.envelopeId);
  await deliverSignNotices(sent.key);
  assert.equal(mailsOf(ana.email, subjects.deadline).length, 1, 'the deadline warning');
  assert.equal(signLinkOf(ana.email), token);
  assert.equal(mailTo(portal.email).filter(mail => mail.subject === subjects.deadline).length, 1, 'and in the portal');
  assert.equal(await deliverSignNotices(sent.key), false, 'the warning goes once');

  await testDb.prepare(`UPDATE sign_envelope SET expires_at=clock_timestamp()-interval '1 second' WHERE id=?`).run(sent.key.envelopeId);
  await testDb.prepare('UPDATE sign_signer SET expiry_notice_at=NULL,reminder_count=0 WHERE envelope_id=?').run(sent.key.envelopeId);
  assert.equal(await deliverSignNotices(sent.key), false, 'an expired envelope gets no notice');
});

test('an envelope due within 24 hours sends the link first and the warning only a minute later', slow, async () => {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }], { expiresAt: new Date(Date.now() + 12 * 3_600_000).toISOString() });
  const [ana] = sent.plan.signers;
  await deliverSignNotices(sent.key);
  secrets.add(signLinkOf(ana.email));
  assert.deepEqual([mailsOf(ana.email, subjects.initial).length, mailsOf(ana.email, subjects.deadline).length], [1, 0]);
  assert.match(mailsOf(ana.email, subjects.initial)[0].text, /Prazo para assinar: .+ \(horário de Brasília\)\./);
  await ago(ana.id, 'notified_at', 2 / 60);
  await deliverSignNotices(sent.key);
  assert.equal(mailsOf(ana.email, subjects.deadline).length, 1);
});

/**
 * An office whose session the office routes accept: signed up through Better Auth with the app's own
 * secret, so the `auth` singleton that requireWorkspace uses reads the cookie. (The singleton's own
 * sign-up opens no session in this environment.)
 */
async function routeOffice() {
  const pool = await authStore();
  const backend = globalThis as typeof globalThis & { k5Postgres?: { database: typeof testDb; store: typeof pool } };
  backend.k5Postgres = { database: testDb, store: pool };
  const realm = createAuth(pool, testDb, { secret: process.env.BETTER_AUTH_SECRET!, baseURL: origin, idleSeconds: 3600, ipHeaders: ['x-forwarded-for'] });
  const ip = randomIp();
  const signup = await realm.handler(new Request(`${origin}/api/auth/sign-up/email`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ name: 'Pessoa', officeName: 'Escritório', email: `${randomUUID()}@office.test`, password: 'Route-Test-2026!', acceptedLegalVersion: LEGAL_VERSION }),
  }));
  assert.equal(signup.status, 200, await signup.clone().text());
  const cookie = signup.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const { user } = await signup.json() as { user: { id: string } };
  const current = (await (await realm.handler(new Request(`${origin}/api/auth/get-session`, { headers: { cookie, 'x-forwarded-for': ip } })))
    .json()) as { session: { id: string } } | null;
  assert.ok(current?.session, 'the sign-up opened a session');
  const found = await findOfficeForUser(testDb, user.id);
  assert.ok(found);
  const { POST } = await import('../src/app/api/sign/envelopes/[envelopeId]/retry/route');
  const retry = (envelopeId: string, body: unknown) => {
    const headers = new Headers({ origin, cookie, 'content-type': 'application/json', 'x-forwarded-for': ip });
    return withPostgres(pool, () => requestHeaders.run(headers, () => POST(new Request(`${origin}/api/sign/envelopes/${envelopeId}/retry`,
      { method: 'POST', headers, body: JSON.stringify(body) }), { params: Promise.resolve({ envelopeId }) })));
  };
  return { office: { userId: user.id, sessionId: current.session.id, officeId: found.officeId } as Office, retry };
}

test('the office retries a failed job: fresh attempts, the same signing time, seal and outputs; audited; refused otherwise', slow, async () => {
  const a = await routeOffice();
  const b = await routeOffice();
  const aClient = await world.client(a.office);
  const sent = await finalizing(a.office, aClient);
  const { source_pdf_key } = (await testDb.prepare('SELECT source_pdf_key FROM sign_envelope WHERE id=?').get<{ source_pdf_key: string }>(sent.key.envelopeId))!;
  const original = (await storage.read(source_pdf_key))!;
  const version = async () => (await testDb.prepare('SELECT version FROM sign_envelope WHERE id=?').get<{ version: number }>(sent.key.envelopeId))!.version;

  const early = await bodyOf(await a.retry(sent.key.envelopeId, { version: await version() }));
  assert.deepEqual([early.status, early.body.code], [409, 'SIGN_ENVELOPE_STATE'], 'a queued job is not retried');

  await replaceObject(storage, source_pdf_key, await sourcePdfBytes('Outro conteúdo'));
  assert.equal(await processNextSignFinalization(sent.key), true);
  const failed = await job(sent.key.envelopeId);
  assert.deepEqual([failed.status, failed.attempts, failed.last_error_code], ['failed', 1, 'SIGN_INPUT_INVALID']);
  await replaceObject(storage, source_pdf_key, original);

  const forbidden = await bodyOf(await b.retry(sent.key.envelopeId, { version: await version() }));
  assert.equal(forbidden.status, 404, JSON.stringify(forbidden.body));
  assert.equal(forbidden.body.code, 'SIGN_ENVELOPE_NOT_FOUND', 'another office cannot retry it');
  assert.equal((await bodyOf(await a.retry(sent.key.envelopeId, { version: (await version()) - 1 }))).body.code, 'SIGN_ENVELOPE_VERSION');
  assert.equal((await job(sent.key.envelopeId)).status, 'failed', 'the refusals change nothing');

  const retried = await bodyOf(await a.retry(sent.key.envelopeId, { version: await version() }));
  assert.equal(retried.status, 200, JSON.stringify(retried.body));
  assert.equal(retried.body.status, 'finalizing');
  // The route schedules the work itself; with no Worker runner it finalizes in this process.
  await until(async () => await envelopeStatus(sent.key.envelopeId) === 'completed', 'the retried job completes', 90_000);
  const done = await job(sent.key.envelopeId);
  assert.deepEqual([done.id, done.status, done.attempts, done.last_error_code], [failed.id, 'completed', 1, null], 'fresh attempts');
  for (const column of ['signing_time', 'seal_identity_id', 'seal_configuration_hash', 'signed_pdf_key', 'certificate_key', 'recipient_certificate_key'] as const) {
    assert.deepEqual(done[column], failed[column], column);
  }
  const events = await trail(sent.key);
  const retriedEvent = events.find(event => event.event === 'finalization_retried');
  assert.ok(retriedEvent);
  assert.deepEqual([retriedEvent.actorType, retriedEvent.metadata], ['sender', { jobId: failed.id }]);
  assert.ok(isSignAuditIntact(sent.key, events));
  const officeAudit = await testDb.prepare(`SELECT actor_user_id FROM office_audit_event WHERE office_id=? AND action='sign.envelope_finalization_retried'`)
    .all<{ actor_user_id: string }>(a.office.officeId);
  assert.deepEqual(officeAudit.map(row => row.actor_user_id), [a.office.userId], 'the office log names who retried');
  assert.equal((await bodyOf(await a.retry(sent.key.envelopeId, { version: await version() }))).body.code, 'SIGN_ENVELOPE_STATE', 'not after completion');
  assert.equal(sha256(original), sent.sha256);
});

test('no signing link reached a log line or a Sentry event', async () => {
  await telemetry.flush();
  assert.ok(secrets.size >= 7, 'the suite saw signing links');
  assert.ok(telemetry.sent.length > 0, 'the throttled notices were reported');
  const text = [...logged.lines, ...telemetry.sent].join('\n');
  for (const secret of secrets) assert.ok(!text.includes(secret), 'a signing link was logged or captured');
  assert.ok(outbox.length > 0);
});
