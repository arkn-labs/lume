// Shared setup for the envelope suites (front B3a): offices and portal clients created through the
// real Better Auth endpoints, envelope sources from the Cofre, a saved Sig version and a published
// portal PDF, and layouts that the services accept.
import { testDb } from '../test-setup';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import { authStore, database } from '../../src/lib/database';
import { createAuth } from '../../src/lib/auth-core';
import { withClientRegistration } from '../../src/lib/client-portal/registration';
import * as portal from '../../src/lib/client-portal/service';
import * as agenda from '../../src/lib/application/agenda-service';
import * as vaultService from '../../src/lib/application/vault-service';
import * as uploadsService from '../../src/lib/application/uploads-service';
import { findOfficeForUser } from '../../src/lib/offices';
import type { WorkspaceContext } from '../../src/lib/application/context';
import { LEGAL_VERSION } from '../../src/lib/legal-version';
import { createSignEnvelope, editSignEnvelope, sendSignEnvelope } from '../../src/lib/sign/envelopes';
import { recordSignerAction } from '../../src/lib/sign/signing';
import { readSignAudit } from '../../src/lib/sign/audit';
import { objectStorage } from '../../src/lib/storage';
import { recordingStorage, sourcePdfBytes } from './sign-processor-fixture';

export { sourcePdfBytes, pngBytes, sha256 } from './sign-processor-fixture';

const origin = 'http://localhost:3000', password = 'Senha-segura-2026!';

export type Office = WorkspaceContext & { sessionId: string };
export type PortalClient = { clientId: string; email: string; accessId: string; client: portal.ClientContext; userId: string; cookie: string };

/** With `secret` set to the app's BETTER_AUTH_SECRET, the route handlers' own auth accepts the returned cookies. */
export async function signWorld({ secret = randomBytes(48).toString('base64url') }: { secret?: string } = {}) {
  const settings = { secret, baseURL: origin, idleSeconds: 3600, ipHeaders: ['x-forwarded-for'] };
  const store = await authStore();
  const realms = {
    office: { auth: createAuth(store, testDb, settings), base: '/api/auth' },
    portal: { auth: createAuth(store, testDb, { ...settings, realm: 'portal' }), base: '/api/portal-auth' },
  };
  async function signup(email: string, realm: keyof typeof realms = 'office') {
    const { auth, base } = realms[realm];
    const ip = `10.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;
    const response = await auth.handler(new Request(`${origin}${base}/sign-up/email`, {
      method: 'POST', headers: { origin, 'x-forwarded-for': ip, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Pessoa de teste', email, password, officeName: 'Escritório de teste', acceptedLegalVersion: LEGAL_VERSION }),
    }));
    assert.equal(response.status, 200, await response.clone().text());
    const { user } = await response.json() as { user: { id: string; email: string } };
    const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join(';');
    const session = await (await auth.handler(new Request(`${origin}${base}/get-session`, { headers: { cookie, 'x-forwarded-for': ip } })))
      .json() as { session: { id: string } };
    return { user, cookie, context: { userId: user.id, sessionId: session.session.id } satisfies portal.ClientContext };
  }
  /** An office with its session cookie, for the office route handlers when `secret` is the app's. */
  async function officeWithCookie(): Promise<{ office: Office; cookie: string }> {
    const attorney = await signup(`${randomUUID()}@office.test`);
    const found = await findOfficeForUser(testDb, attorney.user.id);
    assert.ok(found);
    return { office: { ...attorney.context, officeId: found.officeId }, cookie: attorney.cookie };
  }
  async function office(): Promise<Office> {
    return (await officeWithCookie()).office;
  }
  async function client(context: Office, name = 'Cliente Maria') {
    const { client: { id } } = await agenda.createClient(context, { name, email: `${randomUUID()}@client.test`, stage: 'active' });
    return id;
  }
  /** A client with an accepted portal access; the person signs up through the invitation. */
  async function enroll(context: Office, email = `${randomUUID()}@client.test`): Promise<PortalClient> {
    const clientId = await client(context);
    const invited = await portal.invitePortal(context, { clientId, email, version: 0 });
    const token = invited.invitationPath.split('/').at(-1)!;
    const person = await withClientRegistration(token, () => signup(email, 'portal'));
    assert.ok(invited.access);
    return { clientId, email, accessId: invited.access.id, client: person.context, userId: person.user.id, cookie: person.cookie };
  }
  /** Invites the same access again with another address and lets that person accept it. */
  async function reinvite(context: Office, clientId: string, email = `${randomUUID()}@client.test`) {
    const current = await portal.managePortal(context, clientId);
    assert.ok(current.access);
    const invited = await portal.invitePortal(context, { clientId, email, version: current.access.version });
    const token = invited.invitationPath.split('/').at(-1)!;
    const person = await withClientRegistration(token, () => signup(email, 'portal'));
    return { email, client: person.context, accessId: invited.access!.id, cookie: person.cookie };
  }
  async function linkedCase(context: Office, clientId: string, name = 'Caso Maria') {
    const caseId = (await vaultService.createCase(context, { name })).case.id;
    await testDb.prepare('INSERT INTO crm_client_case(office_id,client_id,case_id) VALUES(?,?,?)').run(context.officeId, clientId, caseId);
    return caseId;
  }
  return { office, officeWithCookie, client, enroll, reinvite, linkedCase };
}

export async function pdfFile(name = 'contrato.pdf', text = `Contrato ${randomUUID()}`) {
  return new File([new Uint8Array(await sourcePdfBytes(text))], name, { type: 'application/pdf' });
}

/** A document of the Cofre in a case of the office. */
export async function vaultDocument(context: Office, file: File, caseName = 'Caso do Cofre') {
  const caseId = (await vaultService.createCase(context, { name: caseName })).case.id;
  const ref = await uploadsService.createUploadRef(context, file);
  const { document } = await vaultService.ingestUpload(context, { uploadRef: ref.id, scope: 'case', caseId });
  return document.id as string;
}

/** A saved Sig version written by the person (no agent run), which may leave the office. */
export async function sigArtifact(context: Office, title = 'Minuta de contrato', content = 'Cláusula primeira. As partes contratam.') {
  const id = randomUUID();
  await testDb.prepare(`INSERT INTO ai_artifact (id, office_id, user_id, title, content, version, kind) VALUES (?, ?, ?, ?, ?, 1, 'document')`)
    .run(id, context.officeId, context.userId, title, content);
  await testDb.prepare('INSERT INTO ai_artifact_version (artifact_id, version, title, content, user_id) VALUES (?, 1, ?, ?, ?)')
    .run(id, title, content, context.userId);
  return id;
}

export async function publishedPortalFile(context: Office, clientId: string, file: File) {
  return (await portal.publishPortalFile(context, clientId, file, randomUUID())).id;
}

export type SignerSpec = { name?: string; email?: string; order?: number; portalAccessId?: string | null; role?: 'client' | 'spouse' | 'witness' | 'lawyer' | 'other' };

/** One signature field per signer on page 1, plus the given extra fields. */
export function layout(signers: SignerSpec[], copyRecipients: { name: string; email: string }[] = []) {
  const rows = signers.map((signer, index) => ({
    id: randomUUID(), name: signer.name ?? `Signatário ${index + 1}`, email: signer.email ?? `${randomUUID()}@signer.test`,
    role: signer.role ?? (signer.portalAccessId ? 'client' as const : 'other' as const), order: signer.order ?? 0,
    portalAccessId: signer.portalAccessId ?? null,
  }));
  const fields = rows.map((signer, index) => ({
    id: randomUUID(), signerId: signer.id, type: 'signature' as const, page: 1, x: 0.1, y: 0.1 + index * 0.1, width: 0.3, height: 0.05, required: true,
  }));
  return { signers: rows, fields, copyRecipients: copyRecipients.map(recipient => ({ id: randomUUID(), ...recipient })) };
}
export type Layout = ReturnType<typeof layout>;

/** A draft from a fresh Cofre PDF, laid out and, unless `send` is false, sent. */
export async function sentEnvelope(context: Office, clientId: string, signers: SignerSpec[],
  options: { portalAccessId?: string; send?: boolean; caseId?: string; expiresAt?: string | null; copyRecipients?: { name: string; email: string }[] } = {}) {
  const documentId = await vaultDocument(context, await pdfFile());
  const created = await createSignEnvelope(context, {
    title: 'Contrato de honorários', clientId, caseId: options.caseId ?? null, portalAccessId: options.portalAccessId ?? null,
    expiresAt: options.expiresAt ?? null, source: { kind: 'vault', documentId },
  });
  const plan = layout(signers, options.copyRecipients);
  const edited = await editSignEnvelope(context, created.id, { version: created.version, layout: plan });
  const envelope = options.send === false ? edited : await sendSignEnvelope(context, created.id, { version: edited.version });
  return { envelope, plan, key: { officeId: context.officeId, envelopeId: created.id }, sha256: created.source.sha256 };
}

/** Signs as an external signer through the shared signing core, as the e-mail code realm does. */
export function signAsExternal(key: { officeId: string; envelopeId: string }, signer: Layout['signers'][number], field: Layout['fields'][number], sourceSha256: string) {
  return recordSignerAction(async () => ({ ...key, signerId: signer.id, method: 'email_code' as const }), {
    action: 'sign', consent: true, sourceSha256, fields: [{ kind: 'text', fieldId: field.id, value: signer.name }],
  });
}

export function fieldOf(plan: Layout, signerId: string) {
  const field = plan.fields.find(row => row.signerId === signerId);
  assert.ok(field);
  return field;
}

export function trail(key: { officeId: string; envelopeId: string }) {
  return readSignAudit(database, key);
}

export async function signRows(officeId: string) {
  const tables = ['sign_envelope', 'sign_signer', 'sign_field', 'sign_copy_recipient', 'sign_audit_event', 'sign_finalization_job', 'sign_download_token', 'sign_email_code'];
  const counts: Record<string, number> = {};
  for (const table of tables) {
    counts[table] = (await testDb.prepare(`SELECT count(*)::int AS n FROM ${table} WHERE office_id=?`).get<{ n: number }>(officeId))!.n;
  }
  return counts;
}

/**
 * A recording storage that the Node processor also sees. tsx compiles these files to CommonJS, but
 * processor.ts reaches processor-node through a native import(), which loads a second (ESM) copy of
 * the storage module with its own cached instance. Both copies get the same wrapper.
 */
export async function sharedRecordingStorage(root: string) {
  const storage = recordingStorage(root);
  const esm = await import('../../src/lib/storage');
  esm.resetObjectStorageForTests(await objectStorage());
  return storage;
}

/** Replaces an object; the local backend refuses to overwrite. */
export async function replaceObject(storage: Awaited<ReturnType<typeof sharedRecordingStorage>>, key: string, bytes: Uint8Array) {
  await storage.remove(key);
  await storage.store(key, bytes);
}

/** Polls the database until the condition holds; for runners paused in another promise. */
export async function until(check: () => Promise<boolean>, label: string, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (!await check()) {
    if (Date.now() > deadline) throw new Error(`Tempo esgotado esperando: ${label}`);
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}
