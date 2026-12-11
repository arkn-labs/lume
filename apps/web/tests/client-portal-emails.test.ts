import test from 'node:test';
import assert from 'node:assert/strict';
import {
  portalDeepLink,
  portalInviteEmail,
  portalNoticeEmail,
  portalOtpEmail,
} from '../src/lib/client-portal/emails';
import { safePortalNext } from '../src/lib/client-portal/safe-next';

test('portal notices say that something waits, never what it is, and link to the item', () => {
  const access = '6f1c2d3e-0000-4000-8000-000000000001';
  const item = '6f1c2d3e-0000-4000-8000-000000000002';
  const expected = {
    message: `?acesso=${access}&item=mensagens`,
    signature: `?acesso=${access}&item=assinatura%3A${item}`,
    task: `?acesso=${access}&item=pedido%3A${item}`,
    charge: `?acesso=${access}&item=cobranca%3A${item}`,
    file: `?acesso=${access}`,
    proposal: `?acesso=${access}&item=proposta%3A${item}`,
    'proposal-reply': `?acesso=${access}&item=proposta%3A${item}`,
  } as const;
  for (const kind of ['message', 'signature', 'task', 'file', 'charge', 'proposal', 'proposal-reply'] as const) {
    const url = portalDeepLink('https://lume.example', kind, { accessId: access, itemId: item });
    const mail = portalNoticeEmail({ kind, officeName: 'Silva Advogados', clientName: 'Maria', url });
    assert.equal(url, `https://lume.example/client${expected[kind]}`);
    assert.ok(mail.text.includes(url));
    assert.match(mail.subject, /Silva Advogados/);
    assert.match(mail.text, /Não responda a este e-mail/);
  }
  assert.equal(portalDeepLink('https://lume.example', 'task', { accessId: '../x', itemId: '../bad' }), 'https://lume.example/client');
});

test('portal OTP and invite e-mails render 6-digit code and passwordless-first guidance', () => {
  const otp = portalOtpEmail({ otp: '482910', origin: 'https://lume.example', minutes: 10 });
  assert.match(otp.subject, /482910/);
  assert.ok(otp.text.includes('482 910'));
  assert.ok(otp.html.includes('482 910'));
  assert.match(otp.text, /10 minutos/);

  const invite = portalInviteEmail({ officeName: 'Silva Advogados', clientName: 'Maria', url: 'https://lume.example/client/invite/tok' });
  assert.ok(invite.text.includes('https://lume.example/client/invite/tok'));
  assert.match(invite.text, /código enviado para este e-mail/i);
});

test('safePortalNext allows only explicit internal /client destinations and rejects open redirects or auth loops', () => {
  assert.equal(safePortalNext('/client'), '/client');
  assert.equal(safePortalNext('/client?section=signatures&item=abc_1'), '/client?section=signatures&item=abc_1');
  assert.equal(safePortalNext('/client/invite/abc'), '/client/invite/abc');

  for (const unsafe of [
    undefined,
    '',
    '/',
    '/office',
    '/client-evil',
    '//evil.example/client',
    'https://evil.example/client',
    '/client\\evil',
    '/client\n/evil',
    '/client/sign-in',
    '/client/sign-in?next=/client',
    '/client/recover-password',
    '/client/reset-password?token=123',
  ]) {
    assert.equal(safePortalNext(unsafe), undefined, `Expected unsafe next to be rejected: ${String(unsafe)}`);
  }
});
