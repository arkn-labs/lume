import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { platformUsage } from '../src/lib/platform-usage';
import { listAgentTraces } from '../src/lib/agent-traces';

async function office() {
  const officeId = randomUUID(), userId = randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, `Uso ${officeId}`);
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@example.test`, 'Pessoa de uso');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId };
}

async function usage(officeId: string, userId: string | null, task: string, status: string, input: number, output: number, daysAgo = 0, errorClass: string | null = null) {
  await testDb.prepare(`INSERT INTO ai_usage(id,office_id,user_id,connection_id,provider,model_id,task,status,input_tokens,output_tokens,cost_usd,charged_usd_micro,error_class,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP - make_interval(days => ?))`)
    .run(randomUUID(), officeId, userId, 'connection', 'openai', 'gpt-test', task, status, input, output, 0.5, 2000, errorClass, daysAgo);
}

async function trace(officeId: string, userId: string, status: string, tools: string[], error: string | null = null) {
  const conversationId = randomUUID(), traceId = randomUUID();
  await testDb.prepare('INSERT INTO ai_conversation(id,office_id,user_id,title) VALUES(?,?,?,?)').run(conversationId, officeId, userId, 'Conversa');
  await testDb.prepare(`INSERT INTO agent_trace(id,office_id,user_id,conversation_id,task,provider,model_id,status,error)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(traceId, officeId, userId, conversationId, 'agent.chat', 'openai', 'gpt-test', status, error);
  for (const [seq, tool] of tools.entries()) {
    await testDb.prepare(`INSERT INTO agent_trace_event(trace_id,seq,kind,name,at_ms) VALUES(?,?,'tool-call',?,0)`).run(traceId, seq, tool);
  }
  return traceId;
}

test('usage analytics sums tokens per person, ranks features and lists failures for the office and period', async () => {
  const client = await office(), other = await office();
  await usage(client.officeId, client.userId, 'agent.chat', 'completed', 1000, 200);
  await usage(client.officeId, client.userId, 'drafting.section', 'completed', 500, 300);
  await usage(client.officeId, client.userId, 'agent.chat', 'failed', 10, 0, 0, 'http_429:rate_limit_error');
  await usage(client.officeId, null, 'classification.injection_guard', 'completed', 40, 1);
  await usage(client.officeId, client.userId, 'agent.chat', 'completed', 9999, 9999, 45);
  await usage(other.officeId, other.userId, 'agent.chat', 'completed', 7777, 7777);
  const failedTrace = await trace(client.officeId, client.userId, 'failed', ['vault_search', 'vault_search', 'web_search'], 'Lume: tempo esgotado');
  await trace(client.officeId, client.userId, 'completed', ['vault_search']);
  await trace(other.officeId, other.userId, 'completed', ['agenda_create']);

  const result = await platformUsage(testDb, { days: 30, officeId: client.officeId });
  assert.deepEqual({ ...result.summary }, {
    calls: 4, failed: 1, people: 1, offices: 1, inputTokens: 1550, outputTokens: 501, cachedTokens: 0, costUsd: 2, chargedMicro: 8000,
  });
  const person = result.people.find(row => row.userId === client.userId)!;
  assert.equal(person.inputTokens + person.outputTokens, 2010);
  assert.equal(person.failed, 1);
  assert.ok(result.people.some(row => row.userId === null && row.inputTokens === 40), 'work no person started has its own row');
  assert.ok(result.people.every(row => row.officeId === client.officeId));
  assert.deepEqual(result.tasks.map(row => [row.task, row.calls]), [['agent.chat', 2], ['classification.injection_guard', 1], ['drafting.section', 1]]);
  assert.deepEqual(result.tools.map(row => [row.tool, row.calls]), [['vault_search', 3], ['web_search', 1]]);
  assert.deepEqual(result.features.find(row => row.feature === 'lume'), { feature: 'lume', uses: 2, people: 1 });

  assert.deepEqual(result.errorGroups.map(row => [row.source, row.subject, row.detail, row.count]).sort(),
    [['ai', 'agent.chat', 'http_429:rate_limit_error', 1], ['lume', 'failed', null, 1]]);
  assert.deepEqual(result.errors.map(row => row.source).sort(), ['ai', 'lume']);
  const lume = result.errors.find(row => row.source === 'lume')!;
  assert.equal(lume.traceId, failedTrace);
  assert.equal(lume.detail, 'Lume: tempo esgotado');
  assert.equal(lume.userName, 'Pessoa de uso');

  assert.equal(result.daily.length, 30, 'every day of the period has a row, quiet days included');
  assert.equal(result.daily.at(-1)!.calls, 4, "today's calls land on the last day");
  assert.equal(result.daily.at(-1)!.failed, 1);
  assert.equal(result.daily.reduce((sum, day) => sum + day.costUsd, 0), 2);
  assert.deepEqual(result.offices.map(row => [row.officeId, row.calls, row.costUsd]), [[client.officeId, 4, 2]]);

  const traces = await listAgentTraces(testDb, { officeId: client.officeId, days: 30 });
  assert.equal(traces.length, 2, 'executions are scoped to the office');
  assert.deepEqual((await listAgentTraces(testDb, { officeId: client.officeId, status: 'failed' })).map(row => row.id), [failedTrace]);

  const longer = await platformUsage(testDb, { days: 90, officeId: client.officeId });
  assert.equal(longer.summary.calls, 5, 'the 90-day period reaches the older call');
  const everyone = await platformUsage(testDb, { days: 30, officeId: null });
  assert.ok(everyone.people.some(row => row.officeId === other.officeId), 'without an office filter every office is counted');
  assert.ok(everyone.offices.some(row => row.officeId === other.officeId && row.calls === 1));
});
