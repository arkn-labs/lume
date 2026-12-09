import { FakeWhatsApp, testDb, whatsappFixture, whatsappIdentity, type WhatsAppFixture } from './whatsapp-send-fixture';
import { googleFixture, installFakeGoogle, respond, setRule } from './google-fixture';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { type TestContext } from 'node:test';
import { runCapability } from '../src/lib/agent-tools';
import { approvalIdFromMessage } from '../src/lib/application/approvals-service';
import { decideAgentApproval } from '../src/lib/application/agent-approvals';
import { delegateTask } from '../src/lib/application/task-delegation';
import { createActivity, getActivity } from '../src/lib/application/agenda-service';
import { createAiConnection } from '../src/lib/ai-connections-core';
import { updateModelAssignment } from '../src/lib/ai-assignments-core';
import { cancelChatRun, ChatRun, executeChatRun, followChatRun } from '../src/lib/chat-run';
import { TURN_ABORT_MARGIN_MS, TURN_LEASE_MS, TURN_MAX_MS } from '../src/lib/chat-lease';
import { conversation } from '../src/lib/ai-store';
import { agendaCapabilities } from '../src/lib/capabilities/agenda';
import { setGoogleTransport } from '../src/lib/google/transport';
import type { ChatTurn } from '../src/lib/chat-turn';
import type { WorkspaceContext } from '../src/lib/application/context';

async function taskWithModel(context: WorkspaceContext) {
  const connection = await createAiConnection(testDb, Buffer.from(process.env.K5_CREDENTIALS_KEY!, 'base64'), context.userId,
    { name: `Delegação sintética ${context.userId}`, provider: 'deepseek', apiKey: 'synthetic-delegation-key' });
  await updateModelAssignment(testDb, context.userId, { scope: 'group', target: 'agent',
    model: { mode: 'explicit', connectionId: connection.id, modelId: 'deepseek-chat' }, effort: { mode: 'provider_default' } });
  return (await createActivity(context, agendaCapabilities.k5_agenda_create_activity.input.parse({ kind: 'task', title: 'Conferir documentação' }))).activity;
}

function stream(delta: object, reason = 'stop') {
  const chunk = (value: object, finish_reason: string | null) => ({ id: randomUUID(), object: 'chat.completion.chunk', created: 1,
    model: 'deepseek-chat', choices: [{ index: 0, delta: value, finish_reason }] });
  return new Response(`data: ${JSON.stringify(chunk({ role: 'assistant', ...delta }, null))}\n\n`
    + `data: ${JSON.stringify(chunk({}, reason))}\n\ndata: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } });
}

function tool(name: string, args: object) {
  return stream({ tool_calls: [{ index: 0, id: randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, 'tool_calls');
}

type Prompt = { messages: Array<{ role: string; content?: string }>; tools?: Array<{ function: { name: string } }> };
function model(t: TestContext, reply: (prompt: Prompt, signal: AbortSignal) => Response | Promise<Response>) {
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.match(String(input instanceof Request ? input.url : input), /^https:\/\/api\.deepseek\.com\/.*chat\/completions$/);
    assert.ok(init?.signal);
    return reply(JSON.parse(String(init.body)) as Prompt, init.signal);
  });
}

function untilAborted(signal: AbortSignal): Promise<Response> {
  return new Promise((_resolve, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

function expireFirstAttempt(t: TestContext, turn: ChatTurn) {
  const controller = new AbortController();
  const nativeTimeout = AbortSignal.timeout;
  const budget = 90_000;
  t.mock.method(AbortSignal, 'timeout', (ms: number) => ms >= 40_000 && ms <= 46_000 ? controller.signal : nativeTimeout(ms));
  const run = new ChatRun(turn.lease.token);
  const running = executeChatRun(run, { ...turn, lease: { ...turn.lease, expiresAt: Date.now() + TURN_ABORT_MARGIN_MS + budget } });
  return { running, expire: () => controller.abort(new DOMException('Deadline', 'TimeoutError')) };
}

async function saved(context: WorkspaceContext, id: string) {
  const messages = (await conversation(testDb, context, id))!.messages;
  const answers = messages.filter(message => message.role === 'assistant');
  assert.equal(answers.length, 1);
  return { message: answers[0], execution: (answers[0].metadata as { delegation: { result: string; attempt: number } }).delegation };
}

function send(fixture: WhatsAppFixture) {
  return tool('k5_whatsapp_send', { threadId: fixture.threadId, text: 'Mensagem sintética', idempotencyKey: randomUUID() });
}

test('confirmar delegação Manual não confirma o WhatsApp da tarefa e não refaz proposta pendente', { timeout: 60_000 }, async t => {
  const fixture = await whatsappFixture(), provider = new FakeWhatsApp(fixture);
  const task = await taskWithModel(fixture.context);
  const intent = { activityId: task.id, version: task.version, idempotencyKey: randomUUID() };
  const agent = { ...fixture.context, invocation: 'agent' as const, permissionMode: 'manual' as const };
  let approvalId: string | null = null;
  await assert.rejects(runCapability(agent, 'k5_agenda_delegate_task', intent), (error: Error) => {
    approvalId = approvalIdFromMessage(error.message);
    return Boolean(approvalId);
  });
  assert.ok(approvalId);
  let calls = 0;
  model(t, () => ++calls === 1 ? tool('k5_tools_select_modules', { modules: ['whatsapp'] })
    : calls === 2 ? send(fixture) : Response.json({ error: { message: 'Synthetic upstream unavailable' } }, { status: 503 }));

  await provider.run(async () => {
    assert.equal((await decideAgentApproval(fixture.context, approvalId!, 'confirm')).state, 'confirmed');
    const id = (await getActivity(fixture.context, { activityId: task.id })).activity.agentConversationId!;
    const live = await followChatRun(id);
    assert.ok(live);
    assert.match(await new Response(live).text(), /"capability":"k5_whatsapp_send"/);
    const { execution } = await saved(fixture.context, id);
    assert.deepEqual(execution, { result: 'waiting', attempt: 1 });
    assert.equal(provider.sends.length, 0);
    const approvals = await testDb.prepare('SELECT capability_name,status FROM capability_approval WHERE office_id=? ORDER BY capability_name')
      .all(fixture.officeId);
    assert.deepEqual(approvals, [
      { capability_name: 'k5_agenda_delegate_task', status: 'consumed' },
      { capability_name: 'k5_whatsapp_send', status: 'pending' },
    ]);
    const observedCalls = calls;
    assert.equal((await delegateTask(fixture.context, { activityId: task.id }, { start: async () => assert.fail('não deve executar de novo') })).conversationId, id);
    assert.equal(calls, observedCalls);
  });
});

test('timeout na Agenda retoma com o checkpoint e sem ferramentas de escrita, uma vez e sem clique', { timeout: 30_000 }, async t => {
  const { context } = await whatsappIdentity();
  const task = await taskWithModel(context);
  let turn!: ChatTurn;
  await delegateTask(context, { activityId: task.id }, { start: async request => { turn = request; } });
  let calls = 0;
  const resumed: Prompt[] = [];
  const entered = Promise.withResolvers<void>();
  model(t, (prompt, signal) => {
    const system = prompt.messages.filter(message => message.role === 'system').map(message => message.content).join('\n');
    if (system.includes('única retomada automática')) {
      resumed.push(prompt);
      return resumed.length === 1 ? tool('k5_tools_select_modules', { modules: ['artifacts'] })
        : stream({ content: 'Consulta retomada; nenhum envio foi feito.' });
    }
    if (++calls === 1) return tool('k5_vault_list_cases', {});
    entered.resolve();
    return untilAborted(signal);
  });
  const { running, expire } = expireFirstAttempt(t, turn);
  await Promise.race([entered.promise, running.then(() => assert.fail('A consulta inicial não terminou'))]);
  expire();
  await running;
  const result = await saved(context, turn.conversationId);
  assert.deepEqual(result.execution, { result: 'answered', attempt: 2 });
  assert.match(JSON.stringify(result.message.parts), /Consultou os casos do Cofre/);
  assert.match(JSON.stringify(result.message.parts), /Consulta retomada/);
  assert.equal(resumed.length, 2);
  const prompt = JSON.stringify(resumed[0].messages);
  assert.match(prompt, /Consultou os casos do Cofre/);
  assert.match(prompt, /Modo de permissão: Manual/);
  assert.ok(resumed[1].tools?.some(item => item.function.name === 'k5_artifacts_get'));
  assert.ok(!resumed[1].tools?.some(item => item.function.name === 'k5_artifacts_draft'));
  assert.equal((await getActivity(context, { activityId: task.id })).activity.status, 'in_progress');
});

for (const completed of [false, true]) {
  test(`erro transitório ${completed ? 'depois de concluir mantém a entrega' : 'retoma até uma vez, mesmo se falhar de novo'}`,
    { timeout: 60_000 }, async t => {
      const { context } = await whatsappIdentity();
      const task = await taskWithModel(context);
      let calls = 0;
      model(t, () => {
        calls += 1;
        if (completed && calls === 1) return tool('k5_tools_select_modules', { modules: ['agenda', 'artifacts'] });
        if (completed && calls === 2) return tool('k5_artifacts_page', {
          title: 'Documentos conferidos', html: '<!doctype html><html lang="pt-BR"><body><p>Verificação sintética.</p></body></html>',
        });
        if (completed && calls === 3) return tool('k5_agenda_update_activity', { activityId: task.id, version: task.version + 1, status: 'completed' });
        return Response.json({ error: { message: 'Synthetic upstream unavailable', type: 'server_error' } }, { status: 503 });
      });
      const { conversationId } = await delegateTask({ ...context, invocation: 'agent', permissionMode: 'complete' }, { activityId: task.id });
      const live = await followChatRun(conversationId);
      assert.ok(live);
      await new Response(live).text();
      const { execution, message } = await saved(context, conversationId);
      assert.deepEqual(execution, completed ? { result: 'delivered', attempt: 1 } : { result: 'failed', attempt: 2 });
      assert.equal((await getActivity(context, { activityId: task.id })).activity.status, completed ? 'completed' : 'in_progress');
      if (completed) {
        assert.match(JSON.stringify(message.parts), /"name":"k5_artifacts_page".*"state":"completed"/);
        assert.match(JSON.stringify(message.parts), /"name":"k5_agenda_update_activity".*"state":"completed"/);
      }
    });
}

test('efeito incerto de uma rotina impede outra escrita e não vira entrega nem retomada', { timeout: 30_000 }, async t => {
  const { context, officeId } = await googleFixture({ modules: ['gmail'], grantedModules: ['gmail'] });
  await setRule(officeId, 'gmail.modify', { mode: 'automatic' });
  const task = await taskWithModel(context);
  const google = installFakeGoogle();
  t.after(() => setGoogleTransport(undefined));
  const write = /\/threads\/(?:primeira|segunda)\/modify$/;
  google.failNetwork('POST', /\/threads\/primeira\/modify$/);
  google.on('GET', /\/threads\/primeira$/, () => respond(200, { messages: [] }));
  google.on('POST', /\/threads\/segunda\/modify$/, () => respond(200, { id: 'segunda' }));
  let calls = 0;
  model(t, () => {
    calls += 1;
    if (calls === 1) return tool('k5_tools_select_modules', { modules: ['google'] });
    // A different target is not fenced by Gmail's own replay key.
    if (calls <= 3) return tool('k5_gmail_modify_thread', {
      threadId: calls === 2 ? 'primeira' : 'segunda', action: 'archive', idempotencyKey: randomUUID(),
    });
    return stream({ content: 'É necessário conferir a conversa.' });
  });
  const { conversationId } = await delegateTask({ ...context, invocation: 'agent', permissionMode: 'complete' }, { activityId: task.id });
  const live = await followChatRun(conversationId);
  assert.ok(live);
  await new Response(live).text();
  assert.equal(calls, 4);
  assert.equal(google.count('POST', write), 1);
  assert.deepEqual(await testDb.prepare('SELECT status FROM google_operation WHERE office_id=?').all(officeId), [{ status: 'unknown' }]);
  const { message, execution } = await saved(context, conversationId);
  assert.deepEqual(execution, { result: 'uncertain', attempt: 1 });
  assert.match(JSON.stringify(message.parts), /Confira no destino antes de repetir/);
});

for (const stop of [true, false]) {
  test(`não retoma após ${stop ? 'Parar' : 'revogação da sessão original'}`, { timeout: 30_000 }, async t => {
    const { context, sessionId } = await whatsappIdentity();
    const task = await taskWithModel(context);
    const entered = Promise.withResolvers<void>();
    let calls = 0;
    model(t, (_prompt, signal) => {
      if (++calls > 1) return stream({ content: 'Retomada indevida.' });
      entered.resolve();
      return untilAborted(signal);
    });
    if (stop) {
      const { conversationId } = await delegateTask(context, { activityId: task.id });
      await entered.promise;
      assert.equal(await cancelChatRun(conversationId), true);
      const live = await followChatRun(conversationId);
      assert.ok(live);
      await new Response(live).text();
      assert.deepEqual((await saved(context, conversationId)).execution, { result: 'cancelled', attempt: 1 });
    } else {
      let turn!: ChatTurn;
      await delegateTask(context, { activityId: task.id }, { start: async request => { turn = request; } });
      const { running, expire } = expireFirstAttempt(t, turn);
      await Promise.race([entered.promise, running.then(() => assert.fail('O provedor não iniciou'))]);
      await testDb.prepare('DELETE FROM session WHERE id=?').run(sessionId);
      expire();
      await running;
      assert.deepEqual((await saved(context, turn.conversationId)).execution, { result: 'timeout', attempt: 1 });
    }
    assert.equal(calls, 1);
  });
}

test('tarefa delegada mantém o orçamento do lease inicial e não renova busy_until', { timeout: 30_000 }, async t => {
  const { context } = await whatsappIdentity();
  const task = await taskWithModel(context);
  let turn!: ChatTurn;
  await delegateTask(context, { activityId: task.id }, { start: async request => { turn = request; } });
  const before = (await testDb.prepare('SELECT busy_until FROM ai_conversation WHERE id=?').get<{ busy_until: number }>(turn.conversationId))!.busy_until;
  const seenTimeouts: number[] = [];
  const nativeTimeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, 'timeout', (ms: number) => {
    seenTimeouts.push(ms);
    return nativeTimeout(ms);
  });
  let observedBusyUntil = 0;
  model(t, async () => {
    await new Promise(resolve => setTimeout(resolve, 60));
    observedBusyUntil = (await testDb.prepare('SELECT busy_until FROM ai_conversation WHERE id=?').get<{ busy_until: number }>(turn.conversationId))!.busy_until;
    return stream({ content: 'Consulta delegada concluída.' });
  });
  const run = new ChatRun(turn.lease.token);
  await executeChatRun(run, turn, { renewIntervalMs: 15, now: () => turn.lease.admittedAt! });
  // The single-lease budget (TURN_LEASE_MS - TURN_ABORT_MARGIN_MS), halved while a continuation is possible.
  const budget = TURN_LEASE_MS - TURN_ABORT_MARGIN_MS;
  assert.ok(seenTimeouts.includes(turn.workspace.sessionId ? Math.floor(budget / 2) : budget));
  assert.equal(seenTimeouts.includes(TURN_MAX_MS), false);
  assert.equal(observedBusyUntil, before);
  assert.deepEqual((await saved(context, turn.conversationId)).execution, { result: 'answered', attempt: 1 });
});
