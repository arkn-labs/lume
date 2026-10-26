import './server-only-fixture';
import test from 'node:test';
import { register } from '../src/instrumentation';

test('Node production boots with a proxy header explicitly configured', async () => {
  const previous = { ...process.env };
  try {
    Object.assign(process.env, { NODE_ENV: 'production' });
    process.env.NEXT_RUNTIME = 'nodejs';
    delete process.env.K5_RUNTIME;
    process.env.K5_CLIENT_IP_HEADER = 'x-real-ip';
    await register();
  } finally { process.env = previous; }
});
