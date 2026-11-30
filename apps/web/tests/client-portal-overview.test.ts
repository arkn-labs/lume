import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test, { after as afterTests } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { authStore, withPostgres } from '../src/lib/database';
import { createAuth } from '../src/lib/auth-core';
import { withClientRegistration } from '../src/lib/client-portal/registration';
import * as portal from '../src/lib/client-portal/service';
import * as signatures from '../src/lib/client-portal/signatures';
import * as tasks from '../src/lib/client-portal/tasks';
import * as messages from '../src/lib/client-portal/messages';
import { notifyOffice } from '../src/lib/client-portal/office-events';
import { officePortalClientStatuses, officePortalOverview } from '../src/lib/client-portal/office-overview';
import { eventCopy } from '../src/lib/notifications/policy';
import { resolveNotificationDestination } from '../src/lib/notifications/repository';
import * as agenda from '../src/lib/application/agenda-service';
import * as honorarios from '../src/lib/honorarios/service';
import { prepareCharge } from '../src/lib/honorarios/charges';
import { findOfficeForUser } from '../src/lib/offices';
import type { WorkspaceContext } from '../src/lib/application/context';
import type { AuditRequest } from '../src/lib/office-audit/request';
import { LEGAL_VERSION } from '../src/lib/legal-version';
import { requestHeaders } from './support/request-headers';

process.env.BETTER_AUTH_SECRET ??= randomBytes(48).toString('base64url');
process.env.BETTER_AUTH_URL ??= 'http://localhost:3000';
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'next/headers') return { url: new URL('./support/request-headers.ts', import.meta.url).href, shortCircuit: true };
    if (specifier === 'next/server') return { url: 'data:text/javascript,export function after(fn){ void fn; }', shortCircuit: true };
    return next(specifier, context);
  },
});
afterTests(() => hooks.deregister());

const origin = 'http://localhost:3000';
const password = 'Senha-segura-2026!';
const facts: AuditRequest = {
  ipAddress: '203.0.113.9',
  region: null,
  userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36',
  deviceId: null,
  requestId: null,
};
const signed = { fullName: 'Maria da Silva Souza', accept: true as const };

async function world() {
  const settings = { secret: randomBytes(48).toString('base64url'), baseURL: origin, idleSeconds: 3600, ipHeaders: ['x-forwarded-for'] };
  const store = await authStore();
  const realms = {
    office: { auth: createAuth(store, testDb, settings), base: '/api/auth' },
    portal: { auth: createAuth(store, testDb, { ...settings, realm: 'portal' }), base: '/api/portal-auth' },
  };
  const randomIp = () => `10.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;

  async function session(realm: keyof typeof realms, response: Response, ip: string) {
    const { auth, base } = realms[realm];
    const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join(';');
    const current = await (await auth.handler(new Request(`${origin}${base}/get-session`, { headers: { cookie, 'x-forwarded-for': ip } }))).json();
    return { cookie, context: { userId: current.user.id as string, sessionId: current.session.id as string } };
  }

  async function signup(email: string, realm: keyof typeof realms = 'office') {
    const { auth, base } = realms[realm];
    const ip = randomIp();
    const response = await auth.handler(new Request(`${origin}${base}/sign-up/email`, {
      method: 'POST',
      headers: { origin, 'x-forwarded-for': ip, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Pessoa de teste', email, password, officeName: 'Escritório de teste', acceptedLegalVersion: LEGAL_VERSION }),
    }));
    assert.equal(response.status, 200, await response.clone().text());
    const { user } = await response.json();
    return { user, ...await session(realm, response, ip) };
  }

  async function office() {
    const attorney = await signup(`${randomUUID()}@office.test`);
    const found = await findOfficeForUser(testDb, attorney.user.id);
    assert.ok(found);
    return { attorney, context: { ...attorney.context, officeId: found.officeId } satisfies WorkspaceContext };
  }

  async function enroll(owner: Awaited<ReturnType<typeof office>>, name = 'Cliente Maria') {
    const email = `${randomUUID()}@client.test`;
    const { client: { id: clientId } } = await agenda.createClient(owner.context, { name, email, stage: 'active' });
    const invited = await portal.invitePortal(owner.context, { clientId, email, version: 0 });
    const token = invited.invitationPath.split('/').at(-1)!;
    const account = await withClientRegistration(token, () => signup(email, 'portal'));
    assert.ok(invited.access);
    return { clientId, name, email, accessId: invited.access.id, token, client: account.context, account };
  }

  return { office, enroll };
}

async function pdf(name = 'documento.pdf') {
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.setTitle(randomUUID());
  return new File([new Uint8Array(await doc.save())], name, { type: 'application/pdf' });
}

test('office isolation and shared-case scope guard: office B never sees office A portal items or client statuses', async () => {
  const w = await world();
  const officeA = await w.office();
  const officeB = await w.office();
  const clientA = await w.enroll(officeA, 'Cliente Alfa');
  const clientB = await w.enroll(officeB, 'Cliente Beta');

  const published = await portal.publishPortalFile(officeA.context, clientA.clientId, await pdf('contrato-a.pdf'), randomUUID());
  await signatures.requestSignature(officeA.context, { clientId: clientA.clientId, fileId: published.id, title: 'Contrato Alfa', idempotencyKey: randomUUID() });
  await tasks.createTask(officeA.context, { clientId: clientA.clientId, title: 'Enviar procuração', dueOn: '2020-01-10', idempotencyKey: randomUUID() });
  await messages.sendClientMessage(clientA.client, clientA.accessId, { body: 'Preciso falar com o escritório A', idempotencyKey: randomUUID() });
  await portal.uploadClientFile(clientA.client, clientA.accessId, await pdf('rg-alfa.pdf'), randomUUID(), null);

  const overviewB = await officePortalOverview(officeB.context);
  assert.deepEqual(overviewB.items, []);
  assert.deepEqual(overviewB.totals, {
    pendingSignatures: 0,
    signedSignatures: 0,
    overdueTasks: 0,
    completedTasks: 0,
    uploadedFiles: 0,
    unreadMessages: 0,
    unreadMessageClients: 0,
    totalItems: 0,
  });

  // Asking explicitly for another office's client id returns nothing.
  const foreignStatuses = await officePortalClientStatuses(officeB.context, [clientA.clientId]);
  assert.deepEqual(foreignStatuses.clients, []);

  // Asking for all clients of office B returns only client B.
  const ownStatusesB = await officePortalClientStatuses(officeB.context);
  assert.deepEqual(ownStatusesB.clients.map(row => row.clientId), [clientB.clientId]);

  // A shared-case guest context pointing at office A is forbidden from reading office A's portal overview.
  const guestContext: WorkspaceContext = {
    ...officeB.context,
    officeId: officeA.context.officeId,
    caseScope: { caseId: randomUUID(), homeOfficeId: officeB.context.officeId },
  };
  await assert.rejects(officePortalOverview(guestContext), { code: 'FORBIDDEN' });
  await assert.rejects(officePortalClientStatuses(guestContext, [clientA.clientId]), { code: 'FORBIDDEN' });
});

test('aggregate overview returns every kind with accurate metadata, deep links, overdue logic and since filtering', async () => {
  const w = await world();
  const o = await w.office();
  const c = await w.enroll(o, 'Maria Clara');

  // 1. Pending signature (unviewed, backdated 50h so waitingHours/waitingDays are deterministic)
  const pendingFile1 = await portal.publishPortalFile(o.context, c.clientId, await pdf('pendente-1.pdf'), randomUUID());
  const pendingReq1 = await signatures.requestSignature(o.context, {
    clientId: c.clientId, fileId: pendingFile1.id, title: 'Contrato de Honorários', idempotencyKey: randomUUID(),
  });
  await testDb.prepare("UPDATE portal_signature_request SET requested_at = clock_timestamp() - INTERVAL '50 hours' WHERE id=?").run(pendingReq1.id);

  // 2. Pending signature (viewed by client)
  const pendingFile2 = await portal.publishPortalFile(o.context, c.clientId, await pdf('pendente-2.pdf'), randomUUID());
  const pendingReq2 = await signatures.requestSignature(o.context, {
    clientId: c.clientId, fileId: pendingFile2.id, title: 'Procuração Ad Judicia', idempotencyKey: randomUUID(),
  });
  await portal.downloadClientFile(c.client, c.accessId, pendingFile2.id);

  // 3. Recently signed signature + an older signed signature outside the `since` window
  const signedRecentFile = await portal.publishPortalFile(o.context, c.clientId, await pdf('assinado-recente.pdf'), randomUUID());
  const signedRecentReq = await signatures.requestSignature(o.context, {
    clientId: c.clientId, fileId: signedRecentFile.id, title: 'Termo de Ciência', idempotencyKey: randomUUID(),
  });
  await portal.downloadClientFile(c.client, c.accessId, signedRecentFile.id);
  await signatures.signPortalDocument(c.client, c.accessId, signedRecentReq.id, signed, facts);

  const signedOldFile = await portal.publishPortalFile(o.context, c.clientId, await pdf('assinado-antigo.pdf'), randomUUID());
  const signedOldReq = await signatures.requestSignature(o.context, {
    clientId: c.clientId, fileId: signedOldFile.id, title: 'Termo Antigo', idempotencyKey: randomUUID(),
  });
  await portal.downloadClientFile(c.client, c.accessId, signedOldFile.id);
  await signatures.signPortalDocument(c.client, c.accessId, signedOldReq.id, signed, facts);

  // 4. Tasks: one overdue, one open with future due date, one open without due date, one recently completed, one old completed
  const overdueTask = await tasks.createTask(o.context, {
    clientId: c.clientId, title: 'Enviar comprovante de residência', dueOn: '2020-05-01', wantsFile: true, idempotencyKey: randomUUID(),
  });
  await tasks.createTask(o.context, {
    clientId: c.clientId, title: 'Prazo futuro', dueOn: '2099-12-31', idempotencyKey: randomUUID(),
  });
  await tasks.createTask(o.context, {
    clientId: c.clientId, title: 'Sem prazo', idempotencyKey: randomUUID(),
  });
  const completedRecentTask = await tasks.createTask(o.context, {
    clientId: c.clientId, title: 'Conferir dados pessoais', idempotencyKey: randomUUID(),
  });
  await tasks.completeTask(c.client, c.accessId, { taskId: completedRecentTask.id });

  const completedOldTask = await tasks.createTask(o.context, {
    clientId: c.clientId, title: 'Tarefa antiga concluída', idempotencyKey: randomUUID(),
  });
  await tasks.completeTask(c.client, c.accessId, { taskId: completedOldTask.id });
  await testDb.prepare("UPDATE portal_task SET done_at = clock_timestamp() - INTERVAL '30 days' WHERE id=?").run(completedOldTask.id);

  // 5. Client uploads: regular upload + payment receipt (kind='proof') + old upload outside window
  const recentUpload = await portal.uploadClientFile(c.client, c.accessId, await pdf('rg-frente.pdf'), randomUUID(), null);
  const oldUpload = await portal.uploadClientFile(c.client, c.accessId, await pdf('antigo.pdf'), randomUUID(), null);
  await testDb.prepare("UPDATE client_portal_file SET created_at = clock_timestamp() - INTERVAL '30 days' WHERE id=?").run(oldUpload.id);

  const agreement = await honorarios.createHonorario(o.context, {
    clientId: c.clientId,
    title: 'Honorários mensais',
    installments: [{ amountCents: 150_00, dueOn: '2035-08-01' }],
    idempotencyKey: randomUUID(),
  });
  const installmentId = agreement.installments[0].id;
  const charge = await prepareCharge(o.context, { installmentId, version: 0, pixKey: 'pix@escritorio.test', idempotencyKey: randomUUID() });
  await portal.publishPortalCharge(o.context, { clientId: c.clientId, installmentId, version: charge.version });
  const proofUpload = await portal.uploadClientFile(c.client, c.accessId, await pdf('comprovante-pix.pdf'), randomUUID(), installmentId);

  // 6. Client unread messages (2 consecutive messages) + an office reply (must not count as unread)
  await messages.sendClientMessage(c.client, c.accessId, { body: 'Primeira mensagem do cliente', idempotencyKey: randomUUID() });
  await messages.sendClientMessage(c.client, c.accessId, { body: 'Segunda mensagem mais recente', idempotencyKey: randomUUID() });
  await messages.sendOfficeMessage(o.context, { clientId: c.clientId, body: 'Resposta do escritório', idempotencyKey: randomUUID() });

  // Use a `since` cutoff between signedOldReq (already signed) and signedRecentReq?
  // Because signed_at cannot be updated by trigger on signed requests, test `since` with a timestamp
  // right after signedRecentReq vs default 7-day window.
  const overview = await officePortalOverview(o.context);

  const baseHref = `/app/office/clients/${encodeURIComponent(c.clientId)}`;
  assert.equal(overview.truncated, false);
  assert.equal(overview.totals.pendingSignatures, 2);
  assert.equal(overview.totals.signedSignatures, 2);
  assert.equal(overview.totals.overdueTasks, 1);
  assert.equal(overview.totals.completedTasks, 1);
  assert.equal(overview.totals.uploadedFiles, 2);
  assert.equal(overview.totals.unreadMessages, 2);
  assert.equal(overview.totals.unreadMessageClients, 1);
  assert.equal(overview.totals.totalItems, 9);

  const pendingItem1 = overview.items.find(item => item.kind === 'signature_pending' && item.id === pendingReq1.id);
  assert.ok(pendingItem1 && pendingItem1.kind === 'signature_pending');
  assert.equal(pendingItem1.clientName, 'Maria Clara');
  assert.equal(pendingItem1.viewed, false);
  assert.equal(pendingItem1.firstViewedAt, null);
  assert.ok(pendingItem1.waitingHours >= 49);
  assert.ok(pendingItem1.waitingDays >= 2);
  assert.equal(pendingItem1.href, `${baseHref}?portal=documentos`);

  const pendingItem2 = overview.items.find(item => item.kind === 'signature_pending' && item.id === pendingReq2.id);
  assert.ok(pendingItem2 && pendingItem2.kind === 'signature_pending');
  assert.equal(pendingItem2.viewed, true);
  assert.ok(pendingItem2.firstViewedAt);

  const signedItem = overview.items.find(item => item.kind === 'signature_signed' && item.id === signedRecentReq.id);
  assert.ok(signedItem && signedItem.kind === 'signature_signed');
  assert.equal(signedItem.signerName, signed.fullName);
  assert.equal(signedItem.href, `${baseHref}?portal=documentos`);

  const overdueItem = overview.items.find(item => item.kind === 'task_overdue' && item.id === overdueTask.id);
  assert.ok(overdueItem && overdueItem.kind === 'task_overdue');
  assert.equal(overdueItem.dueOn, '2020-05-01');
  assert.ok(overdueItem.overdueDays >= 1);
  assert.equal(overdueItem.wantsFile, true);
  assert.equal(overdueItem.href, `${baseHref}?portal=pendencias`);

  const completedItem = overview.items.find(item => item.kind === 'task_completed' && item.id === completedRecentTask.id);
  assert.ok(completedItem && completedItem.kind === 'task_completed');
  assert.equal(completedItem.href, `${baseHref}?portal=pendencias`);
  assert.equal(overview.items.some(item => item.id === completedOldTask.id), false);

  const uploadItem = overview.items.find(item => item.kind === 'file_uploaded' && item.id === recentUpload.id);
  assert.ok(uploadItem && uploadItem.kind === 'file_uploaded');
  assert.equal(uploadItem.fileKind, 'upload');
  assert.equal(uploadItem.installmentId, null);
  assert.equal(uploadItem.href, `${baseHref}?portal=documentos`);

  const proofItem = overview.items.find(item => item.kind === 'file_uploaded' && item.id === proofUpload.id);
  assert.ok(proofItem && proofItem.kind === 'file_uploaded');
  assert.equal(proofItem.fileKind, 'proof');
  assert.equal(proofItem.installmentId, installmentId);
  assert.equal(proofItem.href, `${baseHref}?portal=documentos`);
  // Office-published PDFs and old uploads never appear as client uploads.
  assert.equal(overview.items.some(item => item.kind === 'file_uploaded' && item.id === pendingFile1.id), false);
  assert.equal(overview.items.some(item => item.id === oldUpload.id), false);

  const messageItem = overview.items.find(item => item.kind === 'message_unread' && item.clientId === c.clientId);
  assert.ok(messageItem && messageItem.kind === 'message_unread');
  assert.equal(messageItem.unreadCount, 2);
  assert.equal(messageItem.title, 'Segunda mensagem mais recente');
  assert.equal(messageItem.href, `${baseHref}?portal=mensagens`);

  // Passing a future `since` filters out recent signed/completed/uploaded items while keeping actionable items.
  const futureSince = new Date(Date.now() + 60_000).toISOString();
  const filtered = await officePortalOverview(o.context, { since: futureSince });
  assert.equal(filtered.totals.signedSignatures, 0);
  assert.equal(filtered.totals.completedTasks, 0);
  assert.equal(filtered.totals.uploadedFiles, 0);
  assert.equal(filtered.totals.pendingSignatures, 2);
  assert.equal(filtered.totals.overdueTasks, 1);
  assert.equal(filtered.totals.unreadMessages, 2);

  // Marking client messages read clears unread messages immediately.
  await messages.markOfficeRead(o.context, c.clientId);
  const afterRead = await officePortalOverview(o.context, { since: futureSince });
  assert.equal(afterRead.totals.unreadMessages, 0);
  assert.equal(afterRead.totals.unreadMessageClients, 0);
});

test('per-client status reports none/invited/expired/active/revoked and exact pending, overdue and unread counts', async () => {
  const w = await world();
  const o = await w.office();

  const noneClient = (await agenda.createClient(o.context, { name: 'Sem Portal', stage: 'active' })).client.id;

  const invitedClient = (await agenda.createClient(o.context, { name: 'Convidado', email: `${randomUUID()}@client.test`, stage: 'active' })).client.id;
  await portal.invitePortal(o.context, { clientId: invitedClient, email: `${randomUUID()}@client.test`, version: 0 });

  const expiredClient = (await agenda.createClient(o.context, { name: 'Expirado', email: `${randomUUID()}@client.test`, stage: 'active' })).client.id;
  await portal.invitePortal(o.context, { clientId: expiredClient, email: `${randomUUID()}@client.test`, version: 0 });
  await testDb.prepare("UPDATE client_portal_access SET expires_at = clock_timestamp() - INTERVAL '1 hour' WHERE office_id=? AND client_id=?")
    .run(o.context.officeId, expiredClient);

  const activeClient = await w.enroll(o, 'Ativo com Pendências');
  const f1 = await portal.publishPortalFile(o.context, activeClient.clientId, await pdf('a1.pdf'), randomUUID());
  const f2 = await portal.publishPortalFile(o.context, activeClient.clientId, await pdf('a2.pdf'), randomUUID());
  await signatures.requestSignature(o.context, { clientId: activeClient.clientId, fileId: f1.id, title: 'Sig 1', idempotencyKey: randomUUID() });
  await signatures.requestSignature(o.context, { clientId: activeClient.clientId, fileId: f2.id, title: 'Sig 2', idempotencyKey: randomUUID() });
  await tasks.createTask(o.context, { clientId: activeClient.clientId, title: 'Atrasada', dueOn: '2020-01-01', idempotencyKey: randomUUID() });
  await tasks.createTask(o.context, { clientId: activeClient.clientId, title: 'Em dia', dueOn: '2099-01-01', idempotencyKey: randomUUID() });
  await messages.sendClientMessage(activeClient.client, activeClient.accessId, { body: 'Msg 1', idempotencyKey: randomUUID() });
  await messages.sendClientMessage(activeClient.client, activeClient.accessId, { body: 'Msg 2', idempotencyKey: randomUUID() });
  await messages.sendClientMessage(activeClient.client, activeClient.accessId, { body: 'Msg 3', idempotencyKey: randomUUID() });
  await messages.sendOfficeMessage(o.context, { clientId: activeClient.clientId, body: 'Resposta', idempotencyKey: randomUUID() });

  const revokedClient = await w.enroll(o, 'Revogado');
  const managed = await portal.managePortal(o.context, revokedClient.clientId);
  await portal.revokePortal(o.context, { clientId: revokedClient.clientId, version: managed.access!.version });

  const all = await officePortalClientStatuses(o.context);
  const byId = new Map(all.clients.map(item => [item.clientId, item]));
  assert.equal(all.clients.length, 5);

  assert.deepEqual(byId.get(noneClient), {
    clientId: noneClient, portalState: 'none', lastAccessAt: null, pendingSignatures: 0, overdueTasks: 0, unreadMessages: 0,
  });
  assert.equal(byId.get(invitedClient)?.portalState, 'invited');
  assert.equal(byId.get(expiredClient)?.portalState, 'expired');
  assert.equal(byId.get(revokedClient.clientId)?.portalState, 'revoked');

  const activeRow = byId.get(activeClient.clientId);
  assert.ok(activeRow);
  assert.equal(activeRow.portalState, 'active');
  assert.ok(activeRow.lastAccessAt);
  assert.equal(activeRow.pendingSignatures, 2);
  assert.equal(activeRow.overdueTasks, 1);
  assert.equal(activeRow.unreadMessages, 3);

  // Subset query returns only the requested ids; empty array returns empty list.
  const subset = await officePortalClientStatuses(o.context, [revokedClient.clientId, activeClient.clientId, 'non-existent-id']);
  assert.deepEqual(subset.clients.map(item => item.clientId).sort(), [activeClient.clientId, revokedClient.clientId].sort());
  assert.deepEqual((await officePortalClientStatuses(o.context, [])).clients, []);
});

test('overview caps items at 50 by default and respects smaller limits while keeping exact totals', async () => {
  const w = await world();
  const o = await w.office();
  // A request needs a client with portal access (createTask refuses one without it).
  const { clientId } = await w.enroll(o, 'Cliente com Muitas Pendências');

  for (let i = 0; i < 55; i++) {
    await tasks.createTask(o.context, {
      clientId,
      title: `Pendência atrasada ${String(i + 1).padStart(2, '0')}`,
      dueOn: '2021-01-15',
      idempotencyKey: randomUUID(),
    });
  }

  const capped = await officePortalOverview(o.context);
  assert.equal(capped.limit, 50);
  assert.equal(capped.items.length, 50);
  assert.equal(capped.truncated, true);
  assert.equal(capped.totals.overdueTasks, 55);
  assert.equal(capped.totals.totalItems, 55);

  const small = await officePortalOverview(o.context, { limit: 10 });
  assert.equal(small.limit, 10);
  assert.equal(small.items.length, 10);
  assert.equal(small.truncated, true);
  assert.equal(small.totals.overdueTasks, 55);

  await assert.rejects(officePortalOverview(o.context, { limit: 51 }));
  await assert.rejects(officePortalOverview(o.context, { since: 'not-a-date' }));
});

test('API routes enforce auth, Cache-Control: private, no-store, zod validation, and portal.file.uploaded notifications resolve to documentos', async () => {
  const pool = await authStore();
  const backend = globalThis as typeof globalThis & { k5Postgres?: { database: typeof testDb; store: typeof pool } };
  backend.k5Postgres = { database: testDb, store: pool };

  const { auth } = await import('../src/lib/auth');
  const overviewRoute = await import('../src/app/api/client-portal/overview/route');
  const clientsRoute = await import('../src/app/api/client-portal/overview/clients/route');

  // Unauthenticated calls return 401.
  const unauthHeaders = new Headers({ origin });
  const unauthOverview = await withPostgres(pool, () => requestHeaders.run(unauthHeaders, () =>
    overviewRoute.GET(new Request(`${origin}/api/client-portal/overview`, { headers: unauthHeaders }))));
  assert.equal(unauthOverview.status, 401);

  const signUp = await withPostgres(pool, () => auth.handler(new Request(`${origin}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Advogada Rota', officeName: 'Escritório Rota', email: `${randomUUID()}@test.local`, password, acceptedLegalVersion: LEGAL_VERSION }),
  })));
  assert.equal(signUp.status, 200, await signUp.clone().text());
  const { user } = await signUp.json() as { user: { id: string } };
  const member = await testDb.prepare('SELECT office_id FROM office_member WHERE user_id=?').get<{ office_id: string }>(user.id);
  const session = await testDb.prepare('SELECT id FROM session WHERE "userId"=?').get<{ id: string }>(user.id);
  assert.ok(member && session);

  const cookie = signUp.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const context: WorkspaceContext = { userId: user.id, officeId: member.office_id, sessionId: session.id };
  const clientEmail = `${randomUUID()}@client.test`;
  const { client: { id: clientId } } = await agenda.createClient(context, { name: 'Cliente Rota', email: clientEmail, stage: 'active' });
  await portal.invitePortal(context, { clientId, email: clientEmail, version: 0 });
  await tasks.createTask(context, { clientId, title: 'Pendência de rota', dueOn: '2020-02-02', idempotencyKey: randomUUID() });

  const authHeaders = new Headers({ origin, cookie });

  const overviewRes = await withPostgres(pool, () => requestHeaders.run(authHeaders, () =>
    overviewRoute.GET(new Request(`${origin}/api/client-portal/overview`, { headers: authHeaders }))));
  assert.equal(overviewRes.status, 200);
  assert.equal(overviewRes.headers.get('cache-control'), 'private, no-store');
  const overviewJson = await overviewRes.json() as { totals: { overdueTasks: number }; items: Array<{ clientId: string; kind: string }> };
  assert.equal(overviewJson.totals.overdueTasks, 1);
  assert.equal(overviewJson.items[0]?.clientId, clientId);
  assert.equal(overviewJson.items[0]?.kind, 'task_overdue');

  const badSinceRes = await withPostgres(pool, () => requestHeaders.run(authHeaders, () =>
    overviewRoute.GET(new Request(`${origin}/api/client-portal/overview?since=invalid`, { headers: authHeaders }))));
  assert.equal(badSinceRes.status, 400);

  const clientsRes = await withPostgres(pool, () => requestHeaders.run(authHeaders, () =>
    clientsRoute.GET(new Request(`${origin}/api/client-portal/overview/clients?ids=${encodeURIComponent(clientId)}`, { headers: authHeaders }))));
  assert.equal(clientsRes.status, 200);
  assert.equal(clientsRes.headers.get('cache-control'), 'private, no-store');
  const clientsJson = await clientsRes.json() as { clients: Array<{ clientId: string; portalState: string; overdueTasks: number }> };
  assert.equal(clientsJson.clients.length, 1);
  assert.equal(clientsJson.clients[0].portalState, 'invited');
  assert.equal(clientsJson.clients[0].overdueTasks, 1);

  const badIdsRes = await withPostgres(pool, () => requestHeaders.run(authHeaders, () =>
    clientsRoute.GET(new Request(`${origin}/api/client-portal/overview/clients?ids=${'x'.repeat(65)}`, { headers: authHeaders }))));
  assert.equal(badIdsRes.status, 400);

  // Notification event portal.file.uploaded: copy + destination deep link to documentos tab.
  assert.equal(eventCopy('portal.file.uploaded', { clientName: 'Cliente Rota', fileKind: 'upload' }, user.id).title, 'Documento enviado pelo cliente');
  assert.equal(eventCopy('portal.file.uploaded', { clientName: 'Cliente Rota', fileKind: 'proof' }, user.id).title, 'Comprovante enviado pelo cliente');

  const dedupeKey = `portal:file:${randomUUID()}`;
  await notifyOffice(testDb, {
    officeId: context.officeId,
    clientId,
    clientName: 'Cliente Rota',
    event: 'portal.file.uploaded',
    fileKind: 'proof',
    dedupeKey,
  });
  const eventRow = await testDb.prepare('SELECT id FROM notification_event WHERE office_id=? AND dedupe_key=?').get<{ id: string }>(context.officeId, dedupeKey);
  assert.ok(eventRow);
  await testDb.prepare('INSERT INTO notification_recipient(event_id,office_id,user_id,created_at) VALUES(?,?,?,?)')
    .run(eventRow.id, context.officeId, context.userId, new Date().toISOString());
  const destination = await resolveNotificationDestination(context, eventRow.id, testDb);
  assert.equal(destination, `/app/office/clients/${encodeURIComponent(clientId)}?portal=documentos`);
});
