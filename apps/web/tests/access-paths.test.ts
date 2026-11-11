import assert from 'node:assert/strict';
import test from 'node:test';
import { accessPath, returnPath } from '../src/lib/access-paths';

test('return path: only a page under /app on this site is a place to return to', () => {
  assert.equal(returnPath('/app/profile'), '/app/profile');
  assert.equal(returnPath('/app/documents/abc?tab=notes'), '/app/documents/abc?tab=notes');
  assert.equal(returnPath('/app/profile#profile-data'), '/app/profile');
  for (const value of [
    undefined, '', ['/app/profile'], '/', '/app', '/client', '/invite/x', 'app/profile',
    'https://evil.example/app/profile', '//evil.example/app/', '/\\evil.example/app/', '/app/\\evil.example',
    '/app/../client', '/app/%2e%2e/client', '/app/..%2Fclient/../../x', '/app/a%2Fb', '/app/a%5cb', ' /app/profile', '/app/pro file', '/app/profile\n',
    'javascript:alert(1)', `/app/${'a'.repeat(2000)}`,
  ]) assert.equal(returnPath(value), undefined, JSON.stringify(value));
  assert.equal(accessPath('entrar', { returnTo: returnPath('https://evil.example/') }), '/?acesso=entrar');
});

test('access paths: invitations and claims travel along; repeated, empty and mode parameters do not', () => {
  const token = 'a'.repeat(43);
  assert.equal(accessPath('criar', { invite: token }), `/?acesso=criar&invite=${token}`);
  assert.equal(accessPath('entrar', { messageClaim: 'x y', acesso: 'criar', empty: '', twice: ['a', 'b'], missing: undefined }), '/?acesso=entrar&messageClaim=x+y');
  assert.equal(accessPath('entrar', { returnTo: '/app/notifications' }), '/?acesso=entrar&returnTo=%2Fapp%2Fnotifications');
});
