import assert from 'node:assert/strict';
import test from 'node:test';
import { accessPath } from '../src/lib/access-paths';

test('access paths: invitations and claims travel along; repeated, empty and mode parameters do not', () => {
  const token = 'a'.repeat(43);
  assert.equal(accessPath('criar', { invite: token }), `/?acesso=criar&invite=${token}`);
  assert.equal(accessPath('entrar', { messageClaim: 'x y', acesso: 'criar', empty: '', twice: ['a', 'b'], missing: undefined }), '/?acesso=entrar&messageClaim=x+y');
  assert.equal(accessPath('entrar', { returnTo: '/app/notifications' }), '/?acesso=entrar&returnTo=%2Fapp%2Fnotifications');
});
