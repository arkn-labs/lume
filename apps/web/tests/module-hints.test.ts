import assert from 'node:assert/strict';
import test from 'node:test';
import { moduleHint } from '../src/components/shell/module-hints';

test('places outside the modules have no module hint', () => {
  assert.equal(moduleHint('extra'), undefined);
});
