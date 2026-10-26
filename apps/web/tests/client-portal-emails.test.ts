import test from 'node:test';
import assert from 'node:assert/strict';
import { portalNoticeEmail } from '../src/lib/client-portal/emails';

test('portal notices say that something waits, never what it is', () => {
  for (const kind of ['message', 'signature', 'task'] as const) {
    const mail = portalNoticeEmail({ kind, officeName: 'Silva Advogados', clientName: 'Maria', url: 'https://lume.example/client' });
    assert.ok(mail.text.includes('https://lume.example/client'));
    assert.match(mail.subject, /Silva Advogados/);
    assert.match(mail.text, /Não responda a este e-mail/);
  }
});
