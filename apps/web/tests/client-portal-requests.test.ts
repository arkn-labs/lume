import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { authStore } from '../src/lib/database';
import { createAuth } from '../src/lib/auth-core';
import { withClientRegistration } from '../src/lib/client-portal/registration';
import { acceptPortalInvitation } from '../src/lib/client-portal/invitations';
import * as portal from '../src/lib/client-portal/service';
import * as tasks from '../src/lib/client-portal/tasks';
import { savePortalFileToVault } from '../src/lib/client-portal/vault';
import { portalWork, clientWork } from '../src/lib/client-portal/work';
import * as agenda from '../src/lib/application/agenda-service';
import * as vaultService from '../src/lib/application/vault-service';
import { findOfficeForUser } from '../src/lib/offices';
import type { WorkspaceContext } from '../src/lib/application/context';
import { LEGAL_VERSION } from '../src/lib/legal-version';

/*
 * Front A4 of docs/plano-portal-cliente-e-assinatura.md: document requests with a checklist, the
 * lawyer's review, the link to a case, "Salvar no Cofre", the upload notice and a revocation that
 * ends one office's access without signing the person out of another office's portal.
 */

const origin = 'http://localhost:3000', password = 'Senha-segura-2026!';

async function world() {
  const settings = { secret: randomBytes(48).toString('base64url'), baseURL: origin, idleSeconds: 3600, ipHeaders: ['x-forwarded-for'] };
  const store = await authStore();
  const realms = { office: { auth: createAuth(store, testDb, settings), base: '/api/auth' }, portal: { auth: createAuth(store, testDb, { ...settings, realm: 'portal' }), base: '/api/portal-auth' } };
  async function signup(email: string, realm: keyof typeof realms = 'office') {
    const { auth, base } = realms[realm];
    const ip = `10.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;
    const response = await auth.handler(new Request(`${origin}${base}/sign-up/email`, { method: 'POST', headers: { origin, 'x-forwarded-for': ip, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Pessoa de teste', email, password, officeName: 'Escritório de teste', acceptedLegalVersion: LEGAL_VERSION }) }));
    assert.equal(response.status, 200, await response.clone().text());
    const { user } = await response.json() as { user: { id: string; email: string } };
    const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join(';');
    const session = await (await auth.handler(new Request(`${origin}${base}/get-session`, { headers: { cookie, 'x-forwarded-for': ip } }))).json() as { session: { id: string } };
    return { user, context: { userId: user.id, sessionId: session.session.id } satisfies portal.ClientContext };
  }
  async function office() {
    const attorney = await signup(`${randomUUID()}@office.test`);
    const found = await findOfficeForUser(testDb, attorney.user.id); assert.ok(found);
    return { ...attorney.context, officeId: found.officeId } satisfies WorkspaceContext;
  }
  /** A client with an accepted portal access; the person signs up through the invitation. */
  async function enroll(context: WorkspaceContext, email = `${randomUUID()}@client.test`) {
    const { client: { id: clientId } } = await agenda.createClient(context, { name: 'Cliente Maria', email, stage: 'active' });
    const invited = await portal.invitePortal(context, { clientId, email, version: 0 });
    const token = invited.invitationPath.split('/').at(-1)!;
    const person = await withClientRegistration(token, () => signup(email, 'portal'));
    assert.ok(invited.access);
    return { clientId, email, accessId: invited.access.id, client: person.context, user: person.user };
  }
  async function linkedCase(context: WorkspaceContext, clientId: string, name = 'Caso Maria') {
    const caseId = (await vaultService.createCase(context, { name })).case.id;
    await testDb.prepare('INSERT INTO crm_client_case(office_id,client_id,case_id) VALUES(?,?,?)').run(context.officeId, clientId, caseId);
    return caseId;
  }
  return { office, enroll, linkedCase };
}

async function pdf(name = 'rg.pdf', text = randomUUID()) {
  const doc = await PDFDocument.create(); doc.addPage().drawText(text);
  return new File([new Uint8Array(await doc.save())], name, { type: 'application/pdf' });
}

async function officeTask(context: WorkspaceContext, clientId: string, taskId: string) {
  const task = (await portalWork(context, clientId)).tasks.find(row => row.id === taskId);
  assert.ok(task); return task;
}

test('a checklist request completes only when every item has a file, and the old request keeps its two steps', async () => {
  const w = await world(); const context = await w.office(); const c = await w.enroll(context);
  const { id: taskId } = await tasks.createTask(context, { clientId: c.clientId, title: 'Documentos pessoais', items: [{ title: 'RG frente' }, { title: 'RG verso' }], idempotencyKey: randomUUID() });
  const created = await officeTask(context, c.clientId, taskId);
  assert.equal(created.wantsFile, true, 'a checklist always asks for files');
  const [front, back] = created.items;
  assert.deepEqual([front.title, back.title], ['RG frente', 'RG verso']);

  await assert.rejects(portal.uploadClientFile(c.client, c.accessId, await pdf(), randomUUID(), null, taskId, null), { code: 'INVALID', message: 'Escolha um item da pendência.' });
  await assert.rejects(portal.uploadClientFile(c.client, c.accessId, await pdf(), randomUUID(), null, null, front.id), { code: 'INVALID', message: 'Escolha a pendência do item.' });

  const key = randomUUID(); const first = await pdf('frente.pdf');
  const uploaded = await portal.uploadClientFile(c.client, c.accessId, first, key, null, taskId, front.id);
  assert.deepEqual(await portal.uploadClientFile(c.client, c.accessId, first, key, null, taskId, front.id), uploaded, 'a replayed upload returns the same file');
  assert.equal((await officeTask(context, c.clientId, taskId)).state, 'open');
  await assert.rejects(tasks.completeTask(c.client, c.accessId, { taskId }), { code: 'CONFLICT', message: 'Anexe um arquivo a cada item da pendência.' });

  await portal.uploadClientFile(c.client, c.accessId, await pdf('verso.pdf'), randomUUID(), null, taskId, back.id);
  const done = await officeTask(context, c.clientId, taskId);
  assert.equal(done.state, 'done', 'the last item completes the request');
  assert.equal(done.reviewState, 'submitted');
  assert.deepEqual(done.items.map(item => item.files.length), [1, 1]);
  assert.deepEqual(await tasks.completeTask(c.client, c.accessId, { taskId }), { state: 'done' });

  const other = await tasks.createTask(context, { clientId: c.clientId, title: 'Outra', items: [{ title: 'CPF' }], idempotencyKey: randomUUID() });
  await assert.rejects(portal.uploadClientFile(c.client, c.accessId, await pdf(), randomUUID(), null, taskId, (await officeTask(context, c.clientId, other.id)).items[0].id),
    { code: 'NOT_FOUND', message: 'Item da pendência não encontrado.' });

  // Without a checklist the request behaves as before: upload, then the client marks it done.
  const plain = await tasks.createTask(context, { clientId: c.clientId, title: 'Comprovante de residência', wantsFile: true, idempotencyKey: randomUUID() });
  await assert.rejects(tasks.completeTask(c.client, c.accessId, { taskId: plain.id }), { code: 'CONFLICT' });
  await portal.uploadClientFile(c.client, c.accessId, await pdf('conta.pdf'), randomUUID(), null, plain.id, null);
  assert.equal((await officeTask(context, c.clientId, plain.id)).state, 'open');
  assert.deepEqual(await tasks.completeTask(c.client, c.accessId, { taskId: plain.id }), { state: 'done' });
});

test('the lawyer accepts item by item, or returns with a reason the client reads, and every review is audited', async () => {
  const w = await world(); const context = await w.office(); const c = await w.enroll(context);
  const { id: taskId } = await tasks.createTask(context, { clientId: c.clientId, title: 'Documentos', items: [{ title: 'RG' }, { title: 'CPF' }], idempotencyKey: randomUUID() });
  const [rg, cpf] = (await officeTask(context, c.clientId, taskId)).items;
  for (const item of [rg, cpf]) await portal.uploadClientFile(c.client, c.accessId, await pdf(), randomUUID(), null, taskId, item.id);

  let task = await officeTask(context, c.clientId, taskId);
  await assert.rejects(tasks.reviewTask(context, { clientId: c.clientId, taskId, version: task.version - 1, decision: 'accept' }),
    { code: 'CONFLICT', message: 'A pendência mudou. Atualize a página antes de continuar.' });
  await assert.rejects(tasks.reviewTask(context, { clientId: c.clientId, taskId, version: task.version, decision: 'return', reason: '  ' }), 'a blank reason is refused');

  const partial = await tasks.reviewTask(context, { clientId: c.clientId, taskId, version: task.version, itemId: rg.id, decision: 'accept' });
  assert.equal(partial.reviewState, 'submitted', 'one accepted item does not accept the request');
  const returned = await tasks.reviewTask(context, { clientId: c.clientId, taskId, version: partial.version, itemId: cpf.id, decision: 'return', reason: 'A foto do CPF está ilegível.' });
  assert.deepEqual([returned.state, returned.reviewState], ['open', 'returned']);

  const seen = (await clientWork(c.client, c.accessId)).tasks.find(row => row.id === taskId);
  assert.equal(seen?.items.find(item => item.id === cpf.id)?.returnReason, 'A foto do CPF está ilegível.', 'the client reads the reason');
  assert.equal(seen?.items.find(item => item.id === cpf.id)?.state, 'returned');

  await portal.uploadClientFile(c.client, c.accessId, await pdf('cpf-nitido.pdf'), randomUUID(), null, taskId, cpf.id);
  task = await officeTask(context, c.clientId, taskId);
  assert.equal(task.state, 'done');
  const accepted = await tasks.reviewTask(context, { clientId: c.clientId, taskId, version: task.version, itemId: cpf.id, decision: 'accept' });
  assert.equal(accepted.reviewState, 'accepted');
  await assert.rejects(tasks.reviewTask(context, { clientId: c.clientId, taskId, version: accepted.version, decision: 'accept' }),
    { code: 'CONFLICT', message: 'Só é possível revisar uma pendência enviada e ainda não aceita.' });

  const audit = await testDb.prepare(`SELECT action, count(*)::int AS total FROM office_audit_event WHERE office_id=? AND action IN ('portal.task_accepted','portal.task_returned') GROUP BY action ORDER BY action`)
    .all<{ action: string; total: number }>(context.officeId);
  assert.deepEqual(audit, [{ action: 'portal.task_accepted', total: 2 }, { action: 'portal.task_returned', total: 1 }]);

  // A request without a checklist is returned as a whole and asks for a new file.
  const plain = await tasks.createTask(context, { clientId: c.clientId, title: 'Procuração assinada', wantsFile: true, idempotencyKey: randomUUID() });
  await portal.uploadClientFile(c.client, c.accessId, await pdf(), randomUUID(), null, plain.id, null);
  await tasks.completeTask(c.client, c.accessId, { taskId: plain.id });
  const plainTask = await officeTask(context, c.clientId, plain.id);
  await tasks.reviewTask(context, { clientId: c.clientId, taskId: plain.id, version: plainTask.version, decision: 'return', reason: 'Falta a assinatura na segunda página.' });
  const reopened = await officeTask(context, c.clientId, plain.id);
  assert.deepEqual([reopened.state, reopened.returnReason], ['open', 'Falta a assinatura na segunda página.']);
  await assert.rejects(tasks.completeTask(c.client, c.accessId, { taskId: plain.id }), { code: 'CONFLICT' }, 'the old file no longer satisfies a returned request');
});

test('requests, signatures and files link only to a case of that client, and task uploads inherit it', async () => {
  const w = await world(); const context = await w.office(); const c = await w.enroll(context);
  const caseId = await w.linkedCase(context, c.clientId);
  const unlinked = (await vaultService.createCase(context, { name: 'Caso de outra pessoa' })).case.id;
  const foreignOffice = await w.office();
  const foreignCase = (await vaultService.createCase(foreignOffice, { name: 'Caso de outro escritório' })).case.id;

  await assert.rejects(tasks.createTask(context, { clientId: c.clientId, title: 'RG', wantsFile: true, caseId: unlinked, idempotencyKey: randomUUID() }),
    { code: 'NOT_FOUND', message: 'Caso não vinculado a este cliente.' });
  await assert.rejects(tasks.createTask(context, { clientId: c.clientId, title: 'RG', wantsFile: true, caseId: foreignCase, idempotencyKey: randomUUID() }), { code: 'NOT_FOUND' });

  const { id: taskId } = await tasks.createTask(context, { clientId: c.clientId, title: 'RG', wantsFile: true, caseId, idempotencyKey: randomUUID() });
  assert.equal((await officeTask(context, c.clientId, taskId)).caseId, caseId);
  const upload = await portal.uploadClientFile(c.client, c.accessId, await pdf(), randomUUID(), null, taskId, null);
  const row = await testDb.prepare('SELECT case_id FROM client_portal_file WHERE office_id=? AND id=?').get<{ case_id: string | null }>(context.officeId, upload.id);
  assert.equal(row?.case_id, caseId, 'the client upload inherits the request case');

  const published = await portal.publishPortalFile(context, c.clientId, await pdf('contrato.pdf'), randomUUID(), { caseId });
  const publishedRow = await testDb.prepare('SELECT case_id FROM client_portal_file WHERE office_id=? AND id=?').get<{ case_id: string | null }>(context.officeId, published.id);
  assert.equal(publishedRow?.case_id, caseId);
  await assert.rejects(portal.publishPortalFile(context, c.clientId, await pdf('contrato.pdf'), randomUUID(), { caseId: unlinked }), { code: 'NOT_FOUND' });
});

test('"Salvar no Cofre" copies a received file once into the case, with the same bytes, and only within the office', async () => {
  const w = await world(); const context = await w.office(); const c = await w.enroll(context);
  const caseId = await w.linkedCase(context, c.clientId);
  const sent = await pdf('comprovante-residencia.pdf');
  const bytes = Buffer.from(await sent.arrayBuffer());
  const upload = await portal.uploadClientFile(c.client, c.accessId, sent, randomUUID(), null);

  const first = await savePortalFileToVault(context, { clientId: c.clientId, fileId: upload.id, caseId });
  const again = await savePortalFileToVault(context, { clientId: c.clientId, fileId: upload.id, caseId });
  assert.equal(again.document.id, first.document.id, 'saving twice returns the same document');
  assert.equal(first.document.caseId, caseId);
  assert.equal(first.document.name, 'comprovante-residencia.pdf');
  const stored = await testDb.prepare('SELECT sha256, mime_type FROM vault_document WHERE office_id=? AND id=?').get<{ sha256: string; mime_type: string }>(context.officeId, first.document.id);
  assert.equal(stored?.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(stored?.mime_type, 'application/pdf');
  const audits = await testDb.prepare("SELECT count(*)::int AS total FROM office_audit_event WHERE office_id=? AND action='portal.file_saved_to_vault'").get<{ total: number }>(context.officeId);
  assert.equal(audits?.total, 1);

  // A file the office published is not a received file, and another office never reaches this one.
  const published = await portal.publishPortalFile(context, c.clientId, await pdf('minuta.pdf'), randomUUID());
  await assert.rejects(savePortalFileToVault(context, { clientId: c.clientId, fileId: published.id, caseId }), { code: 'NOT_FOUND', message: 'Arquivo recebido não encontrado.' });
  const foreign = await w.office();
  await assert.rejects(savePortalFileToVault(foreign, { clientId: c.clientId, fileId: upload.id, caseId }));
});

test('a client upload tells the office once, as a document or as a receipt', async () => {
  const w = await world(); const context = await w.office(); const c = await w.enroll(context);
  const upload = await portal.uploadClientFile(c.client, c.accessId, await pdf(), randomUUID(), null);
  const events = await testDb.prepare(`SELECT event_type, dedupe_key, data_json FROM notification_event WHERE office_id=? AND event_type='portal.file.uploaded'`)
    .all<{ event_type: string; dedupe_key: string; data_json: string }>(context.officeId);
  assert.equal(events.length, 1);
  assert.equal(events[0].dedupe_key, `portal:file:${upload.id}`);
  assert.match(events[0].data_json, /"upload"/);
});

test('revoking one office ends that portal at once and keeps the person signed in to another office', async () => {
  const w = await world();
  const officeA = await w.office(); const officeB = await w.office();
  const a = await w.enroll(officeA);
  // The same person is a client of a second office and accepts its invitation with the same session.
  const { client: { id: clientB } } = await agenda.createClient(officeB, { name: 'Cliente Maria', email: a.email, stage: 'active' });
  const invitedB = await portal.invitePortal(officeB, { clientId: clientB, email: a.email, version: 0 });
  await acceptPortalInvitation(testDb, invitedB.invitationPath.split('/').at(-1)!, a.user, { id: a.client.sessionId });
  assert.ok(invitedB.access);
  assert.equal((await portal.portalChoices(a.client)).accesses.length, 2);

  const published = await portal.publishPortalFile(officeA, a.clientId, await pdf(), randomUUID());
  const version = (await portal.managePortal(officeA, a.clientId)).access!.version;
  await portal.revokePortal(officeA, { clientId: a.clientId, version });

  await assert.rejects(portal.clientPortal(a.client, a.accessId));
  await assert.rejects(portal.downloadClientFile(a.client, a.accessId, published.id));
  const still = await portal.clientPortal(a.client, invitedB.access.id);
  assert.ok(still, 'the session still opens the other office portal');
  assert.equal((await portal.portalChoices(a.client)).accesses.length, 1);

  // Revoking the last access ends the portal session itself.
  const versionB = (await portal.managePortal(officeB, clientB)).access!.version;
  await portal.revokePortal(officeB, { clientId: clientB, version: versionB });
  await assert.rejects(portal.clientPortal(a.client, invitedB.access.id), { code: 'UNAUTHENTICATED' });
});
