import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { authStore } from '../src/lib/database';
import {
  createAuth,
  PORTAL_OTP_MAX_ATTEMPTS,
  PORTAL_SESSION_SECONDS,
} from '../src/lib/auth-core';
import { withClientRegistration } from '../src/lib/client-portal/registration';
import { acceptPortalInvitation } from '../src/lib/client-portal/invitations';
import { portalHasPassword } from '../src/lib/client-portal/password';
import * as portal from '../src/lib/client-portal/service';
import * as agenda from '../src/lib/application/agenda-service';
import { createTask } from '../src/lib/client-portal/tasks';
import { noticeClient, PORTAL_NOTICE_DEBOUNCE_MINUTES } from '../src/lib/client-portal/notify';
import { findOfficeForUser } from '../src/lib/offices';
import { withPersonalEmailTransport } from '../src/lib/personal-chat/email-transport';
import type { WorkspaceContext } from '../src/lib/application/context';
import { LEGAL_VERSION } from '../src/lib/legal-version';

const origin = 'http://localhost:3000';
const password = 'Senha-segura-2026!';

function randomIp() {
  return `10.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;
}

async function createPortalFixture(options?: {
  emailVerificationEnabled?: boolean;
  portalOtpEnabled?: boolean;
  idleSeconds?: number;
  passwordResetEnabled?: boolean;
}) {
  const store = await authStore();
  const sentOtps: Array<{ email: string; otp: string; minutes: number }> = [];
  const sentVerifications: Array<{ email: string; url: string }> = [];
  const sentResets: Array<{ email: string; url: string }> = [];
  const secret = randomBytes(48).toString('base64url');
  const baseSettings = {
    secret,
    baseURL: origin,
    idleSeconds: options?.idleSeconds ?? 28800,
    ipHeaders: ['x-forwarded-for'],
    emailVerification: options?.emailVerificationEnabled ? {
      enabled: () => true,
      send: async ({ user, url }: { user: { id: string; email: string }; url: string }) => {
        sentVerifications.push({ email: user.email, url });
      },
    } : undefined,
    passwordReset: options?.passwordResetEnabled ? {
      enabled: () => true,
      send: async ({ user, url }: { user: { id: string; email: string }; url: string }) => {
        sentResets.push({ email: user.email, url });
      },
    } : undefined,
    portalOtp: {
      enabled: () => options?.portalOtpEnabled ?? true,
      send: async (input: { email: string; otp: string; minutes: number }) => {
        sentOtps.push(input);
      },
    },
  };

  const officeAuth = createAuth(store, testDb, { ...baseSettings, realm: 'office' });
  const portalAuth = createAuth(store, testDb, { ...baseSettings, realm: 'portal' });

  async function callAuth(instance: typeof officeAuth, basePath: string, path: string, body?: unknown, cookie?: string, ip = randomIp()) {
    const response = await instance.handler(new Request(`${origin}${basePath}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        origin,
        'x-forwarded-for': ip,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(cookie ? { cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }));
    const setCookies = response.headers.getSetCookie().map(v => v.split(';')[0]).join('; ');
    const data = await response.json().catch(() => null);
    return { response, data, cookie: setCookies };
  }

  const officeCall = (path: string, body?: unknown, cookie?: string, ip?: string) => callAuth(officeAuth, '/api/auth', path, body, cookie, ip);
  const portalCall = (path: string, body?: unknown, cookie?: string, ip?: string) => callAuth(portalAuth, '/api/portal-auth', path, body, cookie, ip);

  // Create an attorney + office (auto-verified via DB if office emailVerification is enabled for the test).
  const attorneyEmail = `${randomUUID()}@office.test`;
  const signup = await officeCall('/sign-up/email', {
    name: 'Dra. Carla',
    email: attorneyEmail,
    password,
    officeName: 'Escritório Teste',
    acceptedLegalVersion: LEGAL_VERSION,
  });
  assert.equal(signup.response.status, 200, JSON.stringify(signup.data));
  let attorneyCookie = signup.cookie;
  const attorneyUserId: string = signup.data.user.id;
  if (options?.emailVerificationEnabled) {
    await testDb.prepare('UPDATE "user" SET "emailVerified"=true WHERE id=?').run(attorneyUserId);
    const signedIn = await officeCall('/sign-in/email', { email: attorneyEmail, password });
    assert.equal(signedIn.response.status, 200, JSON.stringify(signedIn.data));
    attorneyCookie = signedIn.cookie;
  }
  const officeSession = (await officeCall('/get-session', undefined, attorneyCookie)).data;
  const office = await findOfficeForUser(testDb, attorneyUserId);
  assert.ok(office);
  const officeContext: WorkspaceContext = { userId: attorneyUserId, sessionId: officeSession.session.id, officeId: office.officeId };

  async function createInvitedClient(name = 'Cliente Portal') {
    const email = `${randomUUID()}@client.test`;
    const { client: { id: clientId } } = await agenda.createClient(officeContext, { name, email, stage: 'active' });
    const invited = await portal.invitePortal(officeContext, { clientId, email, version: 0 });
    const token = invited.invitationPath.split('/').at(-1)!;
    assert.ok(invited.access);
    return { clientId, email, token, accessId: invited.access.id };
  }

  return {
    officeAuth,
    portalAuth,
    officeCall,
    portalCall,
    officeContext,
    attorneyCookie,
    createInvitedClient,
    sentOtps,
    sentVerifications,
    sentResets,
  };
}

test('portal 6-digit OTP sends only to invited/active emails, enforces expiry and attempt limits, and reports unconfigured delivery', async () => {
  // 1) Email delivery not configured -> clear 503 EMAIL_DELIVERY_UNAVAILABLE
  const unconfigured = await createPortalFixture({ portalOtpEnabled: false });
  const invitedUnconfigured = await unconfigured.createInvitedClient();
  const unavailable = await unconfigured.portalCall('/email-otp/send-verification-otp', { email: invitedUnconfigured.email, type: 'sign-in' });
  assert.equal(unavailable.response.status, 503);
  assert.equal(unavailable.data?.code, 'EMAIL_DELIVERY_UNAVAILABLE');

  // 2) Configured delivery
  const f = await createPortalFixture({ portalOtpEnabled: true });

  // Stranger gets a neutral 200 without OTP creation or email delivery, and cannot sign in or sign up
  const stranger = `${randomUUID()}@stranger.test`;
  const strangerSend = await f.portalCall('/email-otp/send-verification-otp', { email: stranger, type: 'sign-in' });
  assert.equal(strangerSend.response.status, 200);
  assert.equal(f.sentOtps.length, 0);
  assert.equal(await testDb.prepare('SELECT 1 FROM verification WHERE identifier=?').get(`sign-in-otp-${stranger}`), undefined);
  const strangerSignIn = await f.portalCall('/sign-in/email-otp', { email: stranger, otp: '123456' });
  assert.equal(strangerSignIn.response.status, 400);
  assert.equal(strangerSignIn.data?.code, 'INVALID_OTP');
  assert.equal(await testDb.prepare('SELECT 1 FROM "user" WHERE lower(email)=lower(?)').get(stranger), undefined);

  // Unused OTP endpoints are disabled
  for (const blocked of ['/email-otp/request-password-reset', '/email-otp/reset-password', '/email-otp/change-email', '/email-otp/verify-email']) {
    const res = await f.portalCall(blocked, { email: stranger });
    assert.equal(res.response.status, 404, `Expected ${blocked} to return 404`);
  }

  // Invited client receives a 6-digit OTP
  const client = await f.createInvitedClient('João OTP');
  const send1 = await f.portalCall('/email-otp/send-verification-otp', { email: client.email, type: 'sign-in' });
  assert.equal(send1.response.status, 200, JSON.stringify(send1.data));
  assert.equal(f.sentOtps.length, 1);
  assert.match(f.sentOtps[0].otp, /^\d{6}$/);
  assert.equal(f.sentOtps[0].minutes, 10);

  // Wrong OTP increments attempts; reaching PORTAL_OTP_MAX_ATTEMPTS returns TOO_MANY_ATTEMPTS (not masked by rate limit)
  const ip = randomIp();
  const wrongOtp = f.sentOtps[0].otp === '000000' ? '999999' : '000000';
  for (let i = 0; i < PORTAL_OTP_MAX_ATTEMPTS; i++) {
    const attempt = await f.portalCall('/sign-in/email-otp', { email: client.email, otp: wrongOtp, acceptedLegalVersion: LEGAL_VERSION }, undefined, ip);
    assert.equal(attempt.response.status, 400);
    assert.equal(attempt.data?.code, 'INVALID_OTP');
  }
  const locked = await f.portalCall('/sign-in/email-otp', { email: client.email, otp: f.sentOtps[0].otp, acceptedLegalVersion: LEGAL_VERSION }, undefined, ip);
  assert.equal(locked.response.status, 403);
  assert.equal(locked.data?.code, 'TOO_MANY_ATTEMPTS');

  // Expired OTP is rejected with OTP_EXPIRED
  const send2 = await f.portalCall('/email-otp/send-verification-otp', { email: client.email, type: 'sign-in' });
  assert.equal(send2.response.status, 200);
  const expiredOtp = f.sentOtps[1].otp;
  await testDb.prepare(`UPDATE verification SET "expiresAt" = clock_timestamp() - interval '1 minute' WHERE identifier=?`)
    .run(`sign-in-otp-${client.email.toLowerCase()}`);
  const expiredRes = await f.portalCall('/sign-in/email-otp', { email: client.email, otp: expiredOtp, acceptedLegalVersion: LEGAL_VERSION });
  assert.equal(expiredRes.response.status, 400);
  assert.equal(expiredRes.data?.code, 'OTP_EXPIRED');

  // Valid OTP signs in invited client, marks emailVerified, activates portal access, notifies office, creates no office
  const send3 = await f.portalCall('/email-otp/send-verification-otp', { email: client.email, type: 'sign-in' });
  assert.equal(send3.response.status, 200);
  const validOtp = f.sentOtps[2].otp;
  // A first entry by code creates the account, so it needs the Terms like a sign-up; the code survives.
  const withoutTerms = await f.portalCall('/sign-in/email-otp', { email: client.email, otp: validOtp });
  assert.equal(withoutTerms.response.status, 400);
  assert.equal(withoutTerms.data?.code, 'LEGAL_ACCEPTANCE_REQUIRED');
  assert.equal(await testDb.prepare('SELECT 1 FROM "user" WHERE lower(email)=lower(?)').get(client.email), undefined);
  const signedIn = await f.portalCall('/sign-in/email-otp', { email: client.email, otp: validOtp, acceptedLegalVersion: LEGAL_VERSION });
  assert.equal(signedIn.response.status, 200, JSON.stringify(signedIn.data));
  assert.ok(await testDb.prepare("SELECT 1 FROM legal_acceptance WHERE user_id=?").get(signedIn.data.user.id));
  assert.match(signedIn.cookie, /^lume-portal\.session_token=/);
  const session = (await f.portalCall('/get-session', undefined, signedIn.cookie)).data;
  assert.equal(session.user.emailVerified, true);
  assert.equal(session.user.accountKind, 'client');
  assert.equal(session.session.realm, 'portal');
  assert.equal(await findOfficeForUser(testDb, session.user.id), undefined);
  assert.equal(await portalHasPassword(testDb, session.user.id), false);

  const accessRow = await testDb.prepare('SELECT user_id, accepted_at, token_hash FROM client_portal_access WHERE id=?').get<{ user_id: string; accepted_at: string | null; token_hash: string | null }>(client.accessId);
  assert.equal(accessRow?.user_id, session.user.id);
  assert.ok(accessRow?.accepted_at);
  assert.equal(accessRow?.token_hash, null);
  const activatedNotice = await testDb.prepare(`SELECT 1 FROM notification_event WHERE office_id=? AND event_type='portal.access.activated' AND source_id=?`).get(f.officeContext.officeId, client.clientId);
  assert.ok(activatedNotice);

  // Reusing the same OTP fails
  const reuse = await f.portalCall('/sign-in/email-otp', { email: client.email, otp: validOtp });
  assert.equal(reuse.response.status, 400);

  // Revoking portal access stops future OTP delivery and sign-in
  await portal.revokePortal(f.officeContext, { clientId: client.clientId, version: 1 });
  const sentBeforeRevoke = f.sentOtps.length;
  const revokedSend = await f.portalCall('/email-otp/send-verification-otp', { email: client.email, type: 'sign-in' });
  assert.equal(revokedSend.response.status, 200);
  assert.equal(f.sentOtps.length, sentBeforeRevoke);
  const revokedSignIn = await f.portalCall('/sign-in/email-otp', { email: client.email, otp: '123456' });
  assert.equal(revokedSignIn.response.status, 400);
  assert.equal(revokedSignIn.data?.code, 'INVALID_OTP');
});

test('invite acceptance works in one step without second verification (passwordless and with password) and notifies office only once a session exists', async () => {
  const f = await createPortalFixture({ emailVerificationEnabled: true });

  // Office realm still sends verification emails (no regression on office)
  assert.equal(f.sentVerifications.length, 1);

  // 1) Passwordless invite acceptance via /portal/accept-invite
  const c1 = await f.createInvitedClient('Maria Sem Senha');
  // Without withClientRegistration, endpoint is forbidden
  const uninvitedAttempt = await f.portalCall('/portal/accept-invite', { name: 'Maria Sem Senha', email: c1.email, acceptedLegalVersion: LEGAL_VERSION });
  assert.equal(uninvitedAttempt.response.status, 403);
  assert.equal(uninvitedAttempt.data?.code, 'PORTAL_INVITATION_REQUIRED');

  const accepted1 = await withClientRegistration(c1.token, () =>
    f.portalCall('/portal/accept-invite', { name: 'Maria Sem Senha', email: c1.email, acceptedLegalVersion: LEGAL_VERSION }),
  );
  assert.equal(accepted1.response.status, 200, JSON.stringify(accepted1.data));
  assert.match(accepted1.cookie, /^lume-portal\.session_token=/);
  // Zero additional verification emails sent for portal!
  assert.equal(f.sentVerifications.length, 1);

  const s1 = (await f.portalCall('/get-session', undefined, accepted1.cookie)).data;
  assert.equal(s1.user.emailVerified, true);
  assert.equal(s1.user.accountKind, 'client');
  assert.equal(await portalHasPassword(testDb, s1.user.id), false);
  const n1 = await testDb.prepare(`SELECT 1 FROM notification_event WHERE office_id=? AND event_type='portal.access.activated' AND source_id=?`).get(f.officeContext.officeId, c1.clientId);
  assert.ok(n1);

  // 2) Passworded invite acceptance via /sign-up/email (still no second verification email!)
  const c2 = await f.createInvitedClient('Carlos Com Senha');
  const accepted2 = await withClientRegistration(c2.token, () =>
    f.portalCall('/sign-up/email', {
      name: 'Carlos Com Senha',
      email: c2.email,
      password,
      officeName: 'Portal do cliente',
      acceptedLegalVersion: LEGAL_VERSION,
    }),
  );
  assert.equal(accepted2.response.status, 200, JSON.stringify(accepted2.data));
  assert.match(accepted2.cookie, /^lume-portal\.session_token=/);
  assert.equal(f.sentVerifications.length, 1);

  const s2 = (await f.portalCall('/get-session', undefined, accepted2.cookie)).data;
  assert.equal(s2.user.emailVerified, true);
  assert.equal(await portalHasPassword(testDb, s2.user.id), true);
  const n2 = await testDb.prepare(`SELECT 1 FROM notification_event WHERE office_id=? AND event_type='portal.access.activated' AND source_id=?`).get(f.officeContext.officeId, c2.clientId);
  assert.ok(n2);
});

test('portal sessions last 30 days (vs 8h office), and office revocation or global logout takes effect immediately', async () => {
  const f = await createPortalFixture({ idleSeconds: 28800 });
  const officeRow = await testDb.prepare('SELECT "expiresAt", "createdAt" FROM session WHERE id=?').get<{ expiresAt: string; createdAt: string }>(f.officeContext.sessionId);
  assert.ok(officeRow);
  const officeTtlSeconds = (new Date(officeRow.expiresAt).getTime() - new Date(officeRow.createdAt).getTime()) / 1000;
  assert.ok(officeTtlSeconds >= 28700 && officeTtlSeconds <= 28900, `Office TTL should be ~8h, got ${officeTtlSeconds}`);

  const c = await f.createInvitedClient('Ana Sessão');
  const accepted = await withClientRegistration(c.token, () =>
    f.portalCall('/portal/accept-invite', { name: 'Ana Sessão', email: c.email, acceptedLegalVersion: LEGAL_VERSION }),
  );
  assert.equal(accepted.response.status, 200);
  const portalSession = (await f.portalCall('/get-session', undefined, accepted.cookie)).data;
  const portalRow = await testDb.prepare('SELECT "expiresAt", "createdAt" FROM session WHERE id=?').get<{ expiresAt: string; createdAt: string }>(portalSession.session.id);
  assert.ok(portalRow);
  const portalTtlSeconds = (new Date(portalRow.expiresAt).getTime() - new Date(portalRow.createdAt).getTime()) / 1000;
  assert.ok(Math.abs(portalTtlSeconds - PORTAL_SESSION_SECONDS) < 60, `Portal TTL should be ~30d, got ${portalTtlSeconds}`);

  // Revocation by office immediately ends the portal session
  await portal.revokePortal(f.officeContext, { clientId: c.clientId, version: 1 });
  assert.equal((await f.portalCall('/get-session', undefined, accepted.cookie)).data, null);
});

test('optional password can be set for a passwordless portal account, changed, and recovered/reset', async () => {
  const f = await createPortalFixture({ passwordResetEnabled: true });
  const c = await f.createInvitedClient('Pedro Senha Opcional');
  const accepted = await withClientRegistration(c.token, () =>
    f.portalCall('/portal/accept-invite', { name: 'Pedro Senha Opcional', email: c.email, acceptedLegalVersion: LEGAL_VERSION }),
  );
  assert.equal(accepted.response.status, 200);
  const userId: string = accepted.data.user.id;
  assert.equal(await portalHasPassword(testDb, userId), false);

  // Set initial password via Better Auth server API (same call /api/client-portal/password uses)
  await f.portalAuth.api.setPassword({ body: { newPassword: password }, headers: new Headers({ cookie: accepted.cookie }) });
  assert.equal(await portalHasPassword(testDb, userId), true);

  // Password sign-in now works
  const signIn1 = await f.portalCall('/sign-in/email', { email: c.email, password });
  assert.equal(signIn1.response.status, 200);

  // Change password rejects wrong currentPassword and accepts right one
  const newPassword = 'Nova-senha-portal-2026!';
  const badChange = await f.portalCall('/change-password', { currentPassword: 'errada-password', newPassword }, signIn1.cookie);
  assert.equal(badChange.response.status, 400);
  const goodChange = await f.portalCall('/change-password', { currentPassword: password, newPassword, revokeOtherSessions: true }, signIn1.cookie);
  assert.equal(goodChange.response.status, 200);
  assert.equal((await f.portalCall('/sign-in/email', { email: c.email, password: newPassword })).response.status, 200);

  // Password recovery & reset also works for a passwordless account
  const c2 = await f.createInvitedClient('Lucia Recupera');
  const accepted2 = await withClientRegistration(c2.token, () =>
    f.portalCall('/portal/accept-invite', { name: 'Lucia Recupera', email: c2.email, acceptedLegalVersion: LEGAL_VERSION }),
  );
  assert.equal(await portalHasPassword(testDb, accepted2.data.user.id), false);
  const reqReset = await f.portalCall('/request-password-reset', { email: c2.email, redirectTo: `${origin}/client/reset-password` });
  assert.equal(reqReset.response.status, 200);
  assert.equal(f.sentResets.length, 1);
  const resetToken = new URL(f.sentResets[0].url).pathname.split('/').at(-1)
    ?? new URL(f.sentResets[0].url).searchParams.get('token');
  assert.ok(resetToken);
  const resetPassword = 'Senha-recuperada-2026!';
  const doReset = await f.portalCall('/reset-password', { token: resetToken, newPassword: resetPassword });
  assert.equal(doReset.response.status, 200, JSON.stringify(doReset.data));
  assert.equal(await portalHasPassword(testDb, accepted2.data.user.id), true);
  assert.equal((await f.portalCall('/sign-in/email', { email: c2.email, password: resetPassword })).response.status, 200);
});

test('createTask enforces active portal access and noticeClient sends deep links with DB-backed debounce for message and task', async () => {
  const f = await createPortalFixture();
  // Client without portal access cannot receive a portal task
  const { client: { id: noAccessClientId } } = await agenda.createClient(f.officeContext, { name: 'Sem Portal', email: `${randomUUID()}@client.test`, stage: 'active' });
  await assert.rejects(
    createTask(f.officeContext, { clientId: noAccessClientId, title: 'Enviar RG', wantsFile: true, idempotencyKey: randomUUID() }),
    { code: 'CONFLICT' },
  );

  // Invited and activated client can receive a task; revoked client cannot
  const c = await f.createInvitedClient('Helena Aviso');
  const task1 = await createTask(f.officeContext, { clientId: c.clientId, title: 'Enviar RG', wantsFile: true, idempotencyKey: randomUUID() });
  assert.ok(task1.id);
  const accepted = await withClientRegistration(c.token, () =>
    f.portalCall('/portal/accept-invite', { name: 'Helena Aviso', email: c.email, acceptedLegalVersion: LEGAL_VERSION }),
  );
  assert.equal(accepted.response.status, 200);

  // Configure fake personal email env for noticeClient + intercept HTTP via withPersonalEmailTransport
  const prevEnv = {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_EMAIL_API_TOKEN: process.env.CLOUDFLARE_EMAIL_API_TOKEN,
    TISES_MESSAGES_FROM: process.env.TISES_MESSAGES_FROM,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
  };
  process.env.CLOUDFLARE_ACCOUNT_ID = '0123456789abcdef0123456789abcdef';
  process.env.CLOUDFLARE_EMAIL_API_TOKEN = 'test-token';
  process.env.TISES_MESSAGES_FROM = 'avisos@signum.test';
  process.env.BETTER_AUTH_URL = 'https://portal.signum.test';

  try {
    const sentPayloads: Array<{ subject: string; text: string }> = [];
    let failNext = false;
    const fakeFetch = async (_url: URL, init: RequestInit) => {
      if (failNext) {
        failNext = false;
        return new Response(JSON.stringify({ success: false }), { status: 500, headers: { 'content-type': 'application/json' } });
      }
      const parsed = JSON.parse(String(init.body));
      sentPayloads.push({ subject: parsed.subject, text: parsed.text });
      return new Response(JSON.stringify({ success: true, result: { message_id: randomUUID(), delivered: [c.email] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    await withPersonalEmailTransport(fakeFetch, async () => {
      // Failed message send releases the debounce claim so a retry succeeds immediately
      failNext = true;
      await noticeClient(f.officeContext.officeId, c.clientId, 'message', { itemId: 'msg_fail' });
      assert.equal(sentPayloads.length, 0);

      // First message sends with deep link
      await noticeClient(f.officeContext.officeId, c.clientId, 'message', { itemId: 'msg_1' });
      assert.equal(sentPayloads.length, 1);
      assert.ok(sentPayloads[0].text.includes(`https://portal.signum.test/client?acesso=${c.accessId}&item=mensagens`));

      // Rapid second message within 15 minutes is debounced
      await noticeClient(f.officeContext.officeId, c.clientId, 'message', { itemId: 'msg_2' });
      assert.equal(sentPayloads.length, 1);

      // Task debounce is independent of message debounce
      await noticeClient(f.officeContext.officeId, c.clientId, 'task', { itemId: 'task-1' });
      assert.equal(sentPayloads.length, 2);
      assert.ok(sentPayloads[1].text.includes(`https://portal.signum.test/client?acesso=${c.accessId}&item=pedido%3Atask-1`));
      await noticeClient(f.officeContext.officeId, c.clientId, 'task', { itemId: 'task-2' });
      assert.equal(sentPayloads.length, 2);

      // Signatures are NOT debounced — both send immediately with deep links
      await noticeClient(f.officeContext.officeId, c.clientId, 'signature', { itemId: 'sig-1' });
      await noticeClient(f.officeContext.officeId, c.clientId, 'signature', { itemId: 'sig-2' });
      assert.equal(sentPayloads.length, 4);
      assert.ok(sentPayloads[2].text.includes(`https://portal.signum.test/client?acesso=${c.accessId}&item=assinatura%3Asig-1`));
      assert.ok(sentPayloads[3].text.includes(`https://portal.signum.test/client?acesso=${c.accessId}&item=assinatura%3Asig-2`));

      // Once debounce window expires (>15 min), the next message sends again
      await testDb.prepare(`UPDATE client_portal_access SET last_message_notice_at = clock_timestamp() - make_interval(mins => ?) WHERE id=?`)
        .run(PORTAL_NOTICE_DEBOUNCE_MINUTES + 1, c.accessId);
      await noticeClient(f.officeContext.officeId, c.clientId, 'message', { itemId: 'msg_3' });
      assert.equal(sentPayloads.length, 5);
      assert.ok(sentPayloads[4].text.includes(`https://portal.signum.test/client?acesso=${c.accessId}&item=mensagens`));
    });
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }

  // Revoking access blocks future createTask
  await portal.revokePortal(f.officeContext, { clientId: c.clientId, version: 1 });
  await assert.rejects(
    createTask(f.officeContext, { clientId: c.clientId, title: 'Após revogação', wantsFile: false, idempotencyKey: randomUUID() }),
    { code: 'CONFLICT' },
  );
});

test('portal blocks /change-email and acceptPortalInvitation does not verify an unverified office account', async () => {
  const f = await createPortalFixture({ emailVerificationEnabled: true });

  // 1) /api/portal-auth/change-email is disabled on the portal realm
  const c = await f.createInvitedClient('Cliente Sem Troca');
  const accepted = await withClientRegistration(c.token, () =>
    f.portalCall('/sign-up/email', {
      name: 'Cliente Sem Troca',
      email: c.email,
      password,
      officeName: 'Portal do cliente',
      acceptedLegalVersion: LEGAL_VERSION,
    }),
  );
  assert.equal(accepted.response.status, 200, JSON.stringify(accepted.data));
  const changeRes = await f.portalCall('/change-email', { newEmail: `${randomUUID()}@hijack.test`, currentPassword: password }, accepted.cookie);
  assert.equal(changeRes.response.status, 404);
  assert.equal(changeRes.data?.code, 'NOT_FOUND');
  assert.equal(
    (await testDb.prepare('SELECT email FROM "user" WHERE id=?').get<{ email: string }>(accepted.data.user.id))?.email,
    c.email,
  );

  // 2) Accepting a self-minted portal invite link does not flip emailVerified for an unverified office user
  const unverifiedEmail = `${randomUUID()}@unverified-office.test`;
  const officeSignUp = await f.officeCall('/sign-up/email', {
    name: 'Dr. Nao Verificado',
    email: unverifiedEmail,
    password,
    officeName: 'Escritório Não Verificado',
    acceptedLegalVersion: LEGAL_VERSION,
  });
  assert.equal(officeSignUp.response.status, 200, JSON.stringify(officeSignUp.data));
  const unverifiedUserId: string = officeSignUp.data.user.id;
  assert.equal(
    (await testDb.prepare('SELECT "emailVerified" FROM "user" WHERE id=?').get<{ emailVerified: boolean }>(unverifiedUserId))?.emailVerified,
    false,
  );

  const { client: { id: clientId } } = await agenda.createClient(f.officeContext, { name: 'Auto Convite', email: unverifiedEmail, stage: 'active' });
  const invited = await portal.invitePortal(f.officeContext, { clientId, email: unverifiedEmail, version: 0 });
  const token = invited.invitationPath.split('/').at(-1)!;

  const portalSignIn = await f.portalCall('/sign-in/email', { email: unverifiedEmail, password });
  assert.equal(portalSignIn.response.status, 200, JSON.stringify(portalSignIn.data));
  const portalSession = (await f.portalCall('/get-session', undefined, portalSignIn.cookie)).data;
  assert.ok(portalSession?.session?.id);

  await acceptPortalInvitation(testDb, token, { id: unverifiedUserId, email: unverifiedEmail }, { id: portalSession.session.id });

  const accessRow = await testDb.prepare('SELECT user_id, accepted_at FROM client_portal_access WHERE id=?').get<{ user_id: string | null; accepted_at: string | null }>(invited.access!.id);
  assert.equal(accessRow?.user_id, unverifiedUserId);
  assert.ok(accessRow?.accepted_at);
  assert.equal(
    (await testDb.prepare('SELECT "emailVerified" FROM "user" WHERE id=?').get<{ emailVerified: boolean }>(unverifiedUserId))?.emailVerified,
    false,
    'acceptPortalInvitation must not verify e-mail ownership for an existing office account',
  );
  const officeSignIn = await f.officeCall('/sign-in/email', { email: unverifiedEmail, password });
  assert.equal(officeSignIn.response.status, 403);
  assert.equal(officeSignIn.data?.code, 'EMAIL_NOT_VERIFIED');
});
