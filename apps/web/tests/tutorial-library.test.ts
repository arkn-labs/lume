import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tutorialLibrary } from '../src/lib/tutorial-library';

test('platform administration tutorials follow session access', () => {
  assert.equal(tutorialLibrary({ platformAdmin: false }).some(module => module.id === 'administracao'), false);
  assert.equal(tutorialLibrary({ platformAdmin: true }).some(module => module.id === 'administracao'), true);
});
