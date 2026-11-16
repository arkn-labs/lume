import assert from 'node:assert/strict';
import test from 'node:test';
import { settleFirstMessage, type DraftConversation } from '@k5/contracts/first-message';

/** The app's new request: the draft on screen, the conversation it opened and the messages it sent away. */
function screen() {
  let resolve: (conversationId: string) => void = () => undefined;
  let reject: (cause: Error) => void = () => undefined;
  const draft: DraftConversation = new Promise<string>((done, fail) => { resolve = done; reject = fail; });
  const shown = { draft: draft as DraftConversation | null, opened: [] as string[], sentAway: [] as string[] };
  const settled = settleFirstMessage(draft, {
    onScreen: () => shown.draft,
    open: conversationId => { shown.opened.push(conversationId); },
    sendAway: async conversationId => { shown.sentAway.push(conversationId); },
  });
  return { shown, settled, created: resolve, failed: reject };
}

test('the first message opens its conversation while the new request is still on screen', async () => {
  const { shown, settled, created } = screen();
  created('conversa-1');
  assert.equal(await settled, 'opened');
  assert.deepEqual(shown.opened, ['conversa-1']);
  assert.deepEqual(shown.sentAway, []);
});

test('a conversation opened from the history while the first one is created stays on screen', async () => {
  const { shown, settled, created } = screen();
  shown.draft = null;
  created('conversa-1');
  assert.equal(await settled, 'sent-away');
  assert.deepEqual(shown.opened, []);
  assert.deepEqual(shown.sentAway, ['conversa-1']);
});

test('another new request started while the first one is created stays on screen', async () => {
  const { shown, settled, created } = screen();
  shown.draft = Promise.resolve('conversa-2');
  created('conversa-1');
  assert.equal(await settled, 'sent-away');
  assert.deepEqual(shown.opened, []);
  assert.deepEqual(shown.sentAway, ['conversa-1']);
});

test('a conversation the server could not create opens nothing and sends nothing', async () => {
  const { shown, settled, failed } = screen();
  failed(new Error('500'));
  await assert.rejects(settled, /500/);
  assert.deepEqual(shown.opened, []);
  assert.deepEqual(shown.sentAway, []);
});
