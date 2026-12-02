import assert from 'node:assert/strict';
import test from 'node:test';
import { emailChangeNotice, passwordResetEmail, verificationEmail } from '../src/lib/auth-email';

const url = 'https://justisia.com.br/api/auth/verify-email?token=example&callbackURL=%2Fapp';

test('email changes explain that the old address remains valid until confirmation', () => {
  const message = verificationEmail({ url, changeEmail: true });
  assert.equal(message.subject, 'Confirme seu novo e-mail na Justisia');
  assert.ok(message.text.includes('o e-mail anterior continua válido'));
  assert.ok(message.html.includes('Confirmar novo e-mail'));
});

test('every e-mail shares the frame: the ink logo from the site, and what the person typed is escaped', () => {
  const reset = passwordResetEmail({ url: 'https://justisia.com.br/reset?token=a&b=1' });
  assert.ok(reset.html.includes('https://justisia.com.br/brand/lume-logo-escuro.png'));
  assert.ok(reset.html.includes('https://justisia.com.br/reset?token=a&amp;b=1'));
  assert.ok(reset.text.includes('https://justisia.com.br/reset?token=a&b=1'));
  const notice = emailChangeNotice({ newEmail: '<b>ana</b>@exemplo.com', origin: 'https://justisia.com.br' });
  assert.ok(notice.html.includes('&lt;b&gt;ana&lt;/b&gt;@exemplo.com'));
  assert.ok(!notice.html.includes('<b>ana</b>'));
});
