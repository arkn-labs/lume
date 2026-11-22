import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test, { after as afterTests } from 'node:test';
import { authStore, withPostgres } from '../src/lib/database';
import * as agenda from '../src/lib/application/agenda-service';
import * as honorarios from '../src/lib/honorarios/service';
import { prepareCharge } from '../src/lib/honorarios/charges';
import { LEGAL_VERSION } from '../src/lib/legal-version';
import { requestHeaders } from './support/request-headers';

process.env.BETTER_AUTH_SECRET = randomBytes(48).toString('base64url');
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'next/headers') return { url: new URL('./support/request-headers.ts', import.meta.url).href, shortCircuit: true };
    if (specifier === 'next/server') return { url: 'data:text/javascript,export function after(fn){ void fn; }', shortCircuit: true };
    return next(specifier, context);
  },
});
afterTests(() => hooks.deregister());

const origin = 'http://localhost:3000';
const password = 'Route-Test-2026!';
const cookiesOf = (response: Response) => response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');

test('office portal management routes audit every UI action without duplicating service-audited or Sig actions', async () => {
  const pool = await authStore();
  const backend = globalThis as typeof globalThis & { k5Postgres?: { database: typeof testDb; store: typeof pool } };
  backend.k5Postgres = { database: testDb, store: pool };

  const { auth } = await import('../src/lib/auth');
  const manageRoute = await import('../src/app/api/client-portal/manage/route');
  const filesRoute = await import('../src/app/api/client-portal/manage/[clientId]/files/route');
  const { sendForSignature } = await import('../src/lib/client-portal/signatures');
  const { runCapability } = await import('../src/lib/agent-tools/index');

  const signUp = await withPostgres(pool, () => auth.handler(new Request(`${origin}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Advogada', officeName: 'Escritorio Auditoria', email: `${randomUUID()}@test.local`, password, acceptedLegalVersion: LEGAL_VERSION }),
  })));
  assert.equal(signUp.status, 200, await signUp.clone().text());
  const { user } = await signUp.json() as { user: { id: string } };
  const member = await testDb.prepare('SELECT office_id FROM office_member WHERE user_id=?').get<{ office_id: string }>(user.id);
  const session = await testDb.prepare('SELECT id FROM session WHERE "userId"=?').get<{ id: string }>(user.id);
  assert.ok(member && session);

  const cookie = cookiesOf(signUp);
  const context = { userId: user.id, officeId: member.office_id, sessionId: session.id };
  const email = `${randomUUID()}@cliente.test`;
  const { client: { id: clientId } } = await agenda.createClient(context, { name: 'Cliente Auditado', email, stage: 'active' });

  const detail = await honorarios.createHonorario(context, {
    clientId, title: 'Contrato de honorarios', installments: [{ amountCents: 100_00, dueOn: '2035-08-01' }], idempotencyKey: randomUUID(),
  });
  const installmentId = detail.installments[0].id;
  const charge = await prepareCharge(context, { installmentId, version: 0, pixKey: 'financeiro@escritorio.test', idempotencyKey: randomUUID() });

  const postManage = async (operation: string, data: Record<string, unknown>) => {
    const headers = new Headers({ origin, cookie, 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.42' });
    const response = await withPostgres(pool, () => requestHeaders.run(headers, () => manageRoute.POST(new Request(`${origin}/api/client-portal/manage`, {
      method: 'POST', headers, body: JSON.stringify({ operation, data }),
    }))));
    assert.ok(response.ok, `${operation} failed (${response.status}): ${await response.clone().text()}`);
    return response.json() as Promise<Record<string, unknown>>;
  };

  const countAction = async (action: string) =>
    (await testDb.prepare('SELECT count(*)::int AS n FROM office_audit_event WHERE office_id=? AND action=?').get<{ n: number }>(context.officeId, action))!.n;

  // 1. Invite
  const invited = await postManage('invite', { clientId, email, version: 0, idempotencyKey: randomUUID() }) as { access: { version: number } };
  assert.equal(await countAction('portal.invited'), 1);

  // 2. Upload PDF through manage/[clientId]/files route
  const fileHeaders = new Headers({ origin, cookie, 'x-forwarded-for': '203.0.113.42' });
  const form = new FormData();
  form.set('idempotencyKey', randomUUID());
  form.set('file', new File([Buffer.from('%PDF-1.4\n%portal-audit\n')], 'procuracao.pdf', { type: 'application/pdf' }));
  const uploadResponse = await withPostgres(pool, () => requestHeaders.run(fileHeaders, () => filesRoute.POST(
    new Request(`${origin}/api/client-portal/manage/${clientId}/files`, { method: 'POST', headers: fileHeaders, body: form }),
    { params: Promise.resolve({ clientId }) },
  )));
  assert.equal(uploadResponse.status, 201, await uploadResponse.clone().text());
  const uploaded = await uploadResponse.json() as { id: string };
  assert.equal(await countAction('portal.file_published'), 1);

  // 3. Publish and withdraw charge
  await postManage('publish-charge', { clientId, installmentId, version: charge.version });
  assert.equal(await countAction('portal.charge_published'), 1);
  await postManage('withdraw-charge', { clientId, installmentId, version: charge.version });
  assert.equal(await countAction('portal.charge_withdrawn'), 1);

  // 4. Legacy simple-acceptance creation is retired (410); cancelling an existing legacy request still works and is audited once
  const retiredHeaders = new Headers({ origin, cookie, 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.42' });
  const retired = await withPostgres(pool, () => requestHeaders.run(retiredHeaders, () => manageRoute.POST(new Request(`${origin}/api/client-portal/manage`, {
    method: 'POST', headers: retiredHeaders, body: JSON.stringify({
      operation: 'send-for-signature',
      data: { clientId, source: { kind: 'file', fileId: uploaded.id }, title: 'Procuracao', idempotencyKey: randomUUID() },
    }),
  }))));
  assert.equal(retired.status, 410);
  assert.equal(await countAction('portal.signature_requested'), 0);

  const signature = await withPostgres(pool, () => requestHeaders.run(retiredHeaders, () => sendForSignature(context, {
    clientId, source: { kind: 'file', fileId: uploaded.id }, title: 'Procuracao', idempotencyKey: randomUUID(),
  })));
  assert.equal(await countAction('portal.signature_requested'), 1);
  await postManage('cancel-signature', { clientId, requestId: signature.id });
  assert.equal(await countAction('portal.signature_cancelled'), 1);

  // 5. Create, cancel, and reopen task (create audited in tasks.ts; cancel & reopen audited in route)
  const createdTask = await postManage('create-task', {
    clientId, title: 'Enviar comprovante', wantsFile: true, idempotencyKey: randomUUID(),
  }) as { id: string };
  assert.equal(await countAction('portal.task_created'), 1);
  const taskRow = () => testDb.prepare('SELECT version FROM portal_task WHERE office_id=? AND id=?').get<{ version: number }>(context.officeId, createdTask.id);
  await postManage('cancel-task', { clientId, taskId: createdTask.id, version: (await taskRow())!.version });
  assert.equal(await countAction('portal.task_cancelled'), 1);
  // Cancelling an already-cancelled task returns 409 and must not add a second audit row.
  const cancelledVersion = (await taskRow())!.version;
  const repeatCancelHeaders = new Headers({ origin, cookie, 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.42' });
  const repeatCancel = await withPostgres(pool, () => requestHeaders.run(repeatCancelHeaders, () => manageRoute.POST(new Request(`${origin}/api/client-portal/manage`, {
    method: 'POST', headers: repeatCancelHeaders, body: JSON.stringify({ operation: 'cancel-task', data: { clientId, taskId: createdTask.id, version: cancelledVersion } }),
  }))));
  assert.equal(repeatCancel.status, 409);
  assert.equal(await countAction('portal.task_cancelled'), 1);
  await postManage('reopen-task', { clientId, taskId: createdTask.id, version: cancelledVersion });
  assert.equal(await countAction('portal.task_reopened'), 1);

  // 6. Send office message (audited without message body; idempotent replay must not duplicate)
  const messageKey = randomUUID();
  const secretMessage = 'Mensagem confidencial do advogado 987654';
  await postManage('send-message', { clientId, body: secretMessage, idempotencyKey: messageKey });
  await postManage('send-message', { clientId, body: secretMessage, idempotencyKey: messageKey });
  assert.equal(await countAction('portal.message_sent'), 1);
  const messageEvent = await testDb.prepare("SELECT resource_label, details FROM office_audit_event WHERE office_id=? AND action='portal.message_sent'")
    .get<{ resource_label: string | null; details: unknown }>(context.officeId);
  assert.equal(messageEvent?.resource_label, 'Cliente Auditado');
  assert.ok(!JSON.stringify(messageEvent?.details).includes(secretMessage), 'message body must never enter audit details');

  // 7. Remove file & revoke access
  await postManage('remove-file', { clientId, fileId: uploaded.id });
  assert.equal(await countAction('portal.file_removed'), 1);
  await postManage('revoke', { clientId, version: invited.access.version, idempotencyKey: randomUUID() });
  assert.equal(await countAction('portal.revoked'), 1);

  // 8. Sig capability path writes exactly one audit row (no double-recording with service)
  const afterRevoke = await testDb.prepare('SELECT version FROM client_portal_access WHERE office_id=? AND client_id=?').get<{ version: number }>(context.officeId, clientId);
  await withPostgres(pool, () => runCapability(context, 'k5_portal_invite', {
    clientId, email, version: afterRevoke!.version, idempotencyKey: randomUUID(),
  }));
  assert.equal(await countAction('portal.invited'), 2);
});
