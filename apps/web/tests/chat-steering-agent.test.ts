import test from 'node:test';
import assert from 'node:assert/strict';
import { Agent } from '@mastra/core/agent';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { SteeringMailbox, createSteeringProcessor, type SteeringNote } from '../src/lib/chat-steering';

/**
 * The steering contract against the real agent loop: a note that arrives while a tool runs must be
 * in the prompt of the next model call, and in no earlier one. The model is fake; the loop is not.
 */
test('a note sent while a tool runs enters the prompt of the next model call', async () => {
  const mailbox = new SteeringMailbox();
  const delivered: SteeringNote[] = [];
  const prompts: string[] = [];
  let calls = 0;
  const usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };
  const model = {
    specificationVersion: 'v2' as const,
    provider: 'fake',
    modelId: 'fake-1',
    supportedUrls: {},
    async doGenerate(options: { prompt: unknown }) {
      calls += 1;
      prompts.push(JSON.stringify(options.prompt));
      if (calls === 1) return { content: [{ type: 'tool-call' as const, toolCallId: 'call-1', toolName: 'look', input: '{}' }], finishReason: 'tool-calls' as const, usage, warnings: [] };
      return { content: [{ type: 'text' as const, text: 'pronto' }], finishReason: 'stop' as const, usage, warnings: [] };
    },
    async doStream(): Promise<never> { throw new Error('generate only'); },
  };
  const look = createTool({
    id: 'look', description: 'Reads something slowly.',
    inputSchema: z.object({}), outputSchema: z.object({ ok: z.boolean() }),
    execute: async () => {
      // The person steers while this tool is still working.
      mailbox.push({ id: 'note-1', text: 'e o 2 também' });
      return { ok: true };
    },
  });
  const agent = new Agent({
    id: 'steering-test', name: 'Sig de teste', instructions: 'Responda em português.',
    model: model as never, tools: { look },
    inputProcessors: [createSteeringProcessor({ take: () => mailbox.take(), onDelivered: notes => delivered.push(...notes) })],
  });

  const result = await agent.generate('faz o 1', { maxSteps: 5 });

  assert.equal(result.text, 'pronto');
  assert.equal(calls, 2, 'the tool step and the answer step');
  assert.doesNotMatch(prompts[0]!, /e o 2 também/, 'the first call predates the steering');
  assert.match(prompts[1]!, /e o 2 também/, 'the next call carries the steering');
  assert.deepEqual(delivered.map(note => note.id), ['note-1'], 'delivery is announced exactly once');
});
