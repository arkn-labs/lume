import test from 'node:test';
import assert from 'node:assert/strict';
import { capabilities } from '../src/lib/capabilities/contracts';
import { writeCapabilities } from '../src/lib/capabilities/write-capabilities';

test('the browser list of writing capabilities matches the contracts', () => {
  const writes = Object.entries(capabilities as Record<string, { effect: string }>).filter(([, capability]) => capability.effect === 'write').map(([name]) => name).sort();
  assert.deepEqual([...writeCapabilities].sort(), writes);
});
