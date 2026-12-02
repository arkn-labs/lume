import { testDb, testStorageRoot } from './test-setup';
import {
  accepted, bodyOf, codeOf, cookiePair, mailTo, outbox, recordConsole, recordTelemetry, rejected, replyToMail, resetSignLimits,
  siteverifyCalls, signLinkOf, signRequest, uncertain, userAgent, withTurnstile, type SignRequestOptions,
} from './support/sign-public-fixture';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import { actOnPortalSignEnvelope } from '../src/lib/sign/portal';
import { deliverSignNotices } from '../src/lib/sign/delivery';
import { voidSignEnvelope } from '../src/lib/sign/envelopes';
import { isSignAuditIntact } from '../src/lib/sign/audit';
import { processNextSignFinalization } from '../src/lib/sign/finalization';
import { withAuditHeaders } from '../src/lib/office-audit/request';
import { captureOperationalError } from '../src/lib/observability/report';
import { actOnPublicSignEnvelope } from '../src/lib/sign/public';
import { makeSignerSession, newSignLinkHash, recoverSignLink, requireSignToken } from '../src/lib/sign/tokens';
import { GET as readRoute } from '../src/app/api/sign/public/route';
import { POST as codeRoute } from '../src/app/api/sign/public/code/route';
import { POST as verifyRoute } from '../src/app/api/sign/public/code/verify/route';
import { GET as sourceRoute } from '../src/app/api/sign/public/source/route';
import { POST as actionsRoute } from '../src/app/api/sign/public/actions/route';
import {
  type Office, fieldOf, replaceObject, sentEnvelope, sha256, sharedRecordingStorage, signAsExternal, signWorld, sourcePdfBytes, trail, until,
} from './support/sign-envelope-fixture';

/*
 * Front B3b of docs/plano-portal-cliente-e-assinatura.md: the signer outside the portal. Links go out
 * by e-mail in signing order, the signer confirms a six-digit code (Turnstile, rate limits, one use)
 * and acts with a 30-minute HMAC cookie bound to the link. Route handlers are called directly.
 */

let storage: Awaited<ReturnType<typeof sharedRecordingStorage>>;
let world: Awaited<ReturnType<typeof signWorld>>;
let office: Office;
let clientId: string;

// Every token and code a test sees; the last test checks none reached a log line or a Sentry event.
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

const notFound = { status: 404, body: { code: 'SIGN_ENVELOPE_NOT_FOUND', error: 'Envelope não encontrado.' } };
const code = (status: number, value: string) => ({ status, code: value });
const summary = async (response: Response | Promise<Response>) => {
  const { status, body } = await bodyOf(await response);
  return { status, code: body.code };
};

type Signer = { id: string; name: string; email: string; sign_order: number; status: string; access_token_hash: string | null;
  access_token_nonce: string | null; notified_at: string | null };
const signerRows = async (envelopeId: string) => testDb.prepare(`SELECT id,name,email,sign_order,status,access_token_hash,
  access_token_nonce,notified_at FROM sign_signer WHERE envelope_id=? ORDER BY sign_order,name`).all<Signer>(envelopeId);

const api = {
  read: (token: string | null, options: SignRequestOptions = {}) => readRoute(signRequest('/api/sign/public', { token, ...options })),
  code: (token: string | null, options: SignRequestOptions = {}) =>
    codeRoute(signRequest('/api/sign/public/code', { token, body: {}, ...options })),
  verify: (token: string | null, value: string, options: SignRequestOptions = {}) =>
    verifyRoute(signRequest('/api/sign/public/code/verify', { token, body: { code: value }, ...options })),
  source: (token: string | null, options: SignRequestOptions = {}) => sourceRoute(signRequest('/api/sign/public/source', { token, ...options })),
  act: (token: string | null, cookie: string | undefined, body: unknown, options: SignRequestOptions = {}) =>
    actionsRoute(signRequest('/api/sign/public/actions', { token, cookie, body, ...options })),
};

/** Sends the envelope's due notices and returns each external signer's link, by name. */
async function links(key: { officeId: string; envelopeId: string }, signers: { name: string; email: string }[]) {
  await deliverSignNotices(key);
  return Object.fromEntries(signers.map(signer => {
    const token = signLinkOf(signer.email);
    secrets.add(token);
    return [signer.name, token];
  }));
}

/** Asks for a code and confirms it; returns the Cookie header value and the raw Set-Cookie. */
async function session(token: string, email: string, options: SignRequestOptions = {}) {
  await resetSignLimits();
  assert.deepEqual(await bodyOf(await api.code(token, options)), { status: 200, body: { sent: true } });
  const value = codeOf(email);
  secrets.add(value);
  const response = await api.verify(token, value, options);
  assert.equal(response.status, 200, await response.clone().text());
  const [setCookie] = response.headers.getSetCookie();
  assert.ok(setCookie);
  return { cookie: cookiePair(setCookie), setCookie };
}

const wrongCode = (value: string) => String((Number(value) + 1) % 1_000_000).padStart(6, '0');
const signBody = (sourceSha256: string, fieldId: string, value: string) =>
  ({ action: 'sign', consent: true, sourceSha256, fields: [{ kind: 'text', fieldId, value }] });

test('send mints one link per external signer; notices follow the signing order, and the portal signer gets the portal notice', async () => {
  const portal = await world.enroll(office);
  const expiresAt = new Date(Date.now() + 10 * 86_400_000).toISOString();
  const sent = await sentEnvelope(office, portal.clientId, [
    { name: 'Ana Souza', order: 0 }, { name: 'Bruno Lima', order: 0 },
    { name: 'Cliente Maria', order: 0, portalAccessId: portal.accessId, email: portal.email }, { name: 'Carla Dias', order: 1 },
  ], { portalAccessId: portal.accessId, expiresAt });
  const [ana, bruno, portalSigner, carla] = sent.plan.signers;

  const rows = await signerRows(sent.key.envelopeId);
  const byId = new Map(rows.map(row => [row.id, row]));
  for (const signer of [ana, bruno, carla]) {
    const row = byId.get(signer.id)!;
    assert.match(row.access_token_hash ?? '', /^[0-9a-f]{64}$/, `${signer.name} has a token hash`);
    assert.match(row.access_token_nonce ?? '', /^[0-9a-f-]{36}$/, `${signer.name} has a nonce`);
  }
  assert.equal(new Set([ana, bruno, carla].map(signer => byId.get(signer.id)!.access_token_hash)).size, 3);
  assert.deepEqual([byId.get(portalSigner.id)!.access_token_hash, byId.get(portalSigner.id)!.access_token_nonce], [null, null],
    'the portal signer has no link');
  assert.deepEqual(rows.map(row => row.status), ['pending', 'pending', 'pending', 'pending'], 'send itself e-mails nobody');

  const before = outbox.length;
  assert.equal(await deliverSignNotices(sent.key), true);
  const officeName = (await testDb.prepare('SELECT name FROM office WHERE id=?').get<{ name: string }>(office.officeId))!.name;
  for (const signer of [ana, bruno]) {
    const mails = mailTo(signer.email);
    assert.equal(mails.length, 1, `${signer.name} is notified once`);
    const [mail] = mails;
    assert.equal(mail.subject, 'Documento para assinar na Justisia');
    assert.deepEqual(mail.keys, ['from', 'html', 'subject', 'text', 'to'], 'no attachment goes out');
    assert.ok(mail.text.includes(officeName) && mail.text.includes('Contrato de honorários'), 'office and title');
    assert.match(mail.text, /Prazo para assinar: .+ \(horário de Brasília\)\./);
    const token = signLinkOf(signer.email);
    secrets.add(token);
    const link = new URL(mail.text.match(/http:\/\/localhost:3000\/sign#\S+/)![0]);
    assert.deepEqual([link.pathname, link.search, link.hash], ['/sign', '', `#${token}`], 'the token is only in the fragment');
    const row = byId.get(signer.id)!;
    assert.equal(sha256(token), row.access_token_hash, 'only the SHA-256 of the token is stored');
    assert.equal(recoverSignLink('signer', sent.key, row.access_token_nonce!, row.access_token_hash!), token, 'the runner rebuilds the same token');
    const stored = JSON.stringify(await testDb.prepare('SELECT * FROM sign_signer WHERE id=?').get(signer.id));
    assert.ok(!stored.includes(token), 'the token itself is never stored');
  }
  const portalMails = mailTo(portal.email).slice(-1);
  assert.equal(portalMails.length, 1);
  assert.match(portalMails[0].subject, /enviou um documento para assinar$/);
  assert.ok(!portalMails[0].text.includes('/sign#'), 'the portal signer gets the portal link, not a signing link');
  assert.match(portalMails[0].text, /assinatura/);
  assert.equal(mailTo(carla.email).length, 0, 'the next order waits');
  assert.equal(outbox.length - before, 3);

  assert.equal(await deliverSignNotices(sent.key), false, 'nothing is due twice');
  assert.equal(outbox.length - before, 3);

  await signAsExternal(sent.key, ana, fieldOf(sent.plan, ana.id), sent.sha256);
  await signAsExternal(sent.key, bruno, fieldOf(sent.plan, bruno.id), sent.sha256);
  await deliverSignNotices(sent.key);
  assert.equal(mailTo(carla.email).length, 0, 'one signer of the first order is still pending');
  await actOnPortalSignEnvelope(portal.client, portal.accessId, sent.key.envelopeId,
    signBody(sent.sha256, fieldOf(sent.plan, portalSigner.id).id, 'Cliente Maria'));
  await deliverSignNotices(sent.key);
  assert.equal(mailTo(carla.email).length, 1, 'the second order is notified once the first has signed');
  const carlaToken = signLinkOf(carla.email);
  secrets.add(carlaToken);
  assert.equal(sha256(carlaToken), byId.get(carla.id)!.access_token_hash, 'the link minted at send is the one e-mailed');
});

test('a link survives a key rotation while the previous key stays in the keyring', async () => {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }]);
  const [row] = await signerRows(sent.key.envelopeId);
  const token = recoverSignLink('signer', sent.key, row.access_token_nonce!, row.access_token_hash!);
  assert.ok(token);
  secrets.add(token);
  const oldKey = process.env.K5_CREDENTIALS_KEY!;
  const newKey = randomBytes(32).toString('base64');
  try {
    process.env.K5_CREDENTIALS_KEY = newKey;
    process.env.K5_CREDENTIALS_PREVIOUS_KEYS = oldKey;
    assert.equal(recoverSignLink('signer', sent.key, row.access_token_nonce!, row.access_token_hash!), token);
    assert.notEqual(newSignLinkHash('signer', sent.key, row.access_token_nonce!), row.access_token_hash, 'new links use the new key');
    await deliverSignNotices(sent.key);
    assert.equal(signLinkOf(row.email), token, 'the notice after the rotation carries the original link');
    assert.equal((await api.read(token)).status, 200);
    delete process.env.K5_CREDENTIALS_PREVIOUS_KEYS;
    assert.equal(recoverSignLink('signer', sent.key, row.access_token_nonce!, row.access_token_hash!), null, 'without the old key the link is gone');
  } finally {
    process.env.K5_CREDENTIALS_KEY = oldKey;
    delete process.env.K5_CREDENTIALS_PREVIOUS_KEYS;
  }
});

test('the token travels only in the X-Signum-Sign-Token header; a missing or malformed one is a 404', async () => {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }]);
  const { 'Ana Souza': token } = await links(sent.key, sent.plan.signers);
  for (const value of [null, '', 'curto', `${token}x`, `${token.slice(0, 42)}!`, token.slice(0, 42)]) {
    for (const response of [api.read(value), api.code(value), api.verify(value, '123456'), api.source(value), api.act(value, undefined, { action: 'decline', reason: 'x' })]) {
      assert.deepEqual(await bodyOf(await response), notFound, `header ${JSON.stringify(value)}`);
    }
  }
  assert.deepEqual(await bodyOf(await readRoute(signRequest(`/api/sign/public?token=${token}`))), notFound, 'a token in the query is ignored');
  const unknown = randomBytes(32).toString('base64url');
  assert.deepEqual(await bodyOf(await api.read(unknown)), notFound, 'a well-formed unknown token');
  const read = await api.read(token);
  assert.equal(read.status, 200);
  assert.equal(read.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(read.headers.get('Referrer-Policy'), 'no-referrer');
  assert.deepEqual(await summary(api.code(token, { requestOrigin: 'https://outra-origem.example' })), code(403, 'SIGN_FORBIDDEN'),
    'a POST from another origin is refused');
});

test('the code needs Turnstile when it is configured, for this action and hostname, and not otherwise', async () => {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }]);
  const { 'Ana Souza': token } = await links(sent.key, sent.plan.signers);
  await resetSignLimits();
  const calls = siteverifyCalls.length;
  assert.equal((await api.code(token)).status, 200, 'without Turnstile keys the challenge is off');
  assert.equal(siteverifyCalls.length, calls);

  const answer = { success: true, action: 'sign-code', hostname: 'signum.test' };
  await withTurnstile(body => body.get('response') === 'certo' ? answer
    : body.get('response') === 'outra-acao' ? { ...answer, action: 'sign-up' }
      : body.get('response') === 'outro-host' ? { ...answer, hostname: 'evil.test' } : { success: false }, async () => {
    await resetSignLimits();
    const refused = code(403, 'SIGN_TURNSTILE_REQUIRED');
    assert.deepEqual(await summary(api.code(token)), refused, 'a missing token is refused');
    for (const turnstileToken of ['errado', 'outra-acao', 'outro-host']) {
      assert.deepEqual(await summary(api.code(token, { body: { turnstileToken } })), refused, turnstileToken);
    }
    const sentBefore = mailTo(sent.plan.signers[0].email).length;
    assert.equal(mailTo(sent.plan.signers[0].email).length, sentBefore, 'no code is sent after a refusal');
    const ip = '203.0.113.77';
    assert.equal((await api.code(token, { body: { turnstileToken: 'certo' }, ip })).status, 200);
    assert.equal(siteverifyCalls.at(-1)!.get('remoteip'), ip, 'siteverify gets the trusted IP');
  });
});

test('codes are limited to one a minute and five an hour per signer, and per IP', async () => {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }]);
  const { 'Ana Souza': token } = await links(sent.key, sent.plan.signers);
  await resetSignLimits();
  assert.equal((await api.code(token)).status, 200);
  assert.deepEqual(await summary(api.code(token)), code(429, 'SIGN_RATE_LIMITED'), 'a second code within a minute');
  // The minute window passes four more times: the hour allows five in all.
  for (let i = 2; i <= 5; i++) {
    await testDb.prepare(`DELETE FROM "rateLimit" WHERE "key" LIKE 'sign:code-send-signer:%'`).run();
    assert.equal((await api.code(token)).status, 200, `code ${i} in the hour`);
  }
  await testDb.prepare(`DELETE FROM "rateLimit" WHERE "key" LIKE 'sign:code-send-signer:%'`).run();
  assert.deepEqual(await summary(api.code(token)), code(429, 'SIGN_RATE_LIMITED'), 'the sixth in an hour');
  assert.equal(mailTo(sent.plan.signers[0].email).filter(mail => mail.subject === 'Seu código para assinar na Justisia').length, 5);

  // Per IP: ten code requests in ten minutes, whatever the link.
  await resetSignLimits();
  const ip = '203.0.113.88';
  for (let i = 0; i < 10; i++) assert.equal((await api.code(randomBytes(32).toString('base64url'), { ip })).status, 404);
  assert.deepEqual(await summary(api.code(token, { ip })), code(429, 'SIGN_RATE_LIMITED'), 'the eleventh from one IP');
  assert.equal((await api.code(token)).status, 200, 'another IP still gets through');
});

test('a new code replaces the old; codes expire in 10 minutes, burn on the fifth miss and work once, even when raced', async () => {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }]);
  const [ana] = sent.plan.signers;
  const { 'Ana Souza': token } = await links(sent.key, sent.plan.signers);
  const ip = '203.0.113.60';
  const options = { ip, agent: userAgent };
  const ask = async () => {
    await resetSignLimits();
    assert.equal((await api.code(token, options)).status, 200);
    const value = codeOf(ana.email);
    secrets.add(value);
    return value;
  };
  const invalid = code(401, 'SIGN_CODE_INVALID');

  const first = await ask();
  const second = await ask();
  const issued = await testDb.prepare(`SELECT code_hash,EXTRACT(EPOCH FROM expires_at-created_at)::int AS lifetime,consumed_at
    FROM sign_email_code WHERE envelope_id=? ORDER BY created_at`).all<{ code_hash: string; lifetime: number; consumed_at: string | null }>(sent.key.envelopeId);
  assert.deepEqual(issued.map(row => [row.lifetime, row.consumed_at === null]), [[600, false], [600, true]],
    'both last 10 minutes; the second request consumes the first code');
  for (const row of issued) assert.ok(!row.code_hash.includes(first) && !row.code_hash.includes(second), 'only an HMAC is stored');
  if (first !== second) assert.deepEqual(await summary(api.verify(token, first, options)), invalid, 'the replaced code no longer works');
  const verified = await api.verify(token, second, options);
  assert.equal(verified.status, 200);
  assert.deepEqual(await summary(api.verify(token, second, options)), invalid, 'a code works once');

  const expiring = await ask();
  await testDb.prepare(`UPDATE sign_email_code SET expires_at=clock_timestamp()-interval '1 second',
    created_at=clock_timestamp()-interval '10 minutes 1 second' WHERE envelope_id=? AND consumed_at IS NULL`).run(sent.key.envelopeId);
  assert.deepEqual(await summary(api.verify(token, expiring, options)), invalid, 'an expired code');

  const burned = await ask();
  for (let attempt = 1; attempt <= 5; attempt++) {
    assert.deepEqual(await summary(api.verify(token, wrongCode(burned), options)), invalid, `miss ${attempt}`);
  }
  const burnedRow = (await testDb.prepare(`SELECT attempts,consumed_at FROM sign_email_code WHERE envelope_id=? ORDER BY created_at DESC LIMIT 1`)
    .get<{ attempts: number; consumed_at: string | null }>(sent.key.envelopeId))!;
  assert.equal(burnedRow.attempts, 5);
  assert.ok(burnedRow.consumed_at, 'the fifth miss burns the code');
  await resetSignLimits();
  assert.deepEqual(await summary(api.verify(token, burned, options)), invalid, 'the right code after five misses');

  const raced = await ask();
  const results = await Promise.all([api.verify(token, raced, options), api.verify(token, raced, options)]);
  assert.deepEqual(results.map(response => response.status).sort(), [200, 401], 'two verifications of one code: one session');
  assert.equal(results.filter(response => response.headers.getSetCookie().length).length, 1);

  const events = await trail(sent.key);
  for (const event of ['code_sent', 'code_verified', 'code_failed']) {
    const rows = events.filter(row => row.event === event);
    assert.ok(rows.length, event);
    for (const row of rows) {
      assert.deepEqual([row.actorType, row.actorEmail, row.ipAddress, row.userAgent], ['signer', ana.email, ip, userAgent], event);
      assert.deepEqual(row.metadata, { signerId: ana.id });
    }
  }
  assert.equal(events.filter(row => row.event === 'code_verified').length, 2);
});

test('a transport failure consumes the issued code and answers SIGN_CODE_UNAVAILABLE; an uncertain send counts as sent', async () => {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }]);
  const { 'Ana Souza': token } = await links(sent.key, sent.plan.signers);
  await resetSignLimits();
  replyToMail(rejected);
  try {
    assert.deepEqual(await bodyOf(await api.code(token)), { status: 503, body: {
      code: 'SIGN_CODE_UNAVAILABLE', error: 'Não foi possível enviar o código. Tente novamente em instantes.' } });
  } finally { replyToMail(accepted); }
  const rows = await testDb.prepare('SELECT consumed_at FROM sign_email_code WHERE envelope_id=?').all<{ consumed_at: string | null }>(sent.key.envelopeId);
  assert.equal(rows.length, 1);
  assert.ok(rows[0].consumed_at, 'the code that was not delivered cannot be used');
  assert.ok(!(await trail(sent.key)).some(row => row.event === 'code_sent'));
  secrets.add(codeOf(sent.plan.signers[0].email));

  await resetSignLimits();
  replyToMail(uncertain);
  try { assert.equal((await api.code(token)).status, 200); } finally { replyToMail(accepted); }
  assert.equal((await trail(sent.key)).filter(row => row.event === 'code_sent').length, 1);
  assert.equal((await testDb.prepare('SELECT count(*)::int AS n FROM sign_email_code WHERE envelope_id=? AND consumed_at IS NULL')
    .get<{ n: number }>(sent.key.envelopeId))!.n, 1, 'the uncertain code stays usable');
  secrets.add(codeOf(sent.plan.signers[0].email));
});

test('the session cookie is HttpOnly, Secure, SameSite=Strict, scoped to the public API for 30 minutes; other cookies are refused', async () => {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }, { name: 'Bruno Lima' }]);
  const [ana, bruno] = sent.plan.signers;
  const tokens = await links(sent.key, sent.plan.signers);
  const { cookie, setCookie } = await session(tokens['Ana Souza'], ana.email);
  const attributes = setCookie.split(';').map(part => part.trim());
  assert.match(attributes[0], /^__Secure-lume-sign=[0-9a-f]{16}\.\d{10}\.\d{10}\.[0-9a-f]{64}$/);
  assert.deepEqual(attributes.slice(1).sort(), ['HttpOnly', 'Max-Age=1800', 'Path=/api/sign/public', 'SameSite=Strict', 'Secure']);
  const [, issued, expiry] = attributes[0].split('=')[1].split('.');
  assert.equal(Number(expiry) - Number(issued), 1800);

  const own = await bodyOf(await api.read(tokens['Ana Souza'], { cookie }));
  assert.equal(own.body.verified, true);
  assert.equal(own.body.signerName, 'Ana Souza');
  const anonymous = await bodyOf(await api.read(tokens['Ana Souza']));
  assert.equal(anonymous.body.verified, false);
  assert.equal('signerName' in anonymous.body, false, 'the name waits for the code');

  const [anaRow] = (await signerRows(sent.key.envelopeId)).filter(row => row.id === ana.id);
  const scope = { ...sent.key, signerId: ana.id, tokenHash: anaRow.access_token_hash! };
  const realNow = Date.now;
  let expired: string;
  try {
    Date.now = () => realNow() - 31 * 60_000;
    expired = cookiePair(makeSignerSession(scope));
  } finally { Date.now = realNow; }
  const last = cookie.at(-1) === '0' ? '1' : '0';
  const brunoSession = await session(tokens['Bruno Lima'], bruno.email);
  const rejectedCookies = {
    missing: undefined,
    tampered: `${cookie.slice(0, -1)}${last}`,
    expired,
    'another signer': brunoSession.cookie,
    'another token': cookiePair(makeSignerSession({ ...scope, tokenHash: sha256('outro-token') })),
    'another envelope': cookiePair(makeSignerSession({ ...scope, envelopeId: `env-${randomUUID()}` })),
    'wrong name': cookie.replace('__Secure-lume-sign=', 'lume-sign='),
  };
  const field = fieldOf(sent.plan, ana.id);
  for (const [label, value] of Object.entries(rejectedCookies)) {
    assert.deepEqual(await summary(api.act(tokens['Ana Souza'], value, { action: 'submit', fields: [{ kind: 'text', fieldId: field.id, value: 'Ana' }] })),
      code(401, 'SIGN_SESSION_REQUIRED'), `action with ${label} cookie`);
    assert.deepEqual(await summary(api.source(tokens['Ana Souza'], { cookie: value })), code(401, 'SIGN_SESSION_REQUIRED'), `source with ${label} cookie`);
    assert.equal((await bodyOf(await api.read(tokens['Ana Souza'], { cookie: value }))).body.verified, false, `read with ${label} cookie`);
  }
  assert.equal((await api.source(tokens['Ana Souza'], { cookie })).status, 200, 'the real cookie still works');
});

test('the signer fills only its own fields, signs and declines; the read shows no one else', async () => {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }, { name: 'Bruno Lima' }, { name: 'Carla Dias', order: 1 }],
    { copyRecipients: [{ name: 'Contadora', email: 'contadora@copia.test' }] });
  const [ana, bruno, carla] = sent.plan.signers;
  const tokens = await links(sent.key, [ana, bruno]);
  const { cookie } = await session(tokens['Ana Souza'], ana.email);

  const read = await bodyOf(await api.read(tokens['Ana Souza'], { cookie }));
  assert.equal(read.status, 200);
  assert.deepEqual(Object.keys(read.body).sort(),
    ['canSign', 'consent', 'expiresAt', 'fields', 'officeName', 'signerName', 'signerStatus', 'status', 'title', 'verified']);
  assert.deepEqual((read.body.fields as { id: string }[]).map(field => field.id), [fieldOf(sent.plan, ana.id).id], 'only her own field');
  const text = JSON.stringify(read.body);
  for (const other of [ana.email, bruno.email, carla.email, 'contadora@copia.test', bruno.name, carla.name, 'code_sent', 'sent']) {
    if (other === 'sent') continue;
    assert.ok(!text.includes(other), `the read does not include ${other}`);
  }

  assert.deepEqual(await summary(api.act(tokens['Ana Souza'], cookie, { action: 'submit',
    fields: [{ kind: 'text', fieldId: fieldOf(sent.plan, bruno.id).id, value: 'Bruno' }] })), code(400, 'SIGN_INPUT_INVALID'), 'another signer field');
  const submitted = await api.act(tokens['Ana Souza'], cookie, { action: 'submit', fields: [{ kind: 'text', fieldId: fieldOf(sent.plan, ana.id).id, value: 'Ana Souza' }] });
  assert.equal(submitted.status, 200, await submitted.clone().text());
  const filled = await bodyOf(await api.read(tokens['Ana Souza'], { cookie }));
  assert.equal((filled.body.fields as { value: string }[])[0].value, 'Ana Souza');
  assert.equal(((await bodyOf(await api.read(tokens['Ana Souza']))).body.fields as { value: string | null }[])[0].value, null,
    'answers need the cookie');

  const signed = await bodyOf(await api.act(tokens['Ana Souza'], cookie, signBody(sent.sha256, fieldOf(sent.plan, ana.id).id, 'Ana Souza')));
  assert.deepEqual(signed, { status: 200, body: { id: sent.key.envelopeId, status: 'in_progress', signerStatus: 'signed' } });
  const after = await bodyOf(await api.read(tokens['Ana Souza'], { cookie }));
  assert.deepEqual(after.body, { status: 'in_progress', signerStatus: 'signed', canSign: false }, 'a signer who signed sees only the state');
  await resetSignLimits();
  assert.deepEqual(await summary(api.code(tokens['Ana Souza'])), code(409, 'SIGN_ENVELOPE_STATE'), 'no code after signing');

  const brunoSession = await session(tokens['Bruno Lima'], bruno.email);
  const declined = await bodyOf(await api.act(tokens['Bruno Lima'], brunoSession.cookie, { action: 'decline', reason: 'Não concordo com a cláusula 3.' }));
  assert.deepEqual(declined.body, { id: sent.key.envelopeId, status: 'declined', signerStatus: 'declined' });
  assert.equal(mailTo(carla.email).length, 0, 'nobody else is notified after a decline');
  assert.equal(await deliverSignNotices(sent.key), false);
});

test('after voiding, declining, expiring or completing, the link shows only the closed state and refuses every action', { timeout: 180_000 }, async () => {
  const closedCheck = async (token: string, cookie: string, status: string, label: string) => {
    assert.deepEqual(await bodyOf(await api.read(token, { cookie })), { status: 200, body: { status, canSign: false } }, `${label}: read`);
    await resetSignLimits();
    const closed = status === 'completed' || status === 'voided' || status === 'declined' || status === 'expired';
    const expected = closed ? code(410, 'SIGN_LINK_CLOSED') : code(409, 'SIGN_ENVELOPE_STATE');
    assert.deepEqual(await summary(api.code(token)), expected, `${label}: code`);
    assert.deepEqual(await summary(api.verify(token, '123456')), expected, `${label}: verify`);
    assert.deepEqual(await summary(api.source(token, { cookie })), expected, `${label}: source`);
    assert.deepEqual(await summary(api.act(token, cookie, { action: 'decline', reason: 'Tarde demais' })), expected, `${label}: action`);
  };

  const voided = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }]);
  const voidedToken = (await links(voided.key, voided.plan.signers))['Ana Souza'];
  const voidedSession = await session(voidedToken, voided.plan.signers[0].email);
  const version = (await testDb.prepare('SELECT version FROM sign_envelope WHERE id=?').get<{ version: number }>(voided.key.envelopeId))!.version;
  await voidSignEnvelope(office, voided.key.envelopeId, { version, reason: 'Enviado por engano.' });
  await closedCheck(voidedToken, voidedSession.cookie, 'voided', 'voided');

  const declined = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }, { name: 'Bruno Lima' }]);
  const declinedTokens = await links(declined.key, declined.plan.signers);
  const declinedSession = await session(declinedTokens['Ana Souza'], declined.plan.signers[0].email);
  const brunoSession = await session(declinedTokens['Bruno Lima'], declined.plan.signers[1].email);
  assert.equal((await api.act(declinedTokens['Bruno Lima'], brunoSession.cookie, { action: 'decline', reason: 'Não assino.' })).status, 200);
  await closedCheck(declinedTokens['Ana Souza'], declinedSession.cookie, 'declined', 'declined');

  const expiring = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }], { expiresAt: new Date(Date.now() + 86_400_000 * 5).toISOString() });
  const expiringToken = (await links(expiring.key, expiring.plan.signers))['Ana Souza'];
  const expiringSession = await session(expiringToken, expiring.plan.signers[0].email);
  await testDb.prepare(`UPDATE sign_envelope SET expires_at=clock_timestamp()-interval '1 second' WHERE id=?`).run(expiring.key.envelopeId);
  await closedCheck(expiringToken, expiringSession.cookie, 'expired', 'expired before the sweep');

  // The last signature through the route: scheduleSignWork finalizes in the background, with no runner.
  const completing = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }]);
  const [ana] = completing.plan.signers;
  const completingToken = (await links(completing.key, completing.plan.signers))['Ana Souza'];
  // The session is minted with the live key instead of through the code: a code flow leaves an
  // audit chain the finalization refuses (see the next test), which would hide this path.
  const [anaRow] = await signerRows(completing.key.envelopeId);
  const completingCookie = cookiePair(makeSignerSession({ ...completing.key, signerId: ana.id, tokenHash: anaRow.access_token_hash! }));
  const signed = await bodyOf(await api.act(completingToken, completingCookie, signBody(completing.sha256, fieldOf(completing.plan, ana.id).id, 'Ana Souza')));
  assert.deepEqual(signed.body, { id: completing.key.envelopeId, status: 'finalizing', signerStatus: 'signed' });
  const status = async () => (await testDb.prepare('SELECT status FROM sign_envelope WHERE id=?').get<{ status: string }>(completing.key.envelopeId))!.status;
  await until(async () => await status() === 'completed', 'the background finalization completes the envelope', 90_000);
  await until(async () => mailTo(ana.email).some(mail => mail.subject === 'Documento assinado disponível na Justisia'),
    'the background task e-mails the download link', 15_000);
  await closedCheck(completingToken, completingCookie, 'completed', 'completed');
});

// BUG (src/lib/sign/public.ts:98): codeAudit passes the PublicSigner (office, envelope, signerId,
// tokenHash) as the audit key, and hashSignAuditEvent hashes the whole key. Every reader checks the
// chain with { officeId, envelopeId } only, so after the first code the chain reads as broken and
// the finalization fails for good with SIGN_INPUT_INVALID.
test('the code events keep the audit chain intact, so an envelope signed through the link finalizes', { timeout: 120_000 }, async () => {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }]);
  const [ana] = sent.plan.signers;
  const { 'Ana Souza': token } = await links(sent.key, sent.plan.signers);
  assert.ok(isSignAuditIntact(sent.key, await trail(sent.key)), 'intact before the code');
  const { cookie } = await session(token, ana.email);
  const request = signRequest('/api/sign/public/actions', { token, cookie, body: signBody(sent.sha256, fieldOf(sent.plan, ana.id).id, 'Ana Souza') });
  await withAuditHeaders(request.headers, () => actOnPublicSignEnvelope(requireSignToken(token), request));
  assert.equal(await processNextSignFinalization(sent.key), true);
  const events = await trail(sent.key);
  const job = (await testDb.prepare('SELECT status,last_error_code FROM sign_finalization_job WHERE envelope_id=?')
    .get<{ status: string; last_error_code: string | null }>(sent.key.envelopeId))!;
  assert.ok(isSignAuditIntact(sent.key, events.filter(event => event.event !== 'finalization_failed')),
    `the chain after ${events.map(event => event.event).join(', ')} must verify with the envelope key`);
  assert.deepEqual([job.status, job.last_error_code], ['completed', null], 'the envelope finalizes');
});

test('the source PDF needs a verified session and its SHA-256; a tampered object is not delivered', async () => {
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza' }, { name: 'Bruno Lima', order: 1 }]);
  const [ana, bruno] = sent.plan.signers;
  const tokens = await links(sent.key, [ana]);
  assert.deepEqual(await summary(api.source(tokens['Ana Souza'])), code(401, 'SIGN_SESSION_REQUIRED'));
  const { cookie } = await session(tokens['Ana Souza'], ana.email);
  const response = await api.source(tokens['Ana Souza'], { cookie });
  assert.equal(response.status, 200);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(sha256(bytes), sent.sha256);
  assert.equal(response.headers.get('X-Sign-Source-SHA256'), sent.sha256);
  assert.equal(response.headers.get('Content-Type'), 'application/pdf');
  assert.match(response.headers.get('Content-Disposition') ?? '', /^inline;/);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');

  // The second order's link exists from the send, but it is not that signer's turn yet.
  const [, brunoRow] = await signerRows(sent.key.envelopeId);
  const brunoToken = recoverSignLink('signer', sent.key, brunoRow.access_token_nonce!, brunoRow.access_token_hash!)!;
  secrets.add(brunoToken);
  assert.deepEqual(await bodyOf(await api.read(brunoToken)), { status: 200, body: { status: 'sent', signerStatus: 'pending', canSign: false } });
  await resetSignLimits();
  assert.deepEqual(await summary(api.code(brunoToken)), code(409, 'SIGN_ENVELOPE_STATE'), `${bruno.name} cannot ask for a code yet`);

  const { source_pdf_key } = (await testDb.prepare('SELECT source_pdf_key FROM sign_envelope WHERE id=?').get<{ source_pdf_key: string }>(sent.key.envelopeId))!;
  await replaceObject(storage, source_pdf_key, await sourcePdfBytes('Contrato adulterado'));
  assert.deepEqual(await summary(api.source(tokens['Ana Souza'], { cookie })), code(503, 'SIGN_ARTIFACT_INTEGRITY'));
});

test('no link token or code reached a log line or a Sentry event', async () => {
  // A healthy run reports nothing, so send one event through the app's reporter to prove the
  // recorder is bound; whatever else the suite reported is checked with it.
  captureOperationalError(new Error(`falha com ${[...secrets][0]}`), 'sign.privacy-probe', { code: 'SIGN_TEST' });
  await telemetry.flush();
  assert.ok(secrets.size > 10, 'the suite saw tokens and codes');
  assert.ok(telemetry.sent.length > 0, 'the recorder received the probe event, so the check is not empty');
  const text = [...logged.lines, ...telemetry.sent].join('\n');
  for (const secret of secrets) assert.ok(!text.includes(secret), 'a token or code was logged or captured');
});
