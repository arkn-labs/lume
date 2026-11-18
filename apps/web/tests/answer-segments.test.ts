import './server-only-fixture';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { Agent } from '@mastra/core/agent';
import { createTool } from '@mastra/core/tools';
import { createAnthropic } from '@ai-sdk/anthropic';
import { segmentBreak, segmentJoiner } from '../src/lib/answer-segments';

type Event = Record<string, unknown>;

function sse(events: Event[]) {
  return new Response(events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
}

function textBlock(index: number, text: string): Event[] {
  return [
    { type: 'content_block_start', index, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index, delta: { type: 'text_delta', text } },
    { type: 'content_block_stop', index },
  ];
}

/** A Messages API turn: text, a tool call, then text again in the next step, with no break written by the model. */
function step(number: number) {
  const start = { type: 'message_start', message: { id: `msg_${number}`, type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content: [], stop_reason: null, usage: { input_tokens: 20, output_tokens: 1 } } };
  const body = number === 1
    ? [...textBlock(0, 'Vou olhar a Agenda para você.'),
      { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'toolu_1', name: 'agenda', input: {} } },
      { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{}' } },
      { type: 'content_block_stop', index: 1 }]
    : textBlock(0, 'Encontrei dois compromissos.');
  return sse([start, ...body,
    { type: 'message_delta', delta: { stop_reason: number === 1 ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 8 } },
    { type: 'message_stop' }]);
}

test('the text before and after a tool call stays apart in the streamed and saved answer', async () => {
  let requests = 0;
  const fetch = (async () => step(++requests)) as unknown as typeof globalThis.fetch;
  const agent = new Agent({
    id: 'segments', name: 'Lume', instructions: 'Responda.',
    model: createAnthropic({ apiKey: 'test-key', fetch })('claude-sonnet-5-5'),
    tools: { agenda: createTool({ id: 'agenda', description: 'Agenda.', inputSchema: z.object({}), execute: async () => ({ events: 2 }) }) },
  });

  const segments = segmentJoiner();
  let answer = '';
  const result = await agent.stream('O que tenho hoje?', { maxSteps: 3 });
  // The same handling as the chat turn's stream loop (chat-turn.ts).
  for await (const chunk of result.fullStream) {
    if (chunk.type === 'error') throw chunk.payload.error;
    if (chunk.type === 'text-start') segments.open();
    if (chunk.type === 'text-delta') answer += segments.delta(answer, chunk.payload.text);
  }

  assert.equal(requests, 2);
  assert.equal(answer, 'Vou olhar a Agenda para você.\n\nEncontrei dois compromissos.');
});

test('a break is added only between blocks, and never doubles one the model wrote', () => {
  assert.equal(segmentBreak('', 'Olá.'), '');
  assert.equal(segmentBreak('para você.', 'Encontrei'), '\n\n');
  assert.equal(segmentBreak('para você.\n', 'Encontrei'), '');
  assert.equal(segmentBreak('para você.', ' Encontrei'), '');
  assert.equal(segmentBreak('para você.', ''), '');

  const segments = segmentJoiner();
  let answer = '';
  for (const [opens, text] of [[true, ''], [false, 'Agenda.'], [false, ' Hoje'], [true, ''], [false, 'Agora'], [false, ' sim']] as const) {
    if (opens) segments.open();
    answer += segments.delta(answer, text);
  }
  // Deltas inside one block are never split; an empty first delta does not use up the break.
  assert.equal(answer, 'Agenda. Hoje\n\nAgora sim');
});
