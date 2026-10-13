import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { calcCall, CalcFieldError } from '../src/components/calc/client';

const schema = z.object({ totalCents: z.number().int() });

test('Calc client localizes failed responses with unreadable JSON', async t => {
  for (const body of ['<html>Bad Gateway</html>', '']) {
    t.mock.method(globalThis, 'fetch', async () => new Response(body, { status: 502 }));
    await assert.rejects(calcCall('calculate', {}, schema), error => {
      assert.ok(error instanceof CalcFieldError);
      assert.equal(error.message, 'Não foi possível concluir o cálculo.');
      assert.deepEqual(error.fields, {});
      return true;
    });
  }
});

test('Calc client preserves parsed field errors and the fallback for unknown bodies', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'Confira os campos.', fields: { amountCents: 'Informe o valor.' } }, { status: 400 }));
  await assert.rejects(calcCall('calculate', {}, schema), error => {
    assert.ok(error instanceof CalcFieldError);
    assert.equal(error.message, 'Confira os campos.');
    assert.deepEqual(error.fields, { amountCents: 'Informe o valor.' });
    return true;
  });
  t.mock.method(globalThis, 'fetch', async () => Response.json({ message: 'Unknown error' }, { status: 500 }));
  await assert.rejects(calcCall('calculate', {}, schema), { message: 'Não foi possível concluir o cálculo.', fields: {} });
});

test('Calc client still validates successful responses and propagates successful-response parser failures', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ totalCents: 110000 }));
  assert.deepEqual(await calcCall('calculate', {}, schema), { totalCents: 110000 });
  t.mock.method(globalThis, 'fetch', async () => Response.json({ totalCents: '110000' }));
  await assert.rejects(calcCall('calculate', {}, schema), z.ZodError);
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>Invalid success body</html>'));
  await assert.rejects(calcCall('calculate', {}, schema), SyntaxError);
});
