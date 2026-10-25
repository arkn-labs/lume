import assert from 'node:assert/strict';
import test from 'node:test';
import { verificationEmail } from '../src/lib/auth-email';

const url = 'https://lume.software/api/auth/verify-email?token=example&callbackURL=%2Fapp';

test('email changes explain that the old address remains valid until confirmation', () => {
  const message = verificationEmail({ url, changeEmail: true });
  assert.equal(message.subject, 'Confirme seu novo e-mail no Lume');
  assert.ok(message.text.includes('o e-mail anterior continua válido'));
  assert.ok(message.html.includes('Confirmar novo e-mail'));
});
