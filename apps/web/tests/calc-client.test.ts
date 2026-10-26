import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { calcCall, CalcFieldError } from '../src/components/calc/client';

const schema = z.object({ totalCents: z.number().int() });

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
