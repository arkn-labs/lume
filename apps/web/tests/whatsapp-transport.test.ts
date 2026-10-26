import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { withWhatsAppEnvironment } from '../src/lib/whatsapp/environment';
import { createProfileKey, deleteAccount, revokeKey } from '../src/lib/whatsapp/provider';
import { withWhatsAppTransport, zernioRequest } from '../src/lib/whatsapp/transport';

const json = (value: unknown, status = 200) => Response.json(value, { status });
const answer = z.object({ value: z.string() });

test('WhatsApp transport cancels streamed and declared oversized responses', async () => {
  let cancelled = false;
  const response = new Response(new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(1_048_577)); },
    cancel() { cancelled = true; },
  }));
  await assert.rejects(() => withWhatsAppTransport(async () => response,
    () => zernioRequest('key', '/profiles', { schema: answer })),
  { code: 'response_too_large', isAmbiguous: true });
  assert.equal(cancelled, true);
  await assert.rejects(() => withWhatsAppTransport(async () => new Response('{}', {
    headers: { 'content-length': '1048577' },
  }), () => zernioRequest('key', '/profiles', { schema: answer })), { code: 'response_too_large' });
});

test('WhatsApp transport bounds a hung fetch and aborts it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let aborted = false;
  const pending = withWhatsAppTransport(async (_input, init) => {
    init?.signal?.addEventListener('abort', () => { aborted = true; });
    return new Promise<Response>(() => undefined);
  }, () => zernioRequest('key', '/profiles', { schema: answer }));
  t.mock.timers.tick(10_001);
  await assert.rejects(pending, { code: 'timeout', status: null, isAmbiguous: true });
  assert.equal(aborted, true);
});

test('a malformed key scope is revoked while missing or unsafe headers never leave the request boundary', async () => {
  let revoked = false;
  await assert.rejects(() => withWhatsAppEnvironment({ ZERNIO_API_KEY: 'master-key' },
    () => withWhatsAppTransport(async (_input, init) => {
      if (init?.method === 'DELETE') { revoked = true; return json({ message: 'deleted' }); }
      return json({ apiKey: { id: 'key-id', key: 'secret', scope: { invalid: true } } }, 201);
    }, () => createProfileKey('profile-a'))), { code: 'key_scope_mismatch' });
  assert.equal(revoked, true);
  for (const key of ['', 'secret\nkey', 'secret\u0100']) {
    await assert.rejects(() => withWhatsAppTransport(async () => json({ value: 'unexpected' }),
      () => zernioRequest(key, '/profiles', { schema: answer })), { code: 'invalid_request', isAmbiguous: false });
  }
});

test('account disconnect and key revocation accept already absent resources', async () => {
  const removed: string[] = [];
  await withWhatsAppEnvironment({ ZERNIO_API_KEY: 'master' }, () => withWhatsAppTransport(async (input, init) => {
    assert.equal(init?.method, 'DELETE');
    removed.push(new URL(input).pathname);
    return json({ error: 'absent' }, 404);
  }, async () => { await deleteAccount('account-a'); await revokeKey('key-a'); }));
  assert.deepEqual(removed, ['/api/v1/accounts/account-a', '/api/v1/api-keys/key-a']);
});
