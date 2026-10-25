import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withWhatsAppEnvironment } from '../src/lib/whatsapp/environment';
import { isWhatsAppEnabled } from '../src/lib/whatsapp/rollout';
import { withWhatsAppTransport } from '../src/lib/whatsapp/transport';

const restEnvironment = { CLOUDFLARE_ACCOUNT_ID: 'account', FLAGSHIP_APP_ID: 'app', FLAGSHIP_EVALUATE_TOKEN: 'evaluation-secret' };

test('Flagship caps REST and binding evaluation at 1500ms', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let aborted = false;
  const rest = withWhatsAppEnvironment(restEnvironment, () => withWhatsAppTransport(async (_input, init) => {
    init?.signal?.addEventListener('abort', () => { aborted = true; });
    return new Promise<Response>(() => undefined);
  }, () => isWhatsAppEnabled('office')));
  const binding = withWhatsAppEnvironment({ FLAGS: {
    async getBooleanValue() { return new Promise<boolean>(() => undefined); },
  } }, () => isWhatsAppEnabled('office'));
  t.mock.timers.tick(1501);
  assert.deepEqual(await Promise.all([rest, binding]), [false, false]);
  assert.equal(aborted, true);
});
