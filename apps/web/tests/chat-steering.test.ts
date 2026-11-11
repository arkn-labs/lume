import test from 'node:test';
import assert from 'node:assert/strict';
import { SteeringMailbox, createSteeringProcessor, type SteeringNote } from '../src/lib/chat-steering';

type PromptMessage = { role: string; content: unknown };
const user = (text: string): PromptMessage => ({ role: 'user', content: [{ type: 'text', text }] });
const assistant = (text: string): PromptMessage => ({ role: 'assistant', content: [{ type: 'text', text }] });
const texts = (prompt: readonly PromptMessage[]) => prompt.map(message =>
  Array.isArray(message.content) ? message.content.map(part => (part as { text?: string }).text ?? '').join('') : String(message.content));

test('mailbox delivers notes in order, once, and ignores duplicates and blanks', () => {
  const mailbox = new SteeringMailbox();
  assert.equal(mailbox.push({ id: 'a', text: 'e o 2 também' }), true);
  assert.equal(mailbox.push({ id: 'b', text: 'prioriza o DJEN' }), true);
  assert.equal(mailbox.push({ id: 'a', text: 'e o 2 também' }), true, 'a repeated id is accepted again, so a retried send is safe');
  assert.equal(mailbox.push({ id: 'c', text: '   ' }), false, 'a blank note never enters the mailbox');
  assert.deepEqual(mailbox.take(), [
    { id: 'a', text: 'e o 2 também' },
    { id: 'b', text: 'prioriza o DJEN' },
  ]);
  assert.deepEqual(mailbox.take(), [], 'taken notes do not come back');
});

test('processor injects steering at the next request and keeps it at the same place afterwards', async () => {
  const mailbox = new SteeringMailbox();
  const delivered: SteeringNote[] = [];
  const processor = createSteeringProcessor({ take: () => mailbox.take(), onDelivered: notes => delivered.push(...notes) });
  const run = (prompt: PromptMessage[]) => processor.processLLMRequest?.({ prompt, stepNumber: 0, steps: [], state: {} } as never);

  const first = [user('faz o 1')];
  assert.equal(await run(first), undefined, 'nothing to steer: the prompt goes as it was');

  mailbox.push({ id: 'a', text: 'e o 2 também' });
  mailbox.push({ id: 'b', text: 'prioriza o DJEN' });
  const second = [...first, assistant('vou ler o caso')];
  const steered = (await run(second))?.prompt as unknown as PromptMessage[];
  assert.ok(steered);
  assert.equal(steered.length, second.length + 1, 'both notes arrive as one added message');
  assert.match(texts(steered).at(-1)!, /e o 2 também/);
  assert.match(texts(steered).at(-1)!, /prioriza o DJEN/);
  assert.ok(texts(steered).at(-1)!.indexOf('e o 2 também') < texts(steered).at(-1)!.indexOf('prioriza o DJEN'), 'notes keep their order');
  assert.deepEqual(delivered.map(note => note.id), ['a', 'b']);

  // The loop's own prompt grows without the injected message; the processor must put it back at
  // the same index, not at the end and never twice.
  const third = [...second, assistant('li o caso'), user('resultado da ferramenta')];
  const again = (await run(third))?.prompt as unknown as PromptMessage[];
  assert.ok(again);
  assert.equal(again.length, third.length + 1);
  assert.equal(again.filter(message => texts([message])[0].includes('e o 2 também')).length, 1, 'steering is never duplicated');
  assert.equal(again.indexOf(again.find(message => texts([message])[0].includes('e o 2 também'))!), second.length, 'steering stays where it first entered');
  assert.deepEqual(delivered.map(note => note.id), ['a', 'b'], 'a note already read is not announced again');

  mailbox.push({ id: 'c', text: 'sem audiência de conciliação' });
  const fourth = [...third, assistant('vou redigir')];
  const later = (await run(fourth))?.prompt as unknown as PromptMessage[];
  assert.ok(later);
  const joined = texts(later);
  assert.equal(later.length, fourth.length + 2, 'a later note forms its own message');
  assert.ok(joined.findIndex(text => text.includes('e o 2 também')) < joined.findIndex(text => text.includes('sem audiência')), 'batches stay in arrival order');
  assert.deepEqual(delivered.map(note => note.id), ['a', 'b', 'c']);
});
