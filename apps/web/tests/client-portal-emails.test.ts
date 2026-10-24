import test from 'node:test';
import assert from 'node:assert/strict';
import { INVITATION_DAYS, portalInviteEmail, portalNoticeEmail } from '../src/lib/client-portal/emails';
import { SIGNATURE_ACCEPTANCE_TEXT, createTaskInput, sendClientMessageInput, signDocumentInput } from '../src/lib/client-portal/work-contracts';
import { eventCopy } from '../src/lib/notifications/policy';

const url = 'https://lume.example/client/invite/' + 'a'.repeat(43);

test('the invitation sends a link to choose a password, never a password, and escapes what the office typed', () => {
  const mail = portalInviteEmail({ officeName: 'Silva & <Associados>', clientName: 'Maria "Cliente"', url });
  assert.ok(mail.text.includes(url) && mail.html.includes(url));
  assert.match(mail.text, /escolher a sua senha/);
  assert.match(mail.text, /nenhuma senha é enviada por e-mail/i);
  assert.match(mail.text, new RegExp(`vale por ${INVITATION_DAYS} dias`));
  assert.equal(mail.html.includes('<Associados>'), false);
  assert.ok(mail.html.includes('Silva &amp; &lt;Associados&gt;'));
  assert.equal(mail.html.includes('Maria "Cliente"'), false);
});

test('a name with a line break cannot forge a header of the invitation', () => {
  const mail = portalInviteEmail({ officeName: 'Escritório\r\nBcc: alguem@example.test', clientName: 'Maria', url });
  assert.equal(/[\r\n]/.test(mail.subject), false);
});

test('portal notices say that something waits, never what it is', () => {
  for (const kind of ['message', 'signature', 'task'] as const) {
    const mail = portalNoticeEmail({ kind, officeName: 'Silva Advogados', clientName: 'Maria', url: 'https://lume.example/client' });
    assert.ok(mail.text.includes('https://lume.example/client'));
    assert.match(mail.subject, /Silva Advogados/);
    assert.match(mail.text, /Não responda a este e-mail/);
  }
});

test('the signature needs a full name and an explicit agreement', () => {
  assert.deepEqual(signDocumentInput.parse({ fullName: '  Maria da Silva ', accept: true }), { fullName: 'Maria da Silva', accept: true });
  assert.equal(signDocumentInput.safeParse({ fullName: 'Maria', accept: true }).success, false);
  assert.equal(signDocumentInput.safeParse({ fullName: 'Ma', accept: true }).success, false);
  assert.equal(signDocumentInput.safeParse({ fullName: 'Maria da Silva', accept: false }).success, false);
  assert.equal(signDocumentInput.safeParse({ fullName: 'Maria da Silva' }).success, false);
  assert.match(SIGNATURE_ACCEPTANCE_TEXT, /^Li o documento e concordo/);
});

test('messages and tasks are bounded and trimmed', () => {
  const key = '3f7b8c9e-2a4d-4e6f-8a1b-0c2d4e6f8a1b';
  assert.equal(sendClientMessageInput.safeParse({ body: '   ', idempotencyKey: key }).success, false);
  assert.equal(sendClientMessageInput.safeParse({ body: 'a'.repeat(4001), idempotencyKey: key }).success, false);
  assert.equal(sendClientMessageInput.parse({ body: ' Olá ', idempotencyKey: key }).body, 'Olá');
  assert.equal(createTaskInput.safeParse({ clientId: 'c', title: 'Enviar RG', dueOn: '31/12/2026', idempotencyKey: key }).success, false);
  assert.equal(createTaskInput.parse({ clientId: 'c', title: 'Enviar RG', dueOn: '2026-12-31', idempotencyKey: key }).wantsFile, false);
});

test('notifications of the portal name the client and carry no content', () => {
  const signed = eventCopy('portal.document.signed', { clientName: 'Maria' }, 'user');
  assert.equal(signed.title, 'Documento assinado');
  assert.ok(signed.summary.includes('Maria'));
  assert.ok(eventCopy('portal.message.received', {}, 'user').summary.startsWith('Um cliente'));
  assert.ok(eventCopy('portal.task.completed', { clientName: 'Maria' }, 'user').summary.includes('pendência'));
  assert.ok(eventCopy('portal.access.activated', { clientName: 'Maria' }, 'user').summary.includes('criou a senha'));
});
