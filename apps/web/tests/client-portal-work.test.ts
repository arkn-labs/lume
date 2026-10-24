import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { authStore } from '../src/lib/database';
import { createAuth } from '../src/lib/auth-core';
import { withClientRegistration } from '../src/lib/client-portal/registration';
import { acceptPortalInvitation, portalInvitation } from '../src/lib/client-portal/invitations';
import * as portal from '../src/lib/client-portal/service';
import * as signatures from '../src/lib/client-portal/signatures';
import * as tasks from '../src/lib/client-portal/tasks';
import * as messages from '../src/lib/client-portal/messages';
import { portalWork, clientWork } from '../src/lib/client-portal/work';
import { deliverInvitation } from '../src/lib/client-portal/notify';
import { SIGNATURE_ACCEPTANCE_TEXT } from '../src/lib/client-portal/work-contracts';
import * as agenda from '../src/lib/application/agenda-service';
import { findOfficeForUser } from '../src/lib/offices';
import { createUploadRef } from '../src/lib/application/uploads-service';
import { createVaultDocument } from '../src/lib/vault';
import { personPolicy } from '../src/lib/content-policy';
import { withPersonalChatEnvironment } from '../src/lib/personal-chat/environment';
import { withPersonalEmailTransport } from '../src/lib/personal-chat/email-transport';
import type { WorkspaceContext } from '../src/lib/application/context';
import type { AuditRequest } from '../src/lib/office-audit/request';
import { LEGAL_VERSION } from '../src/lib/legal-version';

const origin = 'http://localhost:3000', password = 'Senha-segura-2026!';
const mailEnv = { CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), CLOUDFLARE_EMAIL_API_TOKEN: 'test-email-token', TISES_MESSAGES_FROM: 'mensagens@lume.test' };
const facts: AuditRequest = { ipAddress: '203.0.113.9', region: null, userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36', deviceId: null, requestId: null };
const signed = { fullName: 'Maria da Silva Souza', accept: true };

/** The office and the portal are two Better Auth instances over the same accounts, as in production. */
async function world() {
  const settings = { secret: randomBytes(48).toString('base64url'), baseURL: origin, idleSeconds: 3600, ipHeaders: ['x-forwarded-for'] };
  const store = await authStore();
  const realms = { office: { auth: createAuth(store, testDb, settings), base: '/api/auth' }, portal: { auth: createAuth(store, testDb, { ...settings, realm: 'portal' }), base: '/api/portal-auth' } };
  const randomIp = () => `10.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;
  async function session(realm: keyof typeof realms, response: Response, ip: string) {
    const { auth, base } = realms[realm];
    const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join(';');
    const current = await (await auth.handler(new Request(`${origin}${base}/get-session`, { headers: { cookie, 'x-forwarded-for': ip } }))).json();
    return { cookie, context: { userId: current.user.id as string, sessionId: current.session.id as string } };
  }
  async function signup(email: string, realm: keyof typeof realms = 'office') {
    const { auth, base } = realms[realm], ip = randomIp();
    const response = await auth.handler(new Request(`${origin}${base}/sign-up/email`, { method: 'POST', headers: { origin, 'x-forwarded-for': ip, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Pessoa de teste', email, password, officeName: 'Escritório de teste', acceptedLegalVersion: LEGAL_VERSION }) }));
    assert.equal(response.status, 200, await response.clone().text());
    const { user } = await response.json();
    return { user, ...await session(realm, response, ip) };
  }
  async function portalSignIn(email: string) {
    const ip = randomIp();
    const response = await realms.portal.auth.handler(new Request(`${origin}/api/portal-auth/sign-in/email`, { method: 'POST', headers: { origin, 'x-forwarded-for': ip, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) }));
    assert.equal(response.status, 200, await response.clone().text());
    return session('portal', response, ip);
  }
  /** An office with its lawyer. */
  async function office() {
    const attorney = await signup(`${randomUUID()}@office.test`);
    const found = await findOfficeForUser(testDb, attorney.user.id); assert.ok(found);
    return { attorney, context: { ...attorney.context, officeId: found.officeId } satisfies WorkspaceContext };
  }
  /** A client of that office who was invited, chose a password and entered. */
  async function enroll(owner: Awaited<ReturnType<typeof office>>, name = 'Cliente Maria') {
    const email = `${randomUUID()}@client.test`;
    const { client: { id: clientId } } = await agenda.createClient(owner.context, { name, email, stage: 'active' });
    const invited = await portal.invitePortal(owner.context, { clientId, email, version: 0 });
    const token = invited.invitationPath.split('/').at(-1)!;
    const account = await withClientRegistration(token, () => signup(email, 'portal'));
    assert.ok(invited.access);
    return { clientId, email, accessId: invited.access.id, token, client: account.context, account };
  }
  return { realms, signup, portalSignIn, office, enroll };
}
async function pdf(name = 'contrato.pdf') { const doc = await PDFDocument.create(); doc.addPage(); doc.setTitle(randomUUID()); return new File([new Uint8Array(await doc.save())], name, { type: 'application/pdf' }); }
const sha256 = async (file: File) => createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex');
const accepted = (to: string) => Response.json({ success: true, result: { delivered: [], queued: [to], permanent_bounces: [], message_id: 'provider-message' } });

test('the invitation goes by e-mail, the client chooses the password from the link and the office sees the access come alive', async () => {
  const w = await world(), o = await w.office();
  const email = `${randomUUID()}@client.test`;
  const { client: { id: clientId } } = await agenda.createClient(o.context, { name: 'Cliente Maria', email, stage: 'active' });
  const invited = await portal.invitePortal(o.context, { clientId, email, version: 0 });
  assert.equal(invited.access?.state, 'invited');
  // Without a mail setup the lawyer is told, and keeps the link.
  assert.equal(await deliverInvitation(o.context.officeId, clientId, invited.invitationPath), 'not_configured');
  assert.equal((await portal.managePortal(o.context, clientId)).access?.inviteDelivery, 'not_configured');
  // A renewal gives a new link and the old one stops working at once.
  const renewed = await portal.resendPortalInvite(o.context, { clientId, version: invited.access!.version });
  assert.notEqual(renewed.invitationPath, invited.invitationPath);
  await assert.rejects(portalInvitation(testDb, invited.invitationPath.split('/').at(-1)!), { code: 'NOT_FOUND' });
  const sent: { to: string; text: string }[] = [];
  const delivery = await withPersonalChatEnvironment(mailEnv, () => withPersonalEmailTransport(async (_url, init) => {
    const payload = JSON.parse(String(init.body)); sent.push(payload); return accepted(payload.to);
  }, () => deliverInvitation(o.context.officeId, clientId, renewed.invitationPath)));
  assert.equal(delivery, 'sent');
  const token = renewed.invitationPath.split('/').at(-1)!;
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, email);
  assert.ok(sent[0].text.includes(`/client/invite/${token}`));
  const waiting = (await portal.managePortal(o.context, clientId)).access!;
  assert.equal(waiting.inviteDelivery, 'sent'); assert.ok(waiting.inviteSentAt); assert.equal(waiting.lastAccessAt, null);
  // The client chooses the password on the invitation: the account exists only from here.
  const account = await withClientRegistration(token, () => w.signup(email, 'portal'));
  const active = (await portal.managePortal(o.context, clientId)).access!;
  assert.equal(active.state, 'active'); assert.ok(active.acceptedAt); assert.ok(active.lastAccessAt);
  const events = await testDb.prepare("SELECT intended_recipients_json FROM notification_event WHERE office_id=? AND event_type='portal.access.activated'").all<{ intended_recipients_json: string }>(o.context.officeId);
  assert.equal(events.length, 1); assert.deepEqual(JSON.parse(events[0].intended_recipients_json), [o.context.userId]);
  // The next entry is a sign-in with that password, and it moves the last access.
  await testDb.prepare('UPDATE client_portal_access SET last_access_at=NULL WHERE office_id=? AND client_id=?').run(o.context.officeId, clientId);
  await w.portalSignIn(email);
  assert.ok((await portal.managePortal(o.context, clientId)).access!.lastAccessAt);
  assert.equal((await portal.portalChoices(account.context)).accesses.length, 1);
  // A renewal of an invitation already accepted is refused: only a pending invitation is resent.
  await assert.rejects(portal.resendPortalInvite(o.context, { clientId, version: active.version }), { code: 'CONFLICT' });
});

test('disabling the access ends every portal session at once, leaves the office session, and reactivating needs a new invitation', async () => {
  const w = await world(), o = await w.office(), c = await w.enroll(o);
  const second = await w.portalSignIn(c.email);
  assert.equal((await portal.portalChoices(c.client)).accesses.length, 1);
  assert.equal((await portal.portalChoices(second.context)).accesses.length, 1);
  const version = (await portal.managePortal(o.context, c.clientId)).access!.version;
  const revoked = await portal.revokePortal(o.context, { clientId: c.clientId, version });
  assert.equal(revoked.access?.state, 'revoked');
  assert.equal((await testDb.prepare("SELECT count(*)::int AS total FROM session WHERE \"userId\"=? AND realm='portal'").get<{ total: number }>(c.client.userId))?.total, 0);
  for (const context of [c.client, second.context]) await assert.rejects(portal.portalChoices(context), { code: 'UNAUTHENTICATED' });
  assert.equal(await (await w.realms.portal.auth.handler(new Request(`${origin}/api/portal-auth/get-session`, { headers: { cookie: second.cookie } }))).json(), null);
  assert.ok(await testDb.prepare("SELECT 1 FROM session WHERE id=? AND realm='office'").get(o.context.sessionId));
  // The password still works, but there is nothing to open, and the office cannot write to a disabled client.
  const back = await w.portalSignIn(c.email);
  assert.deepEqual((await portal.portalChoices(back.context)).accesses, []);
  await assert.rejects(messages.sendOfficeMessage(o.context, { clientId: c.clientId, body: 'Olá', idempotencyKey: randomUUID() }), { code: 'CONFLICT' });
  await assert.rejects(clientWork(back.context, c.accessId), { code: 'NOT_FOUND' });
  // Reactivating is a new invitation that the same account accepts by signing in.
  const again = await portal.invitePortal(o.context, { clientId: c.clientId, email: c.email, version: revoked.access!.version });
  await acceptPortalInvitation(testDb, again.invitationPath.split('/').at(-1)!, c.account.user, { id: back.context.sessionId });
  assert.equal((await portal.portalChoices(back.context)).accesses.length, 1);
});

test('a portal session is no office session and an office session is no portal session', async () => {
  const w = await world(), o = await w.office(), c = await w.enroll(o);
  await assert.rejects(portal.managePortal({ ...c.client, officeId: o.context.officeId }, c.clientId), { code: 'UNAUTHENTICATED' });
  await assert.rejects(tasks.createTask({ ...c.client, officeId: o.context.officeId }, { clientId: c.clientId, title: 'Pendência', idempotencyKey: randomUUID() }), { code: 'UNAUTHENTICATED' });
  await assert.rejects(portal.portalChoices({ userId: o.context.userId, sessionId: o.context.sessionId! }), { code: 'UNAUTHENTICATED' });
  await assert.rejects(clientWork({ userId: o.context.userId, sessionId: o.context.sessionId! }, c.accessId), { code: 'UNAUTHENTICATED' });
});

test('one client never reaches another: not in the same office, not in another office', async () => {
  const w = await world(), a = await w.office(), b = await w.office();
  const c1 = await w.enroll(a, 'Cliente Um'), c2 = await w.enroll(a, 'Cliente Dois'), c3 = await w.enroll(b, 'Cliente Três');
  const file = await portal.publishPortalFile(a.context, c1.clientId, await pdf(), randomUUID());
  const request = await signatures.requestSignature(a.context, { clientId: c1.clientId, fileId: file.id, title: 'Contrato do Um', idempotencyKey: randomUUID() });
  const task = await tasks.createTask(a.context, { clientId: c1.clientId, title: 'Enviar RG', wantsFile: true, idempotencyKey: randomUUID() });
  await messages.sendClientMessage(c1.client, c1.accessId, { body: 'Mensagem privada do Um', idempotencyKey: randomUUID() });
  await messages.sendOfficeMessage(a.context, { clientId: c1.clientId, body: 'Resposta ao Um', idempotencyKey: randomUUID() });

  for (const other of [c2, c3]) {
    // What each client sees is only their own.
    assert.deepEqual(await signatures.clientSignatures(other.client, other.accessId), []);
    assert.deepEqual(await tasks.clientTasks(other.client, other.accessId), []);
    assert.deepEqual((await messages.clientThread(other.client, other.accessId)).messages, []);
    // The id of someone else's access, request, task or file is not authorization.
    await assert.rejects(signatures.clientSignatures(other.client, c1.accessId), { code: 'NOT_FOUND' });
    await assert.rejects(tasks.clientTasks(other.client, c1.accessId), { code: 'NOT_FOUND' });
    await assert.rejects(messages.clientThread(other.client, c1.accessId), { code: 'NOT_FOUND' });
    await assert.rejects(messages.markClientRead(other.client, c1.accessId), { code: 'NOT_FOUND' });
    await assert.rejects(messages.sendClientMessage(other.client, c1.accessId, { body: 'Intruso', idempotencyKey: randomUUID() }), { code: 'NOT_FOUND' });
    await assert.rejects(signatures.signPortalDocument(other.client, c1.accessId, request.id, signed, facts), { code: 'NOT_FOUND' });
    await assert.rejects(signatures.signPortalDocument(other.client, other.accessId, request.id, signed, facts), { code: 'NOT_FOUND' });
    await assert.rejects(tasks.completeTask(other.client, c1.accessId, { taskId: task.id }), { code: 'NOT_FOUND' });
    await assert.rejects(tasks.completeTask(other.client, other.accessId, { taskId: task.id }), { code: 'NOT_FOUND' });
    await assert.rejects(portal.uploadClientFile(other.client, other.accessId, await pdf('rg.pdf'), randomUUID(), null, task.id), { code: 'NOT_FOUND' });
    await assert.rejects(portal.downloadClientFile(other.client, other.accessId, file.id), { code: 'NOT_FOUND' });
  }
  // Another office reaches nothing of this one by client id.
  const foreign = { clientId: c1.clientId };
  await assert.rejects(signatures.requestSignature(b.context, { ...foreign, fileId: file.id, title: 'Roubo', idempotencyKey: randomUUID() }), { code: 'NOT_FOUND' });
  await assert.rejects(signatures.cancelSignature(b.context, { ...foreign, requestId: request.id }), { code: 'NOT_FOUND' });
  await assert.rejects(tasks.createTask(b.context, { ...foreign, title: 'Pendência alheia', idempotencyKey: randomUUID() }), { code: 'NOT_FOUND' });
  await assert.rejects(tasks.cancelTask(b.context, { ...foreign, taskId: task.id, version: 1 }), { code: 'NOT_FOUND' });
  await assert.rejects(messages.sendOfficeMessage(b.context, { ...foreign, body: 'Alheia', idempotencyKey: randomUUID() }), { code: 'NOT_FOUND' });
  await assert.rejects(messages.officeThread(b.context, c1.clientId), { code: 'NOT_FOUND' });
  await assert.rejects(messages.markOfficeRead(b.context, c1.clientId), { code: 'NOT_FOUND' });
  await assert.rejects(portalWork(b.context, c1.clientId), { code: 'NOT_FOUND' });
  // Inside the office, a client's thread, tasks and signatures are that client's only.
  assert.deepEqual((await messages.officeThread(a.context, c2.clientId)).messages, []);
  assert.equal((await portalWork(a.context, c2.clientId)).signatures.length, 0);
  assert.equal((await portalWork(a.context, c2.clientId)).tasks.length, 0);
  const own = await messages.officeThread(a.context, c1.clientId);
  assert.deepEqual(own.messages.map(message => [message.from, message.body]), [['client', 'Mensagem privada do Um'], ['office', 'Resposta ao Um']]);
  // The database refuses a record that mixes two clients, whatever the code does.
  // Cancelled, so the open-request index of that file does not answer before the foreign key.
  await assert.rejects(testDb.prepare(`INSERT INTO portal_signature_request(id,office_id,client_id,file_id,title,document_sha256,requested_by,idempotency_key,state,cancelled_at) VALUES(?,?,?,?,?,?,?,?,'cancelled',clock_timestamp())`)
    .run(randomUUID(), a.context.officeId, c2.clientId, file.id, 'Misto', 'a'.repeat(64), a.context.userId, randomUUID()), { code: '23503' });
  await assert.rejects(testDb.prepare(`INSERT INTO portal_message(id,office_id,client_id,sender_kind,sender_user_id,body,idempotency_key) VALUES(?,?,?,'client',?,'x',?)`)
    .run(randomUUID(), b.context.officeId, c1.clientId, c1.client.userId, randomUUID()), { code: '23503' });
});

test('a signature records who, when, from where and the hash of the document, is final, and needs the document to be opened first', async () => {
  const w = await world(), o = await w.office(), c = await w.enroll(o), other = await w.enroll(o, 'Outra Cliente');
  const document = await pdf();
  const published = await portal.publishPortalFile(o.context, c.clientId, document, randomUUID());
  const key = randomUUID();
  const request = await signatures.requestSignature(o.context, { clientId: c.clientId, fileId: published.id, title: 'Procuração', message: 'Assine, por favor.', idempotencyKey: key });
  assert.deepEqual(await signatures.requestSignature(o.context, { clientId: c.clientId, fileId: published.id, title: 'Procuração', message: 'Assine, por favor.', idempotencyKey: key }), request);
  await assert.rejects(signatures.requestSignature(o.context, { clientId: c.clientId, fileId: published.id, title: 'Outra', idempotencyKey: randomUUID() }), { code: 'CONFLICT' });
  const listed = await signatures.clientSignatures(c.client, c.accessId);
  assert.equal(listed.length, 1); assert.equal(listed[0].state, 'pending'); assert.equal(listed[0].firstViewedAt, null);
  assert.equal(JSON.stringify(listed).includes('203.0.113.9'), false);
  // Not before the client has the bytes in hand, and not with a name that is not a full name or without the agreement.
  await assert.rejects(signatures.signPortalDocument(c.client, c.accessId, request.id, signed, facts), { code: 'CONFLICT' });
  await portal.downloadClientFile(c.client, c.accessId, published.id);
  assert.ok((await signatures.clientSignatures(c.client, c.accessId))[0].firstViewedAt);
  await assert.rejects(signatures.signPortalDocument(c.client, c.accessId, request.id, { fullName: 'Maria', accept: true }, facts), /nome completo/);
  await assert.rejects(signatures.signPortalDocument(c.client, c.accessId, request.id, { fullName: 'Maria da Silva', accept: false }, facts), /li e concordo|Marque/i);
  // A document that no longer matches what was asked for is not signed.
  const real = (await testDb.prepare('SELECT document_sha256 FROM portal_signature_request WHERE id=?').get<{ document_sha256: string }>(request.id))!.document_sha256;
  await testDb.prepare('UPDATE portal_signature_request SET document_sha256=? WHERE id=?').run('b'.repeat(64), request.id);
  await assert.rejects(signatures.signPortalDocument(c.client, c.accessId, request.id, signed, facts), { code: 'CONFLICT' });
  await testDb.prepare('UPDATE portal_signature_request SET document_sha256=? WHERE id=?').run(real, request.id);

  const receipt = await signatures.signPortalDocument(c.client, c.accessId, request.id, signed, facts);
  assert.equal(receipt.documentSha256, await sha256(document));
  const row = (await testDb.prepare('SELECT * FROM portal_signature_request WHERE id=?').get<Record<string, unknown>>(request.id))!;
  assert.equal(row.state, 'signed'); assert.ok(row.signed_at);
  assert.equal(row.signer_user_id, c.client.userId); assert.equal(row.signer_access_id, c.accessId); assert.equal(row.signer_email, c.email);
  assert.equal(row.signer_name, signed.fullName); assert.equal(row.signer_ip, facts.ipAddress); assert.equal(row.signer_user_agent, facts.userAgent);
  assert.equal(row.signed_sha256, await sha256(document)); assert.equal(row.acceptance_text, SIGNATURE_ACCEPTANCE_TEXT);
  // The lawyer sees the record, the office is told and the trail has the client as the actor.
  const seen = (await portalWork(o.context, c.clientId)).signatures[0];
  assert.equal(seen.state, 'signed'); assert.equal(seen.signerName, signed.fullName); assert.equal(seen.signerIp, facts.ipAddress); assert.equal(seen.documentSha256, await sha256(document));
  assert.equal((await testDb.prepare("SELECT count(*)::int AS total FROM notification_event WHERE office_id=? AND event_type='portal.document.signed'").get<{ total: number }>(o.context.officeId))?.total, 1);
  const audit = await testDb.prepare("SELECT actor_kind,actor_user_id,ip_address FROM office_audit_event WHERE office_id=? AND action='portal.document_signed'").all<{ actor_kind: string; actor_user_id: string; ip_address: string }>(o.context.officeId);
  assert.deepEqual(audit, [{ actor_kind: 'client', actor_user_id: c.client.userId, ip_address: facts.ipAddress }]);
  // Final: no second signature, no edit, no cancel, and the signed file stays in the portal.
  await assert.rejects(signatures.signPortalDocument(c.client, c.accessId, request.id, signed, facts), { code: 'CONFLICT' });
  await assert.rejects(testDb.prepare("UPDATE portal_signature_request SET signer_name='Outra Pessoa' WHERE id=?").run(request.id), /não pode ser alterada/);
  await assert.rejects(signatures.cancelSignature(o.context, { clientId: c.clientId, requestId: request.id }), { code: 'CONFLICT' });
  await assert.rejects(portal.removePortalFile(o.context, c.clientId, published.id), { code: 'CONFLICT' });
  assert.equal((await portal.downloadClientFile(c.client, c.accessId, published.id)).mimeType, 'application/pdf');
  // The other client of the office sees nothing of it.
  assert.deepEqual(await signatures.clientSignatures(other.client, other.accessId), []);
});

test('a pending request goes away with its file or on cancel, and a Cofre document can be sent for signature in one step', async () => {
  const w = await world(), o = await w.office(), c = await w.enroll(o);
  const file = await portal.publishPortalFile(o.context, c.clientId, await pdf('minuta.pdf'), randomUUID());
  const request = await signatures.requestSignature(o.context, { clientId: c.clientId, fileId: file.id, title: 'Minuta', idempotencyKey: randomUUID() });
  await portal.removePortalFile(o.context, c.clientId, file.id);
  assert.equal((await testDb.prepare('SELECT state FROM portal_signature_request WHERE id=?').get<{ state: string }>(request.id))?.state, 'cancelled');
  assert.deepEqual(await signatures.clientSignatures(c.client, c.accessId), []);
  await assert.rejects(signatures.signPortalDocument(c.client, c.accessId, request.id, signed, facts), { code: 'CONFLICT' });

  const boleto = await createVaultDocument(o.context, await createUploadRef(o.context, await pdf('termo.pdf')), { scope: 'library', policy: personPolicy('', '') });
  assert.ok((await portalWork(o.context, c.clientId)).vaultDocuments.some(item => item.id === boleto.id));
  const key = randomUUID();
  const sent = await signatures.sendForSignature(o.context, { clientId: c.clientId, title: 'Termo', idempotencyKey: key, source: { kind: 'vault', documentId: boleto.id } });
  assert.deepEqual(await signatures.sendForSignature(o.context, { clientId: c.clientId, title: 'Termo', idempotencyKey: key, source: { kind: 'vault', documentId: boleto.id } }), sent);
  const pending = await signatures.clientSignatures(c.client, c.accessId);
  assert.deepEqual(pending.map(item => [item.id, item.state, item.title]), [[sent.id, 'pending', 'Termo']]);
  await signatures.cancelSignature(o.context, { clientId: c.clientId, requestId: sent.id });
  assert.deepEqual(await signatures.clientSignatures(c.client, c.accessId), []);
  // A signature cannot be asked for a client who has no access to the portal.
  const bare = (await agenda.createClient(o.context, { name: 'Sem acesso', stage: 'active' })).client.id;
  const bareFile = await portal.publishPortalFile(o.context, bare, await pdf('sem-acesso.pdf'), randomUUID());
  await assert.rejects(signatures.requestSignature(o.context, { clientId: bare, fileId: bareFile.id, title: 'Sem acesso', idempotencyKey: randomUUID() }), { code: 'CONFLICT' });
});

test('tasks: the client marks them done with files attached, the office sees the state and can reopen or cancel', async () => {
  const w = await world(), o = await w.office(), c = await w.enroll(o);
  const key = randomUUID();
  const task = await tasks.createTask(o.context, { clientId: c.clientId, title: 'Enviar RG', description: 'Frente e verso', dueOn: '2020-01-01', wantsFile: true, idempotencyKey: key });
  assert.deepEqual(await tasks.createTask(o.context, { clientId: c.clientId, title: 'Enviar RG', description: 'Frente e verso', dueOn: '2020-01-01', wantsFile: true, idempotencyKey: key }), task);
  await assert.rejects(tasks.createTask(o.context, { clientId: c.clientId, title: 'Outra coisa', idempotencyKey: key }), { code: 'CONFLICT' });
  const listed = await tasks.clientTasks(c.client, c.accessId);
  assert.equal(listed.length, 1); assert.equal(listed[0].overdue, true); assert.equal(listed[0].state, 'open');
  // It asked for a file: not done until one is attached.
  await assert.rejects(tasks.completeTask(c.client, c.accessId, { taskId: task.id }), { code: 'CONFLICT' });
  const attachment = await portal.uploadClientFile(c.client, c.accessId, await pdf('rg.pdf'), randomUUID(), null, task.id);
  assert.deepEqual((await tasks.clientTasks(c.client, c.accessId))[0].files.map(file => file.id), [attachment.id]);
  assert.equal((await portal.downloadManagedFile(o.context, c.clientId, attachment.id)).mimeType, 'application/pdf');
  assert.deepEqual(await tasks.completeTask(c.client, c.accessId, { taskId: task.id }, facts), { state: 'done' });
  assert.equal((await testDb.prepare("SELECT count(*)::int AS total FROM notification_event WHERE office_id=? AND event_type='portal.task.completed'").get<{ total: number }>(o.context.officeId))?.total, 1);
  assert.equal((await testDb.prepare("SELECT count(*)::int AS total FROM office_audit_event WHERE office_id=? AND action='portal.task_completed' AND actor_kind='client'").get<{ total: number }>(o.context.officeId))?.total, 1);
  // A done task takes no more files; the office sees it done with the attachment and can reopen it.
  await assert.rejects(portal.uploadClientFile(c.client, c.accessId, await pdf('rg2.pdf'), randomUUID(), null, task.id), { code: 'NOT_FOUND' });
  let seen = (await portalWork(o.context, c.clientId)).tasks[0];
  assert.equal(seen.state, 'done'); assert.equal(seen.files.length, 1); assert.ok(seen.doneAt);
  await tasks.reopenTask(o.context, { clientId: c.clientId, taskId: task.id, version: seen.version });
  seen = (await portalWork(o.context, c.clientId)).tasks[0];
  assert.equal(seen.state, 'open'); assert.equal(seen.doneAt, null);
  // A stale version is refused, then the office cancels and the client no longer sees it.
  await assert.rejects(tasks.cancelTask(o.context, { clientId: c.clientId, taskId: task.id, version: seen.version + 1 }), { code: 'CONFLICT' });
  await tasks.cancelTask(o.context, { clientId: c.clientId, taskId: task.id, version: seen.version });
  assert.deepEqual(await tasks.clientTasks(c.client, c.accessId), []);
  await assert.rejects(tasks.completeTask(c.client, c.accessId, { taskId: task.id }), { code: 'NOT_FOUND' });
  assert.equal((await clientWork(c.client, c.accessId)).tasks.length, 0);
});

test('messages: both sides write and read their own thread, unread counts follow, a repeated key sends once', async () => {
  const w = await world(), o = await w.office(), c = await w.enroll(o);
  const key = randomUUID();
  const first = await messages.sendOfficeMessage(o.context, { clientId: c.clientId, body: 'Bom dia, Maria.', idempotencyKey: key });
  assert.equal(first.created, true);
  const again = await messages.sendOfficeMessage(o.context, { clientId: c.clientId, body: 'Bom dia, Maria.', idempotencyKey: key });
  assert.deepEqual(again, { id: first.id, created: false });
  await assert.rejects(messages.sendOfficeMessage(o.context, { clientId: c.clientId, body: 'Outro texto', idempotencyKey: key }), { code: 'CONFLICT' });
  assert.equal((await clientWork(c.client, c.accessId)).unreadMessages, 1);
  const thread = await messages.clientThread(c.client, c.accessId);
  assert.equal(thread.unread, 1); assert.deepEqual(thread.messages.map(message => [message.from, message.body]), [['office', 'Bom dia, Maria.']]);
  await messages.markClientRead(c.client, c.accessId);
  assert.equal((await messages.clientThread(c.client, c.accessId)).unread, 0);
  await messages.sendClientMessage(c.client, c.accessId, { body: 'Bom dia, doutora.', idempotencyKey: randomUUID() });
  assert.equal((await portalWork(o.context, c.clientId)).messages.unread, 1);
  assert.equal((await messages.officeThread(o.context, c.clientId)).unread, 1);
  await messages.markOfficeRead(o.context, c.clientId);
  assert.deepEqual((await portalWork(o.context, c.clientId)).messages, { unread: 0, total: 2 });
  assert.equal((await testDb.prepare("SELECT count(*)::int AS total FROM notification_event WHERE office_id=? AND event_type='portal.message.received'").get<{ total: number }>(o.context.officeId))?.total, 1);
  // A message needs text.
  await assert.rejects(messages.sendClientMessage(c.client, c.accessId, { body: '   ', idempotencyKey: randomUUID() }), /Escreva a mensagem/);
});
