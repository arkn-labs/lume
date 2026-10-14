import assert from 'node:assert/strict';
import test from 'node:test';
import { verificationEmail } from '../src/lib/auth-email';

const url = 'https://lume.software/api/auth/verify-email?token=example&callbackURL=%2Fapp';

test('the sign-up email identifies Lume and preserves the verification link and destination', () => {
  const message = verificationEmail({ url, changeEmail: false });
  assert.equal(message.subject, 'Confirme seu cadastro no Lume');
  assert.ok(message.text.includes(url));
  assert.ok(message.html.includes('href="https://lume.software/api/auth/verify-email?token=example&amp;callbackURL=%2Fapp"'));
  assert.ok(message.html.includes('Confirmar meu cadastro'));
  assert.ok(message.text.includes('válido por 24 horas'));
  assert.ok(message.text.includes('Se você não solicitou este cadastro'));
});

test('email changes explain that the old address remains valid until confirmation', () => {
  const message = verificationEmail({ url, changeEmail: true });
  assert.equal(message.subject, 'Confirme seu novo e-mail no Lume');
  assert.ok(message.text.includes('o e-mail anterior continua válido'));
  assert.ok(message.html.includes('Confirmar novo e-mail'));
});
