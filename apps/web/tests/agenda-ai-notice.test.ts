import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test, { after } from 'node:test';
import { authStore, withPostgres } from '../src/lib/database';
import { runCapability } from '../src/lib/agent-tools';
import { agendaCapabilities } from '../src/lib/capabilities/agenda';
import { releaseTurn } from '../src/lib/chat-lease';
import { LEGAL_VERSION } from '../src/lib/legal-version';
import { recordAcceptance } from '../src/lib/legal-acceptance';
import { requestHeaders } from './support/request-headers';
import { executor } from './support/chat-route-executor';

process.env.BETTER_AUTH_SECRET = randomBytes(48).toString('base64url');
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
// A delegation that gets through must not reach a provider: its run goes to the chat route test's executor.
const hooks = registerHooks({ resolve(specifier, context, next) {
  const substitute = specifier === 'next/headers' ? './support/request-headers.ts'
    : specifier === '@/lib/chat-run' && context.parentURL?.includes('/application/task-delegation.ts') ? './support/chat-route-executor.ts' : null;
  return substitute ? { url: new URL(substitute, import.meta.url).href, shortCircuit: true } : next(specifier, context);
} });
after(() => hooks.deregister());

const origin = 'http://localhost:3000';
const NOTICE = /aviso sobre o uso de inteligência artificial/;

/** An office whose owner accepted the terms at sign-up and has not read the AI notice. */
async function fixture() {
  const pool = await authStore();
  const backend = globalThis as typeof globalThis & { k5Postgres?: { database: typeof testDb; store: typeof pool } };
  backend.k5Postgres = { database: testDb, store: pool };
  const { auth } = await import('../src/lib/auth');
  const delegate = await import('../src/app/api/agenda/delegate/route');
  const agenda = await import('../src/app/api/agenda/[resource]/[operation]/route');
  const published = await import('../src/app/api/capabilities/[name]/route');
  const signup = await withPostgres(pool, () => auth.handler(new Request(`${origin}/api/auth/sign-up/email`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Teste', officeName: 'Teste', email: `${randomUUID()}@test.local`, password: 'Route-Test-2026!', acceptedLegalVersion: LEGAL_VERSION }),
  })));
  assert.equal(signup.status, 200, await signup.clone().text());
  const cookie = signup.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const { user } = await signup.json() as { user: { id: string } };
  const member = await testDb.prepare('SELECT office_id FROM office_member WHERE user_id=?').get<{ office_id: string }>(user.id);
  const session = await testDb.prepare('SELECT id FROM session WHERE "userId"=?').get<{ id: string }>(user.id);
  assert.ok(member && session);
  const context = { userId: user.id, officeId: member.office_id, sessionId: session.id };
  const post = (path: string, body: unknown, handler: (request: Request) => Promise<Response>) => {
    const headers = new Headers({ origin, cookie, 'content-type': 'application/json' });
    return withPostgres(pool, () => requestHeaders.run(headers, () => handler(new Request(`${origin}${path}`, { method: 'POST', headers, body: JSON.stringify(body) }))));
  };
  return {
    context,
    delegate: (activityId: string) => post('/api/agenda/delegate', { activityId }, delegate.POST),
    interpret: (message: string) => post('/api/agenda/proposals/interpret', { message, timeZone: 'America/Sao_Paulo' },
      request => agenda.POST(request, { params: Promise.resolve({ resource: 'proposals', operation: 'interpret' }) })),
    delegatePublished: (activity: { id: string; version: number }) => post('/api/capabilities/k5_agenda_delegate_task',
      { activityId: activity.id, version: activity.version, idempotencyKey: randomUUID() },
      request => published.POST(request, { params: Promise.resolve({ name: 'k5_agenda_delegate_task' }) })),
    list: () => post('/api/agenda/activities/list', { limit: 10, offset: 0 },
      request => agenda.POST(request, { params: Promise.resolve({ resource: 'activities', operation: 'list' }) })),
    interpretPublished: (message: string) => post('/api/capabilities/k5_agenda_interpret', { message, timeZone: 'America/Sao_Paulo' },
      request => published.POST(request, { params: Promise.resolve({ name: 'k5_agenda_interpret' }) })),
  };
}

const count = async (sql: string, ...params: unknown[]) => Number((await testDb.prepare(sql).get<{ n: number }>(...params))?.n);

test('"Delegar ao Lume" is refused until the person accepts the current AI notice, and starts nothing', async () => {
  const { context, delegate, delegatePublished } = await fixture();
  const { activity } = agendaCapabilities.k5_agenda_create_activity.output.parse(
    await runCapability(context, 'k5_agenda_create_activity', { kind: 'task', title: 'Tarefa que não pode sair' }));
  const turns = executor.turns.length;
  for (const refused of [await delegate(activity.id), await delegatePublished(activity)]) {
    assert.equal(refused.status, 403);
    assert.match((await refused.json()).error, NOTICE);
  }
  assert.equal(executor.turns.length, turns);
  assert.equal(await count('SELECT count(*) AS n FROM capability_approval WHERE user_id=?', context.userId), 0);
  assert.equal(await count('SELECT count(*) AS n FROM agenda_delegation WHERE activity_id=?', activity.id), 0);
  assert.equal(await count('SELECT count(*) AS n FROM ai_conversation WHERE user_id=?', context.userId), 0);

  await recordAcceptance(testDb, context.userId, 'ai_notice');
  const accepted = await delegate(activity.id);
  // Past the notice the answer is the delegation's own: the conversation, or the AI configuration it lacks.
  assert.notEqual(accepted.status, 403, await accepted.clone().text());
  const started = executor.turns.at(-1);
  if (executor.turns.length > turns && started) await releaseTurn(context, started.conversationId, started.lease);
});

test('"Descrever ao Lume" is refused until the person accepts the current AI notice, on both of its routes, and prepares nothing', async () => {
  const { context, interpret, interpretPublished } = await fixture();
  for (const send of [interpret, interpretPublished]) {
    const refused = await send('Reunião que não pode sair, amanhã às 9h');
    assert.equal(refused.status, 403);
    assert.match((await refused.json()).error, NOTICE);
  }
  assert.equal(await count('SELECT count(*) AS n FROM agenda_proposal WHERE user_id=?', context.userId), 0);

  await recordAcceptance(testDb, context.userId, 'ai_notice');
  // One character is not a description: the answer is the capability's own, so the notice let the request through
  // and nothing is sent to a provider.
  for (const send of [interpret, interpretPublished]) {
    const accepted = await send('x');
    assert.notEqual(accepted.status, 403, await accepted.clone().text());
  }
});

test('the Agenda operations that send nothing to the AI answer without the AI notice', async () => {
  const { list } = await fixture();
  const listed = await list();
  assert.equal(listed.status, 200, await listed.clone().text());
});
