import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { authStore, withPostgres } from '../src/lib/database';
import { findOfficeForUser } from '../src/lib/offices';
import { grantModule, revokeModuleGrant } from '../src/lib/billing/modules';
import { recordAcceptance } from '../src/lib/legal-acceptance';
import { createVaultCase } from '../src/lib/vault';
import { LEGAL_VERSION } from '../src/lib/legal-version';

const origin = 'http://localhost:3000';

test('the case triage API accepts only a trusted personal opt-in and never serves a locked or foreign case', async t => {
  process.env.BETTER_AUTH_SECRET = randomBytes(48).toString('base64url');
  process.env.BETTER_AUTH_URL = origin;
  const pool = await authStore();
  const backend = globalThis as typeof globalThis & { k5Postgres?: { database: typeof testDb; store: typeof pool } };
  const previous = backend.k5Postgres;
  backend.k5Postgres = { database: testDb, store: pool };
  t.after(() => { backend.k5Postgres = previous; });
  const { auth } = await import('../src/lib/auth');
  const { GET, PATCH } = await import('../src/app/api/cases/[caseId]/publication-triage/route');
  const { PUT: setPolicy } = await import('../src/app/api/cases/[caseId]/policy/route');

  async function signUp() {
    const response = await withPostgres(pool, () => auth.handler(new Request(`${origin}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Pessoa', officeName: 'Escritório de teste', email: `${randomUUID()}@example.test`,
        password: 'Senha-sintetica-2026!', acceptedLegalVersion: LEGAL_VERSION,
      }),
    })));
    assert.equal(response.status, 200, await response.clone().text());
    const { user } = await response.json() as { user: { id: string } };
    const office = await findOfficeForUser(testDb, user.id);
    assert.ok(office);
    return { userId: user.id, officeId: office.officeId, cookie: response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ') };
  }

  const owner = await signUp();
  const outsider = await signUp();
  const { case: vaultCase } = await createVaultCase(owner.officeId, owner.userId, 'Caso de teste');
  const caseId = vaultCase.id;

  function read(cookie?: string, id = caseId, query = '') {
    const request = new Request(`${origin}/api/cases/${encodeURIComponent(id)}/publication-triage${query}`, { headers: cookie ? { cookie } : {} });
    return withPostgres(pool, () => GET(request, { params: Promise.resolve({ caseId: id }) }));
  }

  function patch(body: string, { cookie = owner.cookie, requestOrigin = origin, type = 'application/json' } = {}) {
    const request = new Request(`${origin}/api/cases/${caseId}/publication-triage`, {
      method: 'PATCH', headers: { cookie, origin: requestOrigin, 'content-type': type }, body,
    });
    return withPostgres(pool, () => PATCH(request, { params: Promise.resolve({ caseId }) }));
  }

  assert.equal((await read()).status, 401);
  assert.equal((await patch('{"enabled":true}', { cookie: '' })).status, 401);
  const locked = await read(owner.cookie);
  assert.equal(locked.status, 403);
  assert.equal((await locked.json()).code, 'MODULE_LOCKED');
  assert.equal(locked.headers.get('cache-control'), 'private, no-store');
  assert.equal((await patch('{"enabled":true}')).status, 403);

  await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(owner.userId);
  const grants = await Promise.all([owner, outsider].map(person => {
    const requestId = randomUUID();
    return grantModule(owner.userId, person.officeId, {
      module: 'publications', until: new Date(Date.now() + 86_400_000).toISOString(), reason: 'Teste', requestId,
    }).then(() => requestId);
  }));

  const initial = await read(owner.cookie);
  assert.equal(initial.status, 200);
  assert.equal(initial.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await initial.json(), { enabled: false, items: [] });
  assert.equal((await read(owner.cookie, 'case/invalid')).status, 400);
  assert.equal((await patch('{"enabled":true}', { requestOrigin: 'https://externo.example' })).status, 403);
  assert.equal((await patch('{"enabled":true}', { type: 'text/plain' })).status, 415);
  assert.equal((await patch(' '.repeat(1025) + '{"enabled":true}')).status, 413);
  for (const body of ['null', '{}', '{"enabled":"false"}', '{"enabled":', JSON.stringify({ enabled: true, caseId, userId: owner.userId })]) {
    assert.equal((await patch(body)).status, 400, body);
  }
  assert.deepEqual(await (await read(owner.cookie)).json(), { enabled: false, items: [] });

  const notice = await patch('{"enabled":true}');
  assert.equal(notice.status, 428);
  assert.equal((await notice.json()).code, 'AI_NOTICE_REQUIRED');
  assert.deepEqual(await (await read(owner.cookie)).json(), { enabled: false, items: [] });
  await recordAcceptance(testDb, owner.userId, 'ai_notice');
  assert.deepEqual(await (await read(owner.cookie)).json(), { enabled: false, items: [] });

  const enabled = await patch('{"enabled":true}');
  assert.equal(enabled.status, 200, await enabled.clone().text());
  assert.equal(enabled.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await enabled.json(), { enabled: true, items: [] });
  const foreign = await read(outsider.cookie, caseId, `?officeId=${owner.officeId}&userId=${owner.userId}`);
  assert.ok(foreign.status === 403 || foreign.status === 404);
  assert.equal(Object.hasOwn(await foreign.json(), 'items'), false);
  const foreignPatch = await patch('{"enabled":false}', { cookie: outsider.cookie });
  assert.ok(foreignPatch.status === 403 || foreignPatch.status === 404);
  assert.deepEqual(await (await read(owner.cookie)).json(), { enabled: true, items: [] });

  // An older notice must not trap a person in an opt-in they can no longer start.
  await testDb.prepare("UPDATE legal_acceptance SET version='0' WHERE user_id=? AND document='ai_notice'").run(owner.userId);
  assert.deepEqual(await (await read(owner.cookie)).json(), { enabled: true, items: [] });
  assert.deepEqual(await (await patch('{"enabled":false}')).json(), { enabled: false, items: [] });
  assert.deepEqual(await (await read(owner.cookie)).json(), { enabled: false, items: [] });
  await recordAcceptance(testDb, owner.userId, 'ai_notice');

  const policyRequest = new Request(`${origin}/api/cases/${caseId}/policy`, {
    method: 'PUT', headers: { cookie: owner.cookie, origin, 'content-type': 'application/json' }, body: '{"enabled":false}',
  });
  assert.equal((await withPostgres(pool, () => setPolicy(policyRequest, { params: Promise.resolve({ caseId }) }))).status, 200);
  const disabled = await read(owner.cookie);
  if (disabled.ok) assert.deepEqual(await disabled.json(), { enabled: false, items: [] });
  else assert.equal(disabled.status, 403);
  assert.equal((await patch('{"enabled":true}')).status, 403);

  await revokeModuleGrant(owner.userId, owner.officeId, grants[0]);
  // A platform administrator opens every extra module without a grant; the office's own lock shows once that access ends.
  assert.equal((await read(owner.cookie)).status, 200);
  await testDb.prepare('DELETE FROM platform_admin WHERE user_id=?').run(owner.userId);
  const revoked = await read(owner.cookie);
  assert.equal(revoked.status, 403);
  assert.equal((await revoked.json()).code, 'MODULE_LOCKED');
});
