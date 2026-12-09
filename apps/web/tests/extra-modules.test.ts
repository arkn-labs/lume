import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test, { after } from 'node:test';
import { authStore, withPostgres } from '../src/lib/database';
import { agentTools, runCapability } from '../src/lib/agent-tools';
import { grantModule, lockedModules, moduleAccess, moduleHistory, revokeModuleGrant, setModulePrice, modulePrices } from '../src/lib/billing/modules';
import { loadOfficeLayoutBootstrap, loadWorkspaceGuard } from '../src/lib/workspace-guard';
import { LEGAL_VERSION } from '../src/lib/legal-version';
import { fixtureSession } from './session-fixture';
import { requestHeaders } from './support/request-headers';

process.env.BETTER_AUTH_SECRET = randomBytes(48).toString('base64url');
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
const hooks = registerHooks({ resolve(specifier, context, next) {
  return specifier === 'next/headers' ? { url: new URL('./support/request-headers.ts', import.meta.url).href, shortCircuit: true } : next(specifier, context);
} });
after(() => hooks.deregister());

const origin = 'http://localhost:3000';
const inAWeek = () => new Date(Date.now() + 7 * 86_400_000).toISOString();

async function office() {
  const officeId = randomUUID(), userId = randomUUID();
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@example.test`, 'Pessoa');
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId, sessionId: await fixtureSession(userId) };
}
async function platformActor() {
  const actor = await office();
  await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(actor.userId);
  return actor.userId;
}

test('an office without the module gets a locked route, a refused capability and no agent tools; a grant opens all three', async () => {
  const pool = await authStore();
  const backend = globalThis as typeof globalThis & { k5Postgres?: { database: typeof testDb; store: typeof pool } };
  backend.k5Postgres = { database: testDb, store: pool };
  const { auth } = await import('../src/lib/auth');
  const petitionModels = await import('../src/app/api/petition-models/route');
  const signUp = await withPostgres(pool, () => auth.handler(new Request(`${origin}/api/auth/sign-up/email`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Teste', officeName: 'Teste', email: `${randomUUID()}@test.local`, password: 'Module-Test-2026!', acceptedLegalVersion: LEGAL_VERSION }),
  })));
  assert.equal(signUp.status, 200, await signUp.clone().text());
  const { user } = await signUp.json() as { user: { id: string } };
  const cookie = signUp.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const member = await testDb.prepare('SELECT office_id AS "officeId" FROM office_member WHERE user_id=?').get<{ officeId: string }>(user.id);
  const session = await testDb.prepare('SELECT id FROM session WHERE "userId"=?').get<{ id: string }>(user.id);
  const context = { userId: user.id, officeId: member!.officeId, sessionId: session!.id };
  const list = () => withPostgres(pool, () => requestHeaders.run(new Headers({ cookie }), () => petitionModels.GET(new Request(`${origin}/api/petition-models`, { headers: { cookie } }))));

  // An office created after the change has no courtesy: every extra module starts closed.
  assert.deepEqual((await lockedModules(context.officeId)).sort(), ['ads', 'calc', 'dataset-review', 'petition-models', 'publications', 'research']);
  const locked = await list();
  assert.equal(locked.status, 403);
  assert.match((await locked.json() as { error: string }).error, /Modelos de petição é um módulo extra/);
  await assert.rejects(runCapability(context, 'k5_calc_list', {}), { code: 'FORBIDDEN', message: /Cálculos jurídicos é um módulo extra/ });
  const closedTools = Object.keys(agentTools(context, undefined, { lockedModules: await lockedModules(context.officeId) }));
  assert.ok(!closedTools.some(name => /^k5_(calc|judicial)_/.test(name)), 'no tool of a locked module reaches the agent');
  assert.ok(closedTools.includes('k5_vault_list_cases') && closedTools.includes('k5_honorarios_list') && closedTools.includes('k5_finance_overview'), 'base modules keep their tools');

  const actor = await platformActor();
  for (const slug of ['petition-models', 'calc']) await grantModule(actor, context.officeId, { module: slug, until: inAWeek(), reason: 'Teste', requestId: randomUUID() });
  assert.equal((await list()).status, 200);
  assert.ok(await runCapability(context, 'k5_calc_list', {}));
  const openTools = Object.keys(agentTools(context, undefined, { lockedModules: await lockedModules(context.officeId) }));
  assert.ok(openTools.includes('k5_calc_list') && !openTools.some(name => /^k5_judicial_/.test(name)));
});

test('grants are for platform administrators, applied once per request, audited, and end early on revocation without needing the plan', async () => {
  const actor = await platformActor(), client = await office(), stranger = await office();
  const input = { module: 'publications', until: inAWeek(), reason: 'Negociação', requestId: randomUUID() };
  await assert.rejects(grantModule(stranger.userId, client.officeId, input), /Acesso restrito/);
  await assert.rejects(grantModule(actor, client.officeId, { ...input, module: 'vault' }), /Módulo desconhecido/);
  await assert.rejects(grantModule(actor, client.officeId, { ...input, until: new Date(Date.now() - 1000).toISOString() }), /entre amanhã e um ano/);
  await assert.rejects(grantModule(actor, client.officeId, { ...input, reason: '  ' }), /Informe o motivo/);
  assert.deepEqual(await grantModule(actor, client.officeId, input), { applied: true });
  assert.deepEqual(await grantModule(actor, client.officeId, input), { applied: false }, 'a retried request grants once');

  const publications = async () => (await moduleAccess(client.officeId)).find(item => item.module === 'publications')!;
  const granted = await publications();
  assert.deepEqual([granted.open, granted.source], [true, 'grant'], 'a grant opens the module with no plan paid');
  const [row] = await moduleHistory(client.officeId);
  assert.deepEqual([row.module, row.source, row.reason, row.actorName], ['publications', 'grant', 'Negociação', 'Pessoa']);

  await assert.rejects(revokeModuleGrant(actor, stranger.officeId, row.id), /não encontrada/, 'a grant is ended only in its own office');
  assert.deepEqual(await revokeModuleGrant(actor, client.officeId, row.id), { revoked: true });
  await assert.rejects(revokeModuleGrant(actor, client.officeId, row.id), /já encerrada/);
  assert.equal((await publications()).open, false);

  const audit = await testDb.prepare('SELECT action FROM platform_audit_log WHERE office_id=? ORDER BY created_at').all<{ action: string }>(client.officeId);
  assert.deepEqual(audit.map(entry => entry.action), ['module.granted', 'module.revoked']);
});

test('module prices are set by platform administrators within bounds and audited', async () => {
  const actor = await platformActor(), stranger = await office();
  await assert.rejects(setModulePrice(stranger.userId, 'calc', 5000), /Acesso restrito/);
  await assert.rejects(setModulePrice(actor, 'calc', 99), /R\$ 1,00/);
  await assert.rejects(setModulePrice(actor, 'agents', 5000), /Módulo desconhecido/);
  await setModulePrice(actor, 'publications', 5900);
  assert.equal((await modulePrices()).find(item => item.module === 'publications')?.priceCents, 5900);
  const entry = await testDb.prepare("SELECT details_json AS details FROM platform_audit_log WHERE actor_user_id=? AND action='module.price_changed'").get<{ details: string }>(actor);
  assert.deepEqual({ ...JSON.parse(entry!.details), from: undefined }, { module: 'publications', from: undefined, to: 5900 });
});

test('platform administrators have automatic access to all extra modules without a grant or purchase', async () => {
  const admin = await office();
  await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(admin.userId);

  assert.deepEqual(await lockedModules(admin.officeId, testDb, admin.userId), []);
  assert.ok((await moduleAccess(admin.officeId, testDb, admin.userId)).every(item => item.open));

  const guard = await loadWorkspaceGuard(testDb, admin.userId, 'publications');
  assert.equal(guard?.isPlatformAdmin, true);
  assert.equal(guard?.moduleOpen, true);

  const bootstrap = await loadOfficeLayoutBootstrap(testDb, admin.userId);
  assert.equal(bootstrap?.isPlatformAdmin, true);
  assert.deepEqual(bootstrap?.lockedModules, []);

  assert.ok(await runCapability(admin, 'k5_calc_list', {}));
});
