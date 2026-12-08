import assert from 'node:assert/strict';
import test from 'node:test';
import { accessPath, SIGN_IN_PATH } from '../src/lib/access-paths';

test('access paths: dedicated /sign-in and /sign-up routes carry invitations and claims cleanly', () => {
  const token = 'a'.repeat(43);
  assert.equal(SIGN_IN_PATH, '/sign-in');
  assert.equal(accessPath('criar'), '/sign-up');
  assert.equal(accessPath('criar', { invite: token }), `/sign-up?invite=${token}`);
  assert.equal(accessPath('entrar', { messageClaim: 'x y', acesso: 'criar', empty: '', twice: ['a', 'b'], missing: undefined }), '/sign-in?messageClaim=x+y');
  assert.equal(accessPath('entrar', { returnTo: '/app/notifications' }), '/sign-in?returnTo=%2Fapp%2Fnotifications');
});
