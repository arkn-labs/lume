import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isTrustedOrigin, NATIVE_APP_ORIGIN } from '../src/lib/trusted-origins';

const patterns = ['https://lume.software'];

test('the native app origin is trusted exactly, and no other custom scheme', () => {
  assert.equal(isTrustedOrigin(NATIVE_APP_ORIGIN, patterns), true);
  for (const origin of ['lume://evil.example', 'LUME://', 'lume:', 'outro-app://', 'null', '']) {
    assert.equal(isTrustedOrigin(origin, patterns), false, origin);
  }
});

test('browser origins keep their exact match', () => {
  assert.equal(isTrustedOrigin('https://lume.software', patterns), true);
  assert.equal(isTrustedOrigin('https://evil-lume.software', patterns), false);
  assert.equal(isTrustedOrigin('https://lume.software/app', patterns), false);
});
