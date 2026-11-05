import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import test from 'node:test';
import { PushTransportError } from '@k5/contracts/notifications/push-contract';
import { ApnsSender, FcmSender, nativeSendersFromEnv, type Fetch, type NativePushMessage } from '../src/lib/notifications/native-push';

type Call = { url: string; headers: Record<string, string>; body: string };

/** A fetch that records each call and answers from a queue, as Google's and Apple's servers would. */
function recorder(...answers: { status: number; body?: unknown; headers?: Record<string, string> }[]) {
  const calls: Call[] = [];
  const fetch: Fetch = async (url, init) => {
    calls.push({ url, headers: init.headers, body: init.body });
    const answer = answers.shift() ?? { status: 500 };
    return {
      status: answer.status,
      headers: { get: name => answer.headers?.[name] ?? null },
      text: async () => (answer.body === undefined ? '' : JSON.stringify(answer.body)),
    };
  };
  return { calls, fetch };
}

function jwtParts(token: string) {
  const [header, claims, signature] = token.split('.');
  const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  return { header: decode(header), claims: decode(claims), signed: Buffer.from(`${header}.${claims}`), signature: Buffer.from(signature, 'base64url') };
}

const message: NativePushMessage = {
  token: 'token-do-aparelho', title: 'Lume', body: 'Tarefa com vencimento hoje', notificationId: 'evento-1', ttl: 3600, collapseKey: 'grupo',
};

const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const account = {
  project_id: 'lume-teste', client_email: 'push@lume-teste.iam.gserviceaccount.com',
  private_key: rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
};

test('fcm: signs a Google token the service account public key verifies, then sends generic text', async () => {
  const google = recorder({ status: 200, body: { access_token: 'acesso', expires_in: 3600 } }, { status: 200, body: { name: 'm' } }, { status: 200, body: {} });
  const sender = new FcmSender(account, google.fetch, () => Date.parse('2026-11-05T12:00:00Z'));
  assert.deepEqual(await sender.send(message), { accepted: true, statusCode: 200 });

  const assertion = new URLSearchParams(google.calls[0].body).get('assertion')!;
  const jwt = jwtParts(assertion);
  assert.equal(jwt.header.alg, 'RS256');
  assert.equal(jwt.claims.iss, account.client_email);
  assert.equal(jwt.claims.scope, 'https://www.googleapis.com/auth/firebase.messaging');
  assert.equal(verify('RSA-SHA256', jwt.signed, rsa.publicKey, jwt.signature), true);

  const sent = google.calls[1];
  assert.equal(sent.url, 'https://fcm.googleapis.com/v1/projects/lume-teste/messages:send');
  assert.equal(sent.headers.authorization, 'Bearer acesso');
  assert.deepEqual(JSON.parse(sent.body).message, {
    token: 'token-do-aparelho', notification: { title: 'Lume', body: 'Tarefa com vencimento hoje' },
    data: { notificationId: 'evento-1' }, android: { priority: 'NORMAL', ttl: '3600s', collapse_key: 'grupo' },
  });

  // The access token is reused until it nears its end.
  await sender.send(message);
  assert.equal(google.calls.length, 3);
});

test('fcm: a token Firebase no longer knows comes back as 410, other failures keep their status', async () => {
  const unregistered = recorder({ status: 200, body: { access_token: 'a', expires_in: 3600 } },
    { status: 404, body: { error: { details: [{ errorCode: 'UNREGISTERED' }] } } });
  await assert.rejects(new FcmSender(account, unregistered.fetch).send(message), (error: PushTransportError) => error.statusCode === 410 && error.code === '410_UNREGISTERED');
  const busy = recorder({ status: 200, body: { access_token: 'a', expires_in: 3600 } }, { status: 503, headers: { 'retry-after': '30' } });
  await assert.rejects(new FcmSender(account, busy.fetch).send(message), (error: PushTransportError) => error.statusCode === 503 && error.retryAfter === '30');
});

const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const apns = { keyId: 'ABC123DEFG', teamId: 'TEAM123456', bundleId: 'software.lume.app', privateKey: ec.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() };

test('apns: an ES256 provider token Apple can verify, the sandbox host for development builds, and generic text', async () => {
  const apple = recorder({ status: 200 });
  const now = Date.parse('2026-11-05T12:00:00Z');
  await new ApnsSender(apns, apple.fetch, () => now).send({ ...message, token: 'ab'.repeat(32), apnsEnvironment: 'sandbox' });
  const [call] = apple.calls;
  assert.equal(call.url, `https://api.sandbox.push.apple.com/3/device/${'ab'.repeat(32)}`);
  assert.equal(call.headers['apns-topic'], 'software.lume.app');
  assert.equal(call.headers['apns-push-type'], 'alert');
  assert.equal(call.headers['apns-expiration'], String(now / 1000 + 3600));
  assert.equal(call.headers['apns-collapse-id'], 'grupo');
  assert.deepEqual(JSON.parse(call.body), { aps: { alert: { title: 'Lume', body: 'Tarefa com vencimento hoje' }, sound: 'default' }, notificationId: 'evento-1' });

  const jwt = jwtParts(call.headers.authorization.replace(/^bearer /, ''));
  assert.deepEqual(jwt.header, { alg: 'ES256', kid: 'ABC123DEFG' });
  assert.equal(jwt.claims.iss, 'TEAM123456');
  assert.equal(verify('sha256', jwt.signed, { key: ec.publicKey, dsaEncoding: 'ieee-p1363' }, jwt.signature), true);
});

test('apns: production by default, and a device Apple rejects comes back as 410', async () => {
  const apple = recorder({ status: 400, body: { reason: 'BadDeviceToken' } });
  await assert.rejects(new ApnsSender(apns, apple.fetch).send(message), (error: PushTransportError) => error.statusCode === 410);
  assert.match(apple.calls[0].url, /^https:\/\/api\.push\.apple\.com\/3\/device\//);
  const throttled = recorder({ status: 429, body: { reason: 'TooManyRequests' } });
  await assert.rejects(new ApnsSender(apns, throttled.fetch).send(message), (error: PushTransportError) => error.statusCode === 429);
});

test('native senders: blank turns a service off, halfway configured stops the worker', () => {
  assert.deepEqual(nativeSendersFromEnv({}), {});
  const both = nativeSendersFromEnv({
    K5_FCM_SERVICE_ACCOUNT: JSON.stringify(account), K5_APNS_KEY_ID: apns.keyId, K5_APNS_TEAM_ID: apns.teamId, K5_APNS_PRIVATE_KEY: apns.privateKey,
  });
  assert.ok(both.fcm instanceof FcmSender);
  assert.ok(both.apns instanceof ApnsSender);
  assert.throws(() => nativeSendersFromEnv({ K5_APNS_KEY_ID: apns.keyId }), /K5_APNS_KEY_ID, K5_APNS_TEAM_ID e K5_APNS_PRIVATE_KEY/);
  assert.throws(() => nativeSendersFromEnv({ K5_FCM_SERVICE_ACCOUNT: 'não é json' }), /K5_FCM_SERVICE_ACCOUNT/);
});
