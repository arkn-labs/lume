import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import './test-setup';
import { verifyTurnstile } from '../src/lib/turnstile';

const realFetch = globalThis.fetch;
const env = { secret: process.env.TURNSTILE_SECRET_KEY, hostnames: process.env.TURNSTILE_HOSTNAMES };
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const [name, value] of [['TURNSTILE_SECRET_KEY', env.secret], ['TURNSTILE_HOSTNAMES', env.hostnames]] as const)
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
});

function siteverify(answer: object | Error, sent: URLSearchParams[] = []) {
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    sent.push(new URLSearchParams(String(init.body)));
    if (answer instanceof Error) throw answer;
    return Response.json(answer);
  }) as typeof fetch;
  return sent;
}

test('without a secret or a hostname allowlist the token is never sent', async () => {
  const sent = siteverify({ success: true, action: 'sign-up', hostname: 'justisia.com.br' });
  process.env.TURNSTILE_SECRET_KEY = 'segredo-de-teste';
  delete process.env.TURNSTILE_HOSTNAMES;
  assert.equal(await verifyTurnstile('token', null), false);
  process.env.TURNSTILE_HOSTNAMES = 'justisia.com.br';
  delete process.env.TURNSTILE_SECRET_KEY;
  assert.equal(await verifyTurnstile('token', null), false);
  assert.equal(sent.length, 0);
});
