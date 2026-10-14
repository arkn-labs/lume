import './server-only-fixture';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Agent } from '@mastra/core/agent';
import { createTool } from '@mastra/core/tools';
import { createAnthropic } from '@ai-sdk/anthropic';
import { z } from 'zod';
import { capabilities, publishedCapabilities, type Capability } from '../src/lib/capabilities/contracts';
import { defaultResearchCriteria, researchStartSchema } from '../src/lib/research/contracts';
import { moduleToolSelection } from '../src/lib/agent-tools/selection';
import { anthropicToolChanges, deferLoading, toolChangesProcessor, withToolChanges } from '../src/lib/agent-tools/tool-changes';

type Block = { type: string; [key: string]: unknown };
type SerializedTool = { name: string; defer_loading?: boolean; input_schema?: { type?: string; properties?: Record<string, unknown> } };
type Body = { tools: SerializedTool[]; messages: Array<{ role: string; content: Block[] | string }> };

/** One streamed Messages API response: a signed thinking block, then a tool call or the answer. */
function streamed(step: number, call?: { name: string; input: unknown }) {
  const events: Record<string, unknown>[] = [
    { type: 'message_start', message: { id: `msg_${step}`, type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content: [], stop_reason: null, usage: { input_tokens: 20, output_tokens: 1 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: `Passo ${step}.` } },
    { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: `sig-${step}` } },
    { type: 'content_block_stop', index: 0 },
    ...(call ? [
      { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: `toolu_${step}`, name: call.name, input: {} } },
      { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: JSON.stringify(call.input) } },
    ] : [
      { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Revisei a minuta.' } },
    ]),
    { type: 'content_block_stop', index: 1 },
    { type: 'message_delta', delta: { stop_reason: call ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 8 } },
    { type: 'message_stop' },
  ];
  return new Response(events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
}

const reply = { tools: [] as unknown[], artifacts: [], artifact: { id: 'a1', title: 'Minuta', version: 2 } };

test('a module selection keeps one tool list, so the thinking signed before it is replayed unchanged', async () => {
  const names = ['k5_artifacts_list', 'k5_artifacts_get', 'k5_artifacts_edit', 'k5_vault_list_documents', 'k5_vault_get_document'];
  const selection = moduleToolSelection(new Set(names));
  const tools: Record<string, unknown> = Object.fromEntries(names.map(name => [name, createTool({ id: name, description: name, inputSchema: z.object({ artifactId: z.string().optional() }), execute: async () => reply })]));
  tools.k5_tools_select_modules = selection.tool;
  deferLoading(tools, selection.activeFor([]));

  const requests: { body: Body; beta: string }[] = [];
  const fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({ body: JSON.parse(String(init?.body)), beta: new Headers(init?.headers).get('anthropic-beta') ?? '' });
    return requests.length === 1 ? streamed(1, { name: 'k5_tools_select_modules', input: { modules: ['artifacts'] } })
      : requests.length === 2 ? streamed(2, { name: 'k5_artifacts_get', input: { artifactId: 'a1' } }) : streamed(3);
  }) as typeof globalThis.fetch;
  const agent = new Agent({
    id: 'tool-changes', name: 'Lume', instructions: 'Revise a minuta.',
    model: createAnthropic({ apiKey: 'test-key', fetch })('claude-sonnet-5-5'),
    tools: tools as never, inputProcessors: [toolChangesProcessor(selection)],
  });
  // Streamed, like the chat turn.
  const result = await agent.stream('Revise a minuta mais recente.', { maxSteps: 5 });
  for await (const chunk of result.fullStream) if (chunk.type === 'error') throw chunk.payload.error;
  assert.equal(await result.text, 'Revisei a minuta.');
  assert.equal(requests.length, 3);

  const [first, second, third] = requests.map(request => request.body);
  // The tools array is the prefix of every request: it must not change between steps.
  assert.deepEqual(second.tools, first.tools);
  assert.deepEqual(third.tools, first.tools);
  const deferred = new Map(first.tools.map(tool => [tool.name, tool.defer_loading === true]));
  assert.equal(deferred.get('k5_artifacts_list'), false, 'entrypoints are offered from the first step');
  assert.equal(deferred.get('k5_artifacts_get'), true);
  assert.equal(deferred.get('k5_vault_get_document'), true);

  // The selection's result is followed by the tool changes, right where the next turn starts.
  const change = second.messages.at(-1)!;
  assert.equal(change.role, 'system');
  assert.deepEqual((change.content as Block[]).map(block => [block.type, (block.tool as { name: string }).name]).sort(),
    [['tool_addition', 'k5_artifacts_edit'], ['tool_addition', 'k5_artifacts_get']]);
  assert.ok((second.messages.at(-2)!.content as Block[]).some(block => block.type === 'tool_result'));
  assert.match(requests[1].beta, /mid-conversation-tool-changes-2026-07-01/);

  // Append-only: the third request starts with the second one, signed thinking included.
  assert.deepEqual(third.messages.slice(0, second.messages.length), second.messages);
  const signatures = third.messages.flatMap(message => Array.isArray(message.content) ? message.content : [])
    .filter(block => block.type === 'thinking').map(block => block.signature);
  assert.deepEqual(signatures, ['sig-1', 'sig-2']);
});

test('only a successful selection changes the tools, and only Claude models that take changes use them', () => {
  const selection = moduleToolSelection(new Set(['k5_artifacts_list', 'k5_artifacts_get', 'k5_vault_get_document']));
  const select = (id: string, modules: string[]) => ({ role: 'assistant', content: [{ type: 'tool-call', toolCallId: id, toolName: 'k5_tools_select_modules', input: { modules } }] });
  const result = (id: string, failed = false) => ({ role: 'tool', content: [{ type: 'tool-result', toolCallId: id, toolName: 'k5_tools_select_modules', output: failed ? { type: 'error-text', value: 'x' } : { type: 'json', value: {} } }] });
  const changes = (prompt: { role: string; content: unknown; providerOptions?: { anthropic?: { toolChanges?: unknown } } }[]) =>
    prompt.filter(message => message.role === 'system').map(message => message.providerOptions?.anthropic?.toolChanges);

  assert.deepEqual(changes(withToolChanges([select('c1', ['artifacts']), result('c1', true)], selection)), []);
  // Switching modules withdraws the previous module's tools.
  assert.deepEqual(changes(withToolChanges([select('c1', ['artifacts']), result('c1'), select('c2', ['vault']), result('c2')], selection)), [
    [{ type: 'tool_addition', toolName: 'k5_artifacts_get' }],
    [{ type: 'tool_removal', toolName: 'k5_artifacts_get' }, { type: 'tool_addition', toolName: 'k5_vault_get_document' }],
  ]);

  for (const id of ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5', 'claude-opus-5', 'claude-opus-4-8', 'claude-fable-5-1', 'claude-mythos-5', 'claude-opus-4-8-20260801'])
    assert.equal(anthropicToolChanges(id), true, id);
  for (const id of ['claude-sonnet-5', 'claude-opus-4-7', 'claude-sonnet-4-6', 'claude-haiku-4-5', 'claude-sonnet-4-20250514', 'gpt-5'])
    assert.equal(anthropicToolChanges(id), false, id);
});

test('every declared agent tool serializes an object-root input_schema for claude-sonnet-5-5', async () => {
  const names = publishedCapabilities('agent').filter(name => capabilities[name].module !== 'whatsapp');
  const selection = moduleToolSelection(new Set(names));
  const tools: Record<string, unknown> = Object.fromEntries(names.map(name => {
    const capability: Capability = capabilities[name];
    return [name, createTool({
      id: name,
      description: capability.description,
      inputSchema: capability.agentInput ?? capability.input,
      outputSchema: capability.output,
      execute: async () => ({}),
    })];
  }));
  tools.k5_tools_select_modules = selection.tool;
  deferLoading(tools, selection.activeFor([]));

  const requests: Body[] = [];
  const fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(JSON.parse(String(init?.body)) as Body);
    return streamed(1);
  }) as typeof globalThis.fetch;

  const agent = new Agent({
    id: 'all-agent-tools',
    name: 'Lume',
    instructions: 'Responda.',
    model: createAnthropic({ apiKey: 'test-key', fetch })('claude-sonnet-5-5'),
    tools: tools as never,
    inputProcessors: [toolChangesProcessor(selection)],
  });

  const result = await agent.stream('Olá.', { maxSteps: 1 });
  for await (const chunk of result.fullStream) if (chunk.type === 'error') throw chunk.payload.error;
  assert.equal(requests.length, 1);

  const serialized = requests[0].tools;
  assert.ok(serialized.length > 83);
  for (const [index, tool] of serialized.entries()) {
    assert.equal(tool.input_schema?.type, 'object', `tools.${index} (${tool.name}) must have input_schema.type === "object"`);
  }

  const startSearch = serialized.find(tool => tool.name === 'k5_research_start_search');
  assert.ok(startSearch);
  assert.equal(startSearch.defer_loading, true);
  assert.equal(startSearch.input_schema?.type, 'object');
  for (const key of ['kind', 'query', 'identifier', 'sources', 'source', 'hint', 'criteria', 'theme', 'filters', 'includeSources', 'refreshSources', 'idempotencyKey', 'approvalId']) {
    assert.ok(startSearch.input_schema?.properties && key in startSearch.input_schema.properties, `missing property ${key}`);
  }
});

test('researchStartSchema preserves topic, identifier, document, and legacy validation with an object-root JSON schema', () => {
  const json = z.toJSONSchema(researchStartSchema, { io: 'input' }) as { type?: string };
  assert.equal(json.type, 'object');

  const approvalId = '550e8400-e29b-41d4-a716-446655440000';
  const topic = researchStartSchema.parse({
    kind: 'topic',
    query: '  guarda compartilhada  ',
    sources: { kind: 'corpus' },
    criteria: defaultResearchCriteria,
    idempotencyKey: 'key-12345678',
    approvalId,
  });
  assert.deepEqual(topic, {
    kind: 'topic',
    query: 'guarda compartilhada',
    sources: { kind: 'corpus' },
    criteria: defaultResearchCriteria,
    idempotencyKey: 'key-12345678',
    approvalId,
  });

  const identifier = researchStartSchema.parse({
    kind: 'identifier',
    identifier: { kind: 'cnj', value: ' 0001234-56.2024.8.26.0100 ', tribunal: 'TJSP' },
    sources: { kind: 'corpus' },
    criteria: defaultResearchCriteria,
    idempotencyKey: 'key-12345678',
  });
  assert.deepEqual(identifier, {
    kind: 'identifier',
    identifier: { kind: 'cnj', value: '0001234-56.2024.8.26.0100', tribunal: 'TJSP' },
    sources: { kind: 'corpus' },
    criteria: defaultResearchCriteria,
    idempotencyKey: 'key-12345678',
  });

  const document = researchStartSchema.parse({
    kind: 'document',
    source: { kind: 'vault', documentId: 'doc-1', expectedVersion: 2, scope: { kind: 'whole' } },
    hint: '  foco em prescrição  ',
    criteria: defaultResearchCriteria,
    idempotencyKey: 'key-12345678',
  });
  assert.deepEqual(document, {
    kind: 'document',
    source: { kind: 'vault', documentId: 'doc-1', expectedVersion: 2, scope: { kind: 'whole' } },
    hint: 'foco em prescrição',
    criteria: defaultResearchCriteria,
    idempotencyKey: 'key-12345678',
  });

  const legacy = researchStartSchema.parse({ theme: '  guarda compartilhada  ' });
  assert.deepEqual(legacy, {
    theme: 'guarda compartilhada',
    filters: {},
    includeSources: false,
    refreshSources: false,
  });
  assert.equal('kind' in legacy, false);

  assert.equal(researchStartSchema.safeParse({}).success, false);
  assert.equal(researchStartSchema.safeParse({ kind: 'topic', query: 'guarda', sources: { kind: 'corpus' }, criteria: defaultResearchCriteria, idempotencyKey: 'curta' }).success, false);
  assert.equal(researchStartSchema.safeParse({ kind: 'identifier', query: 'guarda', sources: { kind: 'corpus' }, criteria: defaultResearchCriteria, idempotencyKey: 'key-12345678' }).success, false);
  assert.equal(researchStartSchema.safeParse({ kind: 'document', hint: 'ok', criteria: defaultResearchCriteria, idempotencyKey: 'key-12345678' }).success, false);
  assert.equal(researchStartSchema.safeParse({ theme: 'guarda', filters: { fromDate: '2026-05-01', toDate: '2026-01-01' } }).success, false);
});
