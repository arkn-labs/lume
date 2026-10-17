import assert from 'node:assert/strict';
import test from 'node:test';
import { accessPath, parseAccessMode, SIGN_IN_PATH } from '../src/lib/access-paths';

test('access paths: the landing opens the card in the asked mode', () => {
  assert.equal(SIGN_IN_PATH, '/?acesso=entrar');
  assert.equal(accessPath('criar'), '/?acesso=criar');
});

test('access paths: invitations and claims travel along; repeated, empty and mode parameters do not', () => {
  const token = 'a'.repeat(43);
  assert.equal(accessPath('criar', { invite: token }), `/?acesso=criar&invite=${token}`);
  assert.equal(accessPath('entrar', { messageClaim: 'x y', acesso: 'criar', empty: '', twice: ['a', 'b'], missing: undefined }), '/?acesso=entrar&messageClaim=x+y');
  assert.equal(accessPath('entrar', { returnTo: '/app/notifications' }), '/?acesso=entrar&returnTo=%2Fapp%2Fnotifications');
});

test('access paths: anything but "entrar" opens sign-up', () => {
  assert.equal(parseAccessMode('entrar'), 'entrar');
  for (const value of ['criar', undefined, '', ['entrar'], 'ENTRAR']) assert.equal(parseAccessMode(value), 'criar');
});
