
import { FakeWhatsApp, testDb, whatsappFixture } from './whatsapp-send-fixture';
import test from 'node:test';
import assert from 'node:assert/strict';
import { beginWhatsAppConnect, completeWhatsAppConnect, disconnectWhatsApp, finishDisconnect, whatsappStatus } from '../src/lib/whatsapp/connection';
import type { ConnectionRow } from '../src/lib/whatsapp/domain';
import { CapabilityError } from '../src/lib/capabilities/errors';

test('WhatsApp connection: rollout false blocks onboarding before provider fetch and preserves existing disconnect', async () => {
  const fixture = await whatsappFixture({ connected: false });
  const provider = new FakeWhatsApp(fixture);
  await provider.run(async () => {
    provider.enabled = false;
    await assert.rejects(beginWhatsAppConnect(fixture.context), { code: 'NOT_FOUND' });
    assert.equal(provider.calls.length, 0);
    assert.equal((await whatsappStatus(fixture.context)).enabled, false);
    assert.equal((await whatsappStatus(fixture.context)).connection, null);
    assert.deepEqual(provider.flags[0], { key: 'whatsapp-integration', fallback: false,
      context: { office_id: fixture.officeId, targetingKey: fixture.officeId } });
    provider.enabled = true;
    assert.deepEqual(await beginWhatsAppConnect(fixture.context), { url: 'https://zernio.com/connect/whatsapp-test' });
    provider.enabled = false;
    await assert.rejects(completeWhatsAppConnect(fixture.context, provider.callback()), { code: 'NOT_FOUND' });
    assert.equal(provider.calls.length, 2);
  });
  const connected = await whatsappFixture();
  const connectedProvider = new FakeWhatsApp(connected);
  connectedProvider.enabled = false;
  await connectedProvider.run(async () => {
    assert.equal((await whatsappStatus(connected.context)).connection?.status, 'connected');
    assert.deepEqual(await disconnectWhatsApp(connected.context), { status: 'disconnecting' });
    const row = await testDb.prepare('SELECT * FROM whatsapp_connection WHERE id=?').get<ConnectionRow>(connected.connectionId);
    assert.ok(row);
    await finishDisconnect(row.id, row.generation);
    assert.equal((await whatsappStatus(connected.context)).connection?.status, 'disconnected');
    assert.deepEqual(connectedProvider.calls.map(call => [call.method, call.url.pathname]), [
      ['DELETE', `/api/v1/accounts/${connected.accountId}`], ['DELETE', `/api/v1/api-keys/${connected.apiKeyId}`],
    ]);
  });
});

test('WhatsApp connection: two concurrent starts reserve only one state and one provider profile', async () => {
  const fixture = await whatsappFixture({ connected: false });
  const provider = new FakeWhatsApp(fixture);
  await provider.run(async () => {
    const results = await Promise.allSettled([beginWhatsAppConnect(fixture.context), beginWhatsAppConnect(fixture.context)]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    const rejected = results.find(result => result.status === 'rejected');
    assert.ok(rejected && rejected.status === 'rejected');
    assert.ok(rejected.reason instanceof CapabilityError);
    assert.equal(rejected.reason.code, 'CONFLICT');
    assert.equal(provider.calls.filter(call => call.url.pathname === '/api/v1/profiles').length, 1);
    assert.equal((await testDb.prepare('SELECT count(*)::int AS count FROM whatsapp_connect_state WHERE office_id=?').get<{ count: number }>(fixture.officeId))?.count, 1);
    assert.deepEqual(await completeWhatsAppConnect(fixture.context, provider.callback()), { connected: true });
  });
});
