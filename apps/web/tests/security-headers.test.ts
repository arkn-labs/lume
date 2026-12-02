import assert from 'node:assert/strict';
import test from 'node:test';
import { withSecurityHeaders } from '../src/lib/security-headers';

test('security headers: immutable responses such as redirects are copied, not left bare', () => {
  const response = withSecurityHeaders(Response.redirect('https://justisia.com.br/sign-in', 307));
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), 'https://justisia.com.br/sign-in');
  assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN');
});
