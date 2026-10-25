import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listProviderConversations } from '../src/lib/whatsapp/provider';
import { withWhatsAppTransport } from '../src/lib/whatsapp/transport';

const createdAt = '2020-01-01T12:00:00.000Z';
const thread = { id: 'thread', accountId: 'account', platform: 'whatsapp', participantId: 'person', updatedTime: createdAt };
const pagination = { hasMore: false, nextCursor: null };

test('conversation dates cannot move previews beyond the accepted clock skew', async t => {
  const now = Date.parse('2020-02-01T00:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const read = (updatedTime: string) => withWhatsAppTransport(async () => Response.json({
    data: [{ ...thread, updatedTime }], pagination,
  }), () => listProviderConversations('tenant-key', 'account', 'profile'));
  const accepted = await read(new Date(now + 60_000).toISOString());
  assert.equal(accepted.items[0].updatedAt, '2020-02-01T00:01:00.000Z');
  await assert.rejects(() => read(new Date(now + 60_001).toISOString()),
    { status: 200, code: 'invalid_response', isAmbiguous: true });
});
