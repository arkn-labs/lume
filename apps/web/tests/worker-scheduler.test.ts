import test from 'node:test';
import assert from 'node:assert/strict';
import { runWorkerQueues } from '../src/lib/worker-scheduler';

test('document processing runs independently and shutdown waits for in-flight verification', async () => {
  let release!: () => void, entered!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; }), ready = new Promise<void>(resolve => { entered = resolve; });
  let maintained = false, finished = false;
  const running = runWorkerQueues({
    processDocuments: async () => true,
    verifyDocuments: async () => { entered(); await gate; return true; },
    maintain: async () => { maintained = true; return true; },
    stopping: () => false, once: true, onError: error => { throw error; },
  }).then(() => { finished = true; });
  await ready; await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(maintained, true); assert.equal(finished, false);
  release(); await running; assert.equal(finished, true);
});
