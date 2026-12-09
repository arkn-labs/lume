import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { UIMessage } from 'ai';
import { authStore, database, withPostgres, withTransaction } from '../src/lib/database';
import { conversation, createConversation } from '../src/lib/ai-store';
import { admitTurn, holdsTurn, releaseTurn, renewTurn, startLeaseHeartbeat, turnDeadline, writeTurnHistory, TURN_ABORT_MARGIN_MS, TURN_LEASE_MS, TURN_MAX_MS } from '../src/lib/chat-lease';
import { cancelChatRun, ChatRun, executeChatRun, nextRun } from '../src/lib/chat-run';
import type { ChatTurn } from '../src/lib/chat-turn';
import { delegateTask } from '../src/lib/application/task-delegation';
import { createActivity, getActivity } from '../src/lib/application/agenda-service';
import type { WorkspaceContext } from '../src/lib/application/context';
import { agendaCapabilities } from '../src/lib/capabilities/agenda';
import { createAiConnection } from '../src/lib/ai-connections-core';
import { updateModelAssignment } from '../src/lib/ai-assignments-core';
import { createPrivateDocument } from '../src/lib/documents/service';
import { conversationSources } from '../src/lib/citations/sources';
import { storedCitationReview } from '../src/lib/citations/artifact-review';

async function fixture(count = 6) {
  const owner: WorkspaceContext = { officeId: randomUUID(), userId: randomUUID() };
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(owner.officeId, 'Teste');
  await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(owner.userId, `${owner.userId}@test.local`, 'Advogada');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), owner.officeId, owner.userId);
  const conversations = await Promise.all(Array.from({ length: count }, () => createConversation(testDb, owner)));
  const admit = (id: string) => withTransaction(tx => admitTurn(tx, owner, id));
  return { owner, conversations, admit };
}

const message = (id: string, text: string): UIMessage => ({ id, role: 'assistant', parts: [{ type: 'text', text }] });
const turnFor = (owner: WorkspaceContext, conversationId: string, lease: ChatTurn['lease']): ChatTurn => ({
  workspace: owner, conversationId, lease, request: { attachments: [], documentIds: [], researchReferenceIds: [], caseId: undefined },
});

test('simultaneous admissions allow exactly three turns and leave all histories available', async () => {
  const { owner, conversations, admit } = await fixture(10);
  const outcomes = await Promise.allSettled(conversations.map(c => admit(c.id)));
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 3);
  assert.equal(outcomes.filter(result => result.status === 'rejected').length, 7);
  for (const outcome of outcomes) if (outcome.status === 'rejected') assert.equal(outcome.reason.code, 'RATE_LIMITED');
  assert.deepEqual(await testDb.prepare('SELECT count(*) AS histories, count(*) FILTER (WHERE busy_until > 0) AS running FROM ai_conversation WHERE user_id=?').get(owner.userId), { histories: 10, running: 3 });
  const first = outcomes.findIndex(result => result.status === 'fulfilled');
  await assert.rejects(admit(conversations[first].id), { code: 'CONFLICT' });
});

test('admission scopes the conversation to both user and office and counts by user across offices', async () => {
  const a = await fixture(); const b = await fixture(1);
  await Promise.all(a.conversations.slice(0, 3).map(c => a.admit(c.id)));
  const otherLease = await b.admit(b.conversations[0].id);
  assert.equal(await holdsTurn(b.owner, b.conversations[0].id, otherLease), true);
  await assert.rejects(a.admit(b.conversations[0].id), { code: 'NOT_FOUND' });
  await assert.rejects(withTransaction(tx => admitTurn(tx, { ...a.owner, officeId: b.owner.officeId }, a.conversations[3].id)), { code: 'NOT_FOUND' });
  const transferred = await createConversation(testDb, { ...a.owner, officeId: b.owner.officeId });
  await assert.rejects(withTransaction(tx => admitTurn(tx, { ...a.owner, officeId: b.owner.officeId }, transferred.id)), { code: 'RATE_LIMITED' });
});

test('admission uses the database clock and a missing executor never clears a held lease', async t => {
  const { owner, conversations, admit } = await fixture(4);
  const leases = await Promise.all(conversations.slice(0, 3).map(c => admit(c.id)));
  t.mock.method(Date, 'now', () => leases[0].expiresAt + 86_400_000);
  await assert.rejects(admit(conversations[0].id), { code: 'CONFLICT' });
  await assert.rejects(admit(conversations[3].id), { code: 'RATE_LIMITED' });
  assert.equal(await cancelChatRun(conversations[0].id), false);
  assert.equal(await holdsTurn(owner, conversations[0].id, leases[0]), true);
  assert.equal(await releaseTurn(owner, conversations[0].id, leases[0]), true);
  const next = await admit(conversations[3].id);
  assert.equal(await holdsTurn(owner, conversations[3].id, next), true);
});

test('chat and task delegation share capacity; refusal rolls back task, history and notification changes', async () => {
  const { owner, conversations, admit } = await fixture();
  await Promise.all(conversations.slice(0, 2).map(c => admit(c.id)));
  const first = await createActivity(owner, agendaCapabilities.k5_agenda_create_activity.input.parse({ kind: 'task', title: 'Revisar contrato' }));
  let delegated: ChatTurn | undefined;
  await delegateTask(owner, { activityId: first.activity.id }, { ready: async () => true, start: async turn => { delegated = turn; } });
  assert.ok(delegated);
  assert.equal((await getActivity(owner, { activityId: first.activity.id })).activity.status, 'in_progress');
  await assert.rejects(admit(conversations[2].id), { code: 'RATE_LIMITED' });
  const second = await createActivity(owner, agendaCapabilities.k5_agenda_create_activity.input.parse({ kind: 'task', title: 'Quarta resposta' }));
  const before = await testDb.prepare('SELECT count(*) AS n FROM notification_event WHERE office_id=?').get(owner.officeId);
  await assert.rejects(delegateTask(owner, { activityId: second.activity.id }, { ready: async () => true }), { code: 'RATE_LIMITED' });
  const refused = (await getActivity(owner, { activityId: second.activity.id })).activity;
  assert.equal(refused.status, 'pending');
  assert.equal(refused.version, 1);
  assert.equal(refused.agentConversationId, undefined);
  assert.deepEqual(await testDb.prepare('SELECT count(*) AS n FROM ai_conversation WHERE user_id=?').get(owner.userId), { n: 7 });
  assert.deepEqual(await testDb.prepare('SELECT count(*) AS n FROM notification_event WHERE office_id=?').get(owner.officeId), before);
  assert.equal(await releaseTurn(owner, delegated.conversationId, delegated.lease), true);
  await assert.rejects(delegateTask(owner, { activityId: second.activity.id }, { ready: async () => true, start: async () => { throw new Error('Executor unavailable'); } }), /Executor unavailable/);
  const available = await admit(conversations[2].id);
  assert.equal(await holdsTurn(owner, conversations[2].id, available), true);
});

for (const operation of ['history', 'release'] as const) {
  test(`a paused production ${operation} write cannot overwrite or release the replacement turn`, async t => {
    const { owner, conversations, admit } = await fixture(1);
    const id = conversations[0].id, lease = await admit(id);
    const paused = Promise.withResolvers<void>(), resume = Promise.withResolvers<void>();
    const prepare = database.prepare.bind(database);
    let intercept = true;
    t.mock.method(database, 'prepare', (sql: string) => {
      const statement = prepare(sql);
      if (!intercept || !sql.startsWith('UPDATE ai_conversation')) return statement;
      intercept = false;
      return { ...statement, async run(...params: unknown[]) { paused.resolve(); await resume.promise; return statement.run(...params); } };
    });
    const writing = operation === 'history'
      ? writeTurnHistory(owner, id, lease, [message('stale', 'Resposta antiga')])
      : releaseTurn(owner, id, lease, [message('stale', 'Resposta antiga')]);
    await paused.promise;
    await testDb.prepare('UPDATE ai_conversation SET busy_until=0 WHERE id=?').run(id);
    const replacement = await admit(id);
    assert.equal(await writeTurnHistory(owner, id, replacement, [message('new', 'Resposta atual')]), true);
    resume.resolve();
    assert.equal(await writing, false);
    assert.equal(await holdsTurn(owner, id, replacement), true);
    assert.deepEqual((await conversation(testDb, owner, id))?.messages, [message('new', 'Resposta atual')]);
    assert.equal(await releaseTurn(owner, id, replacement, [message('final', 'Concluída')]), true);
    assert.deepEqual((await conversation(testDb, owner, id))?.messages, [message('final', 'Concluída')]);
  });
}

test('concurrent starts install and execute one run, including a replay after completion', async t => {
  const { owner, conversations, admit } = await fixture(1);
  const id = conversations[0].id, lease = await admit(id), turn = turnFor(owner, id, lease);
  const paused = Promise.withResolvers<void>(), resume = Promise.withResolvers<void>();
  const prepare = database.prepare.bind(database);
  let reads = 0;
  t.mock.method(database, 'prepare', (sql: string) => {
    const statement = prepare(sql);
    if (!sql.includes('SELECT 1 AS held')) return statement;
    return { ...statement, async get<T>(...params: unknown[]) {
      const result = await statement.get<T>(...params);
      if (++reads === 2) paused.resolve();
      await resume.promise;
      return result;
    } };
  });
  let active: ChatRun | undefined;
  const start = () => nextRun(() => active, run => { active = run; }, turn);
  const starts = [start(), start()];
  await paused.promise; resume.resolve();
  const results = await Promise.all(starts);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(active?.token, lease.token);
  assert.equal(active?.controller.signal.aborted, false);
  active!.finish();
  assert.equal(await start(), null);
});

test('a delayed positive lease read cannot abort the replacement installed meanwhile', async t => {
  const { owner, conversations, admit } = await fixture(1);
  const id = conversations[0].id, oldLease = await admit(id);
  const paused = Promise.withResolvers<void>(), resume = Promise.withResolvers<void>();
  const prepare = database.prepare.bind(database);
  let intercepted = false;
  t.mock.method(database, 'prepare', (sql: string) => {
    const statement = prepare(sql);
    if (!sql.includes('SELECT 1 AS held')) return statement;
    return { ...statement, async get<T>(...params: unknown[]) {
      const result = await statement.get<T>(...params);
      if (!intercepted) { intercepted = true; paused.resolve(); await resume.promise; }
      return result;
    } };
  });
  let active: ChatRun | undefined;
  const install = (run: ChatRun) => { active = run; };
  const stale = nextRun(() => active, install, turnFor(owner, id, oldLease));
  const refused = assert.rejects(stale, { code: 'CONFLICT' });
  await paused.promise;
  await testDb.prepare('UPDATE ai_conversation SET busy_until=0 WHERE id=?').run(id);
  const currentLease = await admit(id);
  const replacement = await nextRun(() => active, install, turnFor(owner, id, currentLease));
  resume.resolve(); await refused;
  assert.equal(active?.token, currentLease.token);
  assert.equal(replacement?.controller.signal.aborted, false);
});

test('an executor failure before model setup releases its own capacity', async () => {
  const { owner, conversations, admit } = await fixture(4);
  const leases = await Promise.all(conversations.slice(0, 3).map(c => admit(c.id)));
  const run = new ChatRun(leases[0].token);
  await executeChatRun(run, turnFor(owner, conversations[0].id, leases[0]));
  assert.equal(run.done, true);
  assert.match(await new Response(run.follow()).text(), /Não foi possível concluir a resposta/);
  const fourth = await admit(conversations[3].id);
  assert.equal(await holdsTurn(owner, conversations[3].id, fourth), true);
  assert.equal(await holdsTurn(owner, conversations[1].id, leases[1]), true);
});

test('stopping a running Node turn interrupts the provider, saves the interruption and frees capacity', { timeout: 30_000 }, async t => {
  const { owner, conversations, admit } = await fixture(4);
  const connection = await createAiConnection(testDb, Buffer.from(process.env.K5_CREDENTIALS_KEY!, 'base64'), owner.userId,
    { name: 'Provider para cancelamento', provider: 'openai', apiKey: 'synthetic-stop-key' });
  await updateModelAssignment(testDb, owner.userId, { scope: 'group', target: 'agent',
    model: { mode: 'explicit', connectionId: connection.id, modelId: 'gpt-6-luna' }, effort: { mode: 'provider_default' } });
  const leases = await Promise.all(conversations.slice(0, 3).map(c => admit(c.id)));
  const id = conversations[0].id;
  await writeTurnHistory(owner, id, leases[0], [{ id: 'question', role: 'user', parts: [{ type: 'text', text: 'Escreva uma resposta longa.' }] }]);
  const entered = Promise.withResolvers<AbortSignal>();
  t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
    const signal = init?.signal;
    assert.ok(signal);
    entered.resolve(signal);
    return new Promise<Response>((_resolve, reject) => {
      const abort = () => reject(signal.reason);
      if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
    });
  });
  const run = new ChatRun(leases[0].token);
  const execution = executeChatRun(run, turnFor(owner, id, leases[0]));
  const providerSignal = await entered.promise;
  run.controller.abort();
  await execution;
  assert.equal(providerSignal.aborted, true);
  assert.equal(run.done, true);
  const stored = await conversation(testDb, owner, id);
  assert.equal(stored?.messages.at(-1)?.role, 'assistant');
  assert.match(JSON.stringify(stored?.messages.at(-1)), /Resposta interrompida/);
  const fourth = await admit(conversations[3].id);
  assert.equal(await holdsTurn(owner, conversations[3].id, fourth), true);
  assert.equal(await holdsTurn(owner, conversations[1].id, leases[1]), true);
});

test('a 15-minute turn budget timeout saves a timeout trace and message, with an IDs-only error log', { timeout: 30_000 }, async t => {
  const { owner, conversations, admit } = await fixture(1);
  const connection = await createAiConnection(testDb, Buffer.from(process.env.K5_CREDENTIALS_KEY!, 'base64'), owner.userId,
    { name: 'Provider para timeout', provider: 'openai', apiKey: 'synthetic-timeout-key' });
  await updateModelAssignment(testDb, owner.userId, { scope: 'group', target: 'agent',
    model: { mode: 'explicit', connectionId: connection.id, modelId: 'gpt-6-luna' }, effort: { mode: 'provider_default' } });
  const id = conversations[0].id, lease = await admit(id);
  assert.ok(lease.admittedAt);
  assert.equal(TURN_MAX_MS, 900_000);
  assert.equal(turnDeadline(lease), lease.admittedAt + TURN_MAX_MS);
  assert.equal(turnDeadline(lease, { delegated: true }), lease.expiresAt - TURN_ABORT_MARGIN_MS);
  await writeTurnHistory(owner, id, lease, [{ id: 'timeout-question', role: 'user', parts: [{ type: 'text', text: 'Escreva uma resposta longa.' }] }]);
  const entered = Promise.withResolvers<void>();
  t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
    const signal = init?.signal;
    assert.ok(signal);
    entered.resolve();
    return new Promise<Response>((_resolve, reject) => {
      const abort = () => reject(signal.reason);
      if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
    });
  });
  const errors: unknown[][] = [];
  t.mock.method(console, 'error', (...args: unknown[]) => { errors.push(args); });
  const run = new ChatRun(lease.token);
  // Trigger the 15-minute deadline after the real provider call enters; time spent
  // initializing the agent must not determine which path this test exercises.
  const seenTimeouts: number[] = [];
  const timeout = new AbortController();
  const nativeTimeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, 'timeout', (ms: number) => {
    seenTimeouts.push(ms);
    return ms === TURN_MAX_MS ? timeout.signal : nativeTimeout(ms);
  });
  const execution = executeChatRun(run, turnFor(owner, id, lease), { now: () => lease.admittedAt! });
  await Promise.race([entered.promise, execution.then(() => assert.fail('O provedor não iniciou'))]);
  assert.ok(seenTimeouts.includes(TURN_MAX_MS));
  timeout.abort(new DOMException('Deadline', 'TimeoutError'));
  await execution;
  const stored = await conversation(testDb, owner, id);
  assert.match(JSON.stringify(stored?.messages.at(-1)), /A resposta demorou demais e foi interrompida\. Tente de novo ou divida o pedido\./);
  const trace = await testDb.prepare('SELECT id,status FROM agent_trace WHERE conversation_id=?').get<{ id: string; status: string }>(id);
  assert.equal(trace?.status, 'timeout');
  const logged = errors.flat().find((value): value is string => typeof value === 'string' && value.includes('chat_turn_timeout'));
  assert.ok(logged);
  const event = JSON.parse(logged) as Record<string, unknown>;
  assert.deepEqual(event, { event: 'chat_turn_timeout', conversationId: id, traceId: trace?.id });
});

test('lease heartbeat renews busy_until inside withPostgres while the turn runs', { timeout: 30_000 }, async t => {
  const { owner, conversations, admit } = await fixture(1);
  const connection = await createAiConnection(testDb, Buffer.from(process.env.K5_CREDENTIALS_KEY!, 'base64'), owner.userId,
    { name: 'Provider para renovação', provider: 'deepseek', apiKey: 'synthetic-renew-key' });
  await updateModelAssignment(testDb, owner.userId, { scope: 'group', target: 'agent',
    model: { mode: 'explicit', connectionId: connection.id, modelId: 'deepseek-chat' }, effort: { mode: 'provider_default' } });
  const id = conversations[0].id, lease = await admit(id);
  await writeTurnHistory(owner, id, lease, [{ id: 'renew-question', role: 'user', parts: [{ type: 'text', text: 'Prepare a peça.' }] }]);
  // Pull busy_until back by 60s (still live) so the first heartbeat visibly extends it.
  const before = lease.expiresAt - 60_000;
  await testDb.prepare('UPDATE ai_conversation SET busy_until=? WHERE id=?').run(before, id);

  const entered = Promise.withResolvers<void>();
  const releaseProvider = Promise.withResolvers<void>();
  const renewed = Promise.withResolvers<number>();
  const prepare = database.prepare.bind(database);
  t.mock.method(database, 'prepare', (sql: string) => {
    const statement = prepare(sql);
    if (!sql.includes('RETURNING busy_until')) return statement;
    return { ...statement, async get<T>(...params: unknown[]) {
      const row = await statement.get<T>(...params);
      if (row && typeof row === 'object' && 'busy_until' in row) renewed.resolve(Number((row as { busy_until: number }).busy_until));
      return row;
    } };
  });
  t.mock.method(globalThis, 'fetch', async () => {
    entered.resolve();
    await releaseProvider.promise;
    const chunk = (delta: object, reason: string | null) => ({ id: 'renew-reply', object: 'chat.completion.chunk', created: 1, model: 'deepseek-chat', choices: [{ index: 0, delta, finish_reason: reason }] });
    return new Response([chunk({ role: 'assistant', content: 'Concluído.' }, null), chunk({}, 'stop')].map(value => `data: ${JSON.stringify(value)}\n\n`).join('') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
  });

  const pool = await authStore();
  const run = new ChatRun(lease.token);
  const execution = withPostgres(pool, () => executeChatRun(run, turnFor(owner, id, lease), { renewIntervalMs: 15 }));
  await entered.promise;
  const extended = await renewed.promise;
  assert.ok(extended > before, 'heartbeat must extend busy_until');
  const row = await testDb.prepare('SELECT busy_until, run_token FROM ai_conversation WHERE id=?').get<{ busy_until: number; run_token: string | null }>(id);
  // A later beat may already have renewed it again.
  assert.ok(row && row.busy_until >= extended);
  assert.equal(row.run_token, lease.token);
  releaseProvider.resolve();
  await execution;

  const after = await testDb.prepare('SELECT busy_until, run_token FROM ai_conversation WHERE id=?').get<{ busy_until: number; run_token: string | null }>(id);
  assert.deepEqual(after, { busy_until: 0, run_token: null });
  assert.equal(await renewTurn(owner, id, lease), null);
});

test('a failed beat is retried, a lease that cannot be renewed in time expires the turn, and only an unrenewed row loses it', { timeout: 30_000 }, async t => {
  const { owner, conversations, admit } = await fixture(1);
  const id = conversations[0].id, lease = await admit(id);
  let failures = 1;
  const renewed = Promise.withResolvers<number>();
  const prepare = database.prepare.bind(database);
  t.mock.method(database, 'prepare', (sql: string) => {
    const statement = prepare(sql);
    if (!sql.includes('RETURNING busy_until')) return statement;
    return { ...statement, async get<T>(...params: unknown[]) {
      if (failures-- > 0) throw new Error('synthetic connection reset');
      const row = await statement.get<T>(...params);
      if (row && typeof row === 'object' && 'busy_until' in row) renewed.resolve(Number(row.busy_until));
      return row;
    } };
  });
  const events: string[] = [];
  const beats = (expiresAt: number, done: { on: 'lost' | 'expiring'; resolve: () => void } | null) => startLeaseHeartbeat(owner, id, { ...lease, expiresAt }, {
    intervalMs: 10,
    onLost: () => { events.push('lost'); if (done?.on === 'lost') done.resolve(); },
    onExpiring: () => { events.push('expiring'); if (done?.on === 'expiring') done.resolve(); },
    onError: () => events.push('error'),
  });

  // One beat fails: reported, and the next one renews the lease. The turn is not stopped.
  const healthy = beats(lease.expiresAt, null);
  const extended = await renewed.promise;
  await healthy.stop();
  assert.deepEqual(events, ['error']);
  assert.ok(extended > lease.expiresAt);
  assert.equal((await testDb.prepare('SELECT busy_until FROM ai_conversation WHERE id=?').get<{ busy_until: number }>(id))?.busy_until, extended);

  // Every beat fails: the turn stops one margin before the last expiry it knows, never as lost.
  failures = Number.POSITIVE_INFINITY;
  const expiring = Promise.withResolvers<void>();
  const unrenewable = beats(Date.now() + TURN_ABORT_MARGIN_MS + 60, { on: 'expiring', resolve: expiring.resolve });
  await expiring.promise;
  await unrenewable.stop();
  assert.equal(events.at(-1), 'expiring');
  assert.equal(events.includes('lost'), false);
  assert.equal(await holdsTurn(owner, id, lease), true);

  // The row is no longer this turn's: a definite loss.
  failures = 0;
  assert.equal(await releaseTurn(owner, id, lease), true);
  const lost = Promise.withResolvers<void>();
  const fenced = beats(lease.expiresAt, { on: 'lost', resolve: lost.resolve });
  await lost.promise;
  await fenced.stop();
  assert.equal(events.at(-1), 'lost');
  assert.deepEqual(await testDb.prepare('SELECT busy_until, run_token FROM ai_conversation WHERE id=?').get(id), { busy_until: 0, run_token: null });
});

test('a turn whose lease was taken by another token aborts on renewal and writes nothing', { timeout: 30_000 }, async t => {
  const { owner, conversations, admit } = await fixture(1);
  const connection = await createAiConnection(testDb, Buffer.from(process.env.K5_CREDENTIALS_KEY!, 'base64'), owner.userId,
    { name: 'Provider para fencing', provider: 'openai', apiKey: 'synthetic-fence-key' });
  await updateModelAssignment(testDb, owner.userId, { scope: 'group', target: 'agent',
    model: { mode: 'explicit', connectionId: connection.id, modelId: 'gpt-6-luna' }, effort: { mode: 'provider_default' } });
  const id = conversations[0].id, staleLease = await admit(id);
  await writeTurnHistory(owner, id, staleLease, [{ id: 'stale-q', role: 'user', parts: [{ type: 'text', text: 'Primeira pergunta.' }] }]);

  const entered = Promise.withResolvers<AbortSignal>();
  t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
    const signal = init?.signal;
    assert.ok(signal);
    entered.resolve(signal);
    return new Promise<Response>((_resolve, reject) => {
      const abort = () => reject(signal.reason);
      if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
    });
  });

  const run = new ChatRun(staleLease.token);
  const execution = executeChatRun(run, turnFor(owner, id, staleLease), { renewIntervalMs: 20 });
  const providerSignal = await entered.promise;

  // Another turn claims the conversation and writes its own history.
  await testDb.prepare('UPDATE ai_conversation SET busy_until=0 WHERE id=?').run(id);
  const replacement = await admit(id);
  assert.equal(await writeTurnHistory(owner, id, replacement, [message('new', 'Resposta da nova execução')]), true);

  await execution;
  assert.equal(providerSignal.aborted, true);
  assert.equal(await holdsTurn(owner, id, replacement), true);
  assert.deepEqual((await conversation(testDb, owner, id))?.messages, [message('new', 'Resposta da nova execução')]);
  const trace = await testDb.prepare('SELECT id,status FROM agent_trace WHERE conversation_id=?').get<{ id: string; status: string }>(id);
  assert.equal(trace?.status, 'cancelled');
  const fenced = await testDb.prepare("SELECT 1 AS ok FROM agent_trace_event WHERE trace_id=? AND kind='fenced'").get<{ ok: number }>(trace!.id);
  assert.equal(fenced?.ok, 1);
  assert.equal(await releaseTurn(owner, id, replacement), true);
});

test('a statute read followed by an artifact write in the same turn finds the statute source during citation review', { timeout: 30_000 }, async t => {
  const { owner, conversations, admit } = await fixture(1);
  const connection = await createAiConnection(testDb, Buffer.from(process.env.K5_CREDENTIALS_KEY!, 'base64'), owner.userId,
    { name: 'Provedor legislação', provider: 'deepseek', apiKey: 'synthetic-legislation-key' });
  await updateModelAssignment(testDb, owner.userId, { scope: 'group', target: 'agent',
    model: { mode: 'explicit', connectionId: connection.id, modelId: 'deepseek-chat' }, effort: { mode: 'provider_default' } });
  const id = conversations[0].id, lease = await admit(id);
  const artifact = await createPrivateDocument({ ...owner, conversationId: id, invocation: 'agent' }, { title: 'Minuta', content: 'Rascunho inicial.' });
  await writeTurnHistory(owner, id, lease, [{ id: 'legis-q', role: 'user', parts: [{ type: 'text', text: 'Leia o art. 1.057 do Código Civil e atualize a minuta.' }] }]);

  const civilJson = readFileSync(new URL('./fixtures/normas/codigo-civil.json', import.meta.url), 'utf8');
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith('https://normas.leg.br/api/public/normas')) {
      return new Response(civilJson, { headers: { 'content-type': 'application/ld+json' } });
    }
    assert.match(url, /^https:\/\/api\.deepseek\.com\/.*chat\/completions$/);
    calls += 1;
    const chunk = (delta: object, reason: string | null) => ({ id: `legis-${calls}`, object: 'chat.completion.chunk', created: 1, model: 'deepseek-chat', choices: [{ index: 0, delta, finish_reason: reason }] });
    const stream = (delta: object, reason: string) => new Response([chunk({ role: 'assistant', ...delta }, null), chunk({}, reason)].map(value => `data: ${JSON.stringify(value)}\n\n`).join('') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
    if (calls === 1) {
      return stream({ tool_calls: [{ index: 0, id: 'call-read', type: 'function', function: { name: 'k5_legislation_read', arguments: JSON.stringify({ kind: 'lei', number: 10406, year: 2002, articles: ['1057'] }) } }] }, 'tool_calls');
    }
    if (calls === 2) {
      return stream({ tool_calls: [{ index: 0, id: 'call-mods', type: 'function', function: { name: 'k5_tools_select_modules', arguments: JSON.stringify({ modules: ['artifacts'] }) } }] }, 'tool_calls');
    }
    if (calls === 3) {
      return stream({ tool_calls: [{ index: 0, id: 'call-edit', type: 'function', function: { name: 'k5_artifacts_edit', arguments: JSON.stringify({
        artifactId: artifact.id, version: artifact.version,
        edits: [{ find: 'Rascunho inicial.', replace: 'Na omissão do contrato, aplica-se o art. 1.057 do Código Civil.' }],
      }) } }] }, 'tool_calls');
    }
    return stream({ content: 'Minuta atualizada.' }, 'stop');
  });

  const run = new ChatRun(lease.token);
  await executeChatRun(run, turnFor(owner, id, lease));
  assert.equal(calls, 4);
  const review = await storedCitationReview(owner, artifact.id);
  assert.ok(review);
  const article = review.items.find(item => /1\.057/.test(item.text));
  assert.ok(article);
  assert.notEqual(article.status, 'no_source');
  assert.match(article.source?.title ?? '', /Art\. 1\.057/);
  assert.match(article.source?.url ?? '', /normas\.leg\.br/);
});

test('a timed-out turn keeps statute sources consulted before the timeout', { timeout: 30_000 }, async t => {
  const { owner, conversations, admit } = await fixture(1);
  const connection = await createAiConnection(testDb, Buffer.from(process.env.K5_CREDENTIALS_KEY!, 'base64'), owner.userId,
    { name: 'Provedor legislação timeout', provider: 'deepseek', apiKey: 'synthetic-legislation-timeout-key' });
  await updateModelAssignment(testDb, owner.userId, { scope: 'group', target: 'agent',
    model: { mode: 'explicit', connectionId: connection.id, modelId: 'deepseek-chat' }, effort: { mode: 'provider_default' } });
  const id = conversations[0].id, lease = await admit(id);
  await writeTurnHistory(owner, id, lease, [{ id: 'legis-timeout-q', role: 'user', parts: [{ type: 'text', text: 'Leia o art. 1.052 do Código Civil e redija uma petição.' }] }]);

  const civilJson = readFileSync(new URL('./fixtures/normas/codigo-civil.json', import.meta.url), 'utf8');
  const enteredSecondStep = Promise.withResolvers<void>();
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith('https://normas.leg.br/api/public/normas')) {
      return new Response(civilJson, { headers: { 'content-type': 'application/ld+json' } });
    }
    assert.match(url, /^https:\/\/api\.deepseek\.com\/.*chat\/completions$/);
    calls += 1;
    if (calls === 1) {
      const chunk = (delta: object, reason: string | null) => ({ id: 'legis-to-1', object: 'chat.completion.chunk', created: 1, model: 'deepseek-chat', choices: [{ index: 0, delta, finish_reason: reason }] });
      return new Response([
        chunk({ role: 'assistant', tool_calls: [{ index: 0, id: 'call-read-1052', type: 'function', function: { name: 'k5_legislation_read', arguments: JSON.stringify({ kind: 'lei', number: 10406, year: 2002, articles: ['1052'] }) } }] }, null),
        chunk({}, 'tool_calls'),
      ].map(value => `data: ${JSON.stringify(value)}\n\n`).join('') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
    }
    const signal = init?.signal;
    assert.ok(signal);
    enteredSecondStep.resolve();
    return new Promise<Response>((_resolve, reject) => {
      const abort = () => reject(signal.reason);
      if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
    });
  });

  const timeout = new AbortController();
  const nativeTimeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, 'timeout', (ms: number) => ms === TURN_MAX_MS ? timeout.signal : nativeTimeout(ms));
  t.mock.method(console, 'error', () => undefined);

  const run = new ChatRun(lease.token);
  const execution = executeChatRun(run, turnFor(owner, id, lease), { now: () => lease.admittedAt! });
  await Promise.race([enteredSecondStep.promise, execution.then(() => assert.fail('A segunda etapa não iniciou'))]);
  timeout.abort(new DOMException('Deadline', 'TimeoutError'));
  await execution;

  const trace = await testDb.prepare('SELECT status FROM agent_trace WHERE conversation_id=?').get<{ status: string }>(id);
  assert.equal(trace?.status, 'timeout');
  const sources = await conversationSources(owner, id);
  assert.ok(sources.some(source => /Art\. 1\.052/.test(source.title) && source.url?.includes('normas.leg.br')));
});

test('turnDeadline keeps delegated turns on the initial lease budget and ignores TURN_MAX_MS', () => {
  const admittedAt = 1_700_000_000_000;
  const lease = { token: 'tok', admittedAt, expiresAt: admittedAt + TURN_LEASE_MS };
  assert.equal(turnDeadline(lease), admittedAt + TURN_MAX_MS);
  assert.equal(turnDeadline(lease, { delegated: true }), admittedAt + TURN_LEASE_MS - TURN_ABORT_MARGIN_MS);
  assert.equal(turnDeadline({ token: 'tok', expiresAt: admittedAt + TURN_LEASE_MS }), admittedAt + TURN_MAX_MS);
});

test('observed tool calls stream and persist one stable running/completed identity', { timeout: 30_000 }, async t => {
  const { owner, conversations, admit } = await fixture(1);
  const connection = await createAiConnection(testDb, Buffer.from(process.env.K5_CREDENTIALS_KEY!, 'base64'), owner.userId,
    { name: 'Provedor de gravação local', provider: 'deepseek', apiKey: 'synthetic-recording-key' });
  await updateModelAssignment(testDb, owner.userId, { scope: 'group', target: 'agent',
    model: { mode: 'explicit', connectionId: connection.id, modelId: 'deepseek-chat' }, effort: { mode: 'provider_default' } });
  const id = conversations[0].id, lease = await admit(id);
  await writeTurnHistory(owner, id, lease, [{ id: 'recorded-question', role: 'user', parts: [{ type: 'text', text: 'Consulte meus casos.' }] }]);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    assert.match(url, /^https:\/\/api\.deepseek\.com\/.*chat\/completions$/);
    calls += 1;
    const delta = calls === 1 ? { role: 'assistant', tool_calls: [{ index: 0, id: 'observed-read', type: 'function', function: { name: 'k5_vault_list_cases', arguments: '{}' } }] } : { role: 'assistant', content: 'Consulta concluída.' };
    const chunk = (value: unknown, reason: string | null) => ({ id: 'local-recording', object: 'chat.completion.chunk', created: 1, model: 'deepseek-chat', choices: [{ index: 0, delta: value, finish_reason: reason }] });
    return new Response([chunk(delta, null), chunk({}, calls === 1 ? 'tool_calls' : 'stop')].map(value => `data: ${JSON.stringify(value)}\n\n`).join('') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
  });
  const run = new ChatRun(lease.token);
  await executeChatRun(run, turnFor(owner, id, lease));
  const stream = await new Response(run.follow()).text();
  assert.match(stream, /"callId":"observed-read".*"state":"running"/);
  assert.match(stream, /"callId":"observed-read".*"state":"completed"/);
  assert.equal(calls, 2);
  const stored = await conversation(testDb, owner, id);
  const parts = stored!.messages.at(-1)!.parts.filter(part => part.type === 'data-tool');
  assert.equal(parts.length, 1);
  assert.ok('id' in parts[0] && 'data' in parts[0]);
  assert.equal(parts[0].id, 'observed-read');
  assert.deepEqual(parts[0].data, { callId: 'observed-read', name: 'k5_vault_list_cases', summary: 'Consultou os casos do Cofre: 0 caso(s)', state: 'completed' });
});
