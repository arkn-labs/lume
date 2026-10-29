import { fixtureSession } from './session-fixture';
import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { invite, respond, changeAccess, collaborationOverview, invitationForToken } from '../src/lib/collaboration/service';
import { caseAccess, contextForCase, documentAccess } from '../src/lib/collaboration/access';
import { runCapability } from '../src/lib/agent-tools';
import { createVaultFolder } from '../src/lib/vault';
import { assertCapabilityAllowed, type WorkspaceContext } from '../src/lib/application/context';
import { ensureOfficeForUser } from '../src/lib/offices';
import { getKnowledgeSource } from '../src/lib/application/knowledge-service';
import { authorizedCanvasResource } from '../src/lib/canvas-resources';
import { openResource } from '../src/lib/application/ui-service';

type Folder = { id: string; visibility: string; owned: boolean; memberIds: string[] };

async function fixture() {
  async function user(name: string) {
    const id = randomUUID(); const email = `${id}@collaboration.test`;
    await db.prepare('INSERT INTO "user"(id,name,email) VALUES(?,?,?)').run(id, name, email);
    const office = await ensureOfficeForUser(db, { id, officeName: `${name} Advocacia` });
    return { id, email, context: { userId: id, officeId: office.officeId, sessionId: await fixtureSession(id) } satisfies WorkspaceContext };
  }
  const owner = await user('Ana'); const guest = await user('Bia'); const stranger = await user('Clara');
  async function createCase(name: string) {
    const id = randomUUID();
    await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(id, owner.context.officeId, name, owner.id);
    return id;
  }
  const shared = await createCase('Caso compartilhado'); const privateCase = await createCase('Caso sigiloso');
  async function document(caseId: string | null, name: string, folderId: string | null = null, createdBy = owner.id) {
    const id = randomUUID();
    await db.prepare(`INSERT INTO vault_document(id,office_id,case_id,folder_id,scope,original_name,stored_name,mime_type,byte_size,sha256,status,created_by)
      VALUES(?,?,?,?,?,?,?,'text/plain',12,?,'ready',?)`).run(id, owner.context.officeId, caseId, folderId, caseId ? 'case' : 'library', name, `${id}.txt`, 'a'.repeat(64), createdBy);
    await db.prepare('INSERT INTO vault_document_chunk(id,document_id,office_id,ordinal,stable_reference,content) VALUES(?,?,?,0,?,?)')
      .run(randomUUID(), id, owner.context.officeId, 'página:1', `Contrato de colaboração ${name}`);
    await db.prepare('INSERT INTO vault_document_version(id,office_id,document_id,version,original_name,stored_name,mime_type,byte_size,sha256,created_by,is_active) SELECT ?,office_id,id,1,original_name,stored_name,mime_type,byte_size,sha256,created_by,1 FROM vault_document WHERE id=?').run(randomUUID(),id);
    await db.prepare('UPDATE vault_document SET extracted_version=1,extracted_sha256=sha256 WHERE id=?').run(id);
    return id;
  }
  const sharedDoc = await document(shared, 'Documento autorizado'); const privateDoc = await document(privateCase, 'Segredo de outro caso'); const library = await document(null, 'Biblioteca privada');
  async function associate(a: typeof owner, b: typeof owner) {
    const invitation = await invite(a.context, { email: b.email });
    await respond(b.context, invitation.id, true);
  }
  async function grant(person = guest) {
    await associate(owner, person);
    await changeAccess(owner.context, { action: 'participant', caseId: shared, userId: person.id, add: true });
  }
  return { owner, guest, stranger, shared, privateCase, sharedDoc, privateDoc, library, document, associate, grant };
}

test('canvas keeps artifacts private and rejects stale office membership and non-canvas URLs', async () => {
  const f = await fixture(); await f.grant();
  const artifactId = randomUUID();
  await db.prepare("INSERT INTO ai_artifact(id,office_id,user_id,title,content,kind) VALUES(?,?,?,'Minuta privada','Rascunho','document')").run(artifactId, f.owner.context.officeId, f.owner.id);
  assert.deepEqual(await openResource(f.owner.context, { resourceType: 'artifact', resourceId: artifactId }), { path: `/app/documents/${artifactId}`, title: 'Minuta privada' });
  await assert.rejects(openResource(f.guest.context, { resourceType: 'artifact', resourceId: artifactId }));
  await assert.rejects(authorizedCanvasResource(f.owner.context, 'https://example.com/app/vault'), { code: 'INVALID' });
  await db.prepare('DELETE FROM office_member WHERE user_id=?').run(f.owner.id);
  await assert.rejects(openResource(f.owner.context, { resourceType: 'artifact', resourceId: artifactId }), { code: 'FORBIDDEN' });
});

test('only the case owner includes participants, and only among their associates', async () => {
  const f = await fixture();
  await assert.rejects(changeAccess(f.owner.context, { action: 'participant', caseId: f.shared, userId: f.guest.id, add: true }), { code: 'FORBIDDEN' });
  await f.grant();
  await f.associate(f.guest, f.stranger);

  await assert.rejects(changeAccess(f.guest.context, { action: 'participant', caseId: f.shared, userId: f.stranger.id, add: true }), { code: 'FORBIDDEN' });
  await assert.rejects(changeAccess(f.owner.context, { action: 'participant', caseId: f.shared, userId: f.guest.id, add: true }), { code: 'CONFLICT' });
  const overview = await collaborationOverview(f.guest.context, f.shared);
  assert.equal(overview.isOwner, false); assert.equal(overview.owner?.id, f.owner.id);
  assert.deepEqual(overview.participants.map(p => p.id), [f.guest.id]);
  assert.equal(overview.history.length, 0);
});

test('removing a participant or ending the association takes effect on the next operation', async () => {
  const f = await fixture(); await f.grant();
  const stale = await contextForCase(f.guest.context, f.shared);
  await changeAccess(f.owner.context, { action: 'participant', caseId: f.shared, userId: f.guest.id, add: false });
  await assert.rejects(assertCapabilityAllowed(stale, 'k5_knowledge_search'));
  await assert.rejects(runCapability(f.guest.context, 'k5_vault_download_document', { documentId: f.sharedDoc }));

  await changeAccess(f.owner.context, { action: 'participant', caseId: f.shared, userId: f.guest.id, add: true });

  await changeAccess(f.guest.context, { action: 'participant', caseId: f.shared, userId: f.guest.id, add: false });
  await assert.rejects(caseAccess(f.guest.id, f.shared));
  await changeAccess(f.owner.context, { action: 'participant', caseId: f.shared, userId: f.guest.id, add: true });
  const theirCase = randomUUID();
  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(theirCase, f.guest.context.officeId, 'Caso da Bia', f.guest.id);
  await changeAccess(f.guest.context, { action: 'participant', caseId: theirCase, userId: f.owner.id, add: true });
  await changeAccess(f.guest.context, { action: 'associate', userId: f.owner.id });
  await assert.rejects(caseAccess(f.guest.id, f.shared));
  await assert.rejects(caseAccess(f.owner.id, theirCase));
  assert.equal((await collaborationOverview(f.owner.context)).associates.length, 0);
});

test('a shared-case scope refuses another case with guidance to not retry', async () => {
  const f = await fixture(); await f.grant();
  const scoped = await contextForCase(f.guest.context, f.shared);
  await assert.rejects(contextForCase(scoped, f.privateCase), (error: unknown) =>
    error instanceof Error && 'code' in error && error.code === 'FORBIDDEN'
    && /restrita ao caso compartilhado/.test(error.message) && /Não tente de novo/.test(error.message));
});

test('the agent reuses its own folder with the same name instead of duplicating it', async () => {
  const f = await fixture();
  const agent = { ...f.owner.context, invocation: 'agent' as const };
  const first = await createVaultFolder(f.owner.context.officeId, f.owner.id, f.shared, 'Particular', null, { visibility: 'private' }, agent);
  const again = await createVaultFolder(f.owner.context.officeId, f.owner.id, f.shared, 'Particular', null, { visibility: 'private' }, agent);
  assert.equal(again.id, first.id);
  await assert.rejects(
    createVaultFolder(f.owner.context.officeId, f.owner.id, f.shared, 'Particular', null, { visibility: 'public' }, agent),
    /já tem uma pasta com esse nome/,
  );
  await assert.rejects(
    createVaultFolder(f.owner.context.officeId, f.owner.id, f.shared, 'Particular', null, { visibility: 'private' }),
    /já tem uma pasta com esse nome/,
  );
});

test('a private folder is visible only to its creator, not even to the case owner', async () => {
  const f = await fixture(); await f.grant();
  const { folder } = await runCapability(f.guest.context, 'k5_vault_create_folder', { caseId: f.shared, name: 'Rascunhos', visibility: 'private' }) as { folder: Folder };
  assert.equal(folder.visibility, 'private'); assert.equal(folder.owned, true);
  const hidden = await f.document(f.shared, 'Estratégia reservada', folder.id, f.guest.id);
  const { folder: inner } = await runCapability(f.guest.context, 'k5_vault_create_folder', { caseId: f.shared, name: 'Aberta por dentro', parentId: folder.id }) as { folder: Folder };
  const nested = await f.document(f.shared, 'Anexo reservado', inner.id, f.guest.id);

  const guestDocs = await runCapability(f.guest.context, 'k5_vault_list_documents', { caseId: f.shared }) as { documents: { id: string }[] };
  assert.deepEqual(new Set(guestDocs.documents.map(d => d.id)), new Set([f.sharedDoc, hidden, nested]));

  const ownerFolders = await runCapability(f.owner.context, 'k5_vault_list_folders', { caseId: f.shared }) as { folders: Folder[] };
  assert.equal(ownerFolders.folders.length, 0);
  const ownerDocs = await runCapability(f.owner.context, 'k5_vault_list_documents', { caseId: f.shared }) as { documents: { id: string }[]; total: number };
  assert.deepEqual(ownerDocs.documents.map(d => d.id), [f.sharedDoc]); assert.equal(ownerDocs.total, 1);
  for (const id of [hidden, nested]) {
    await assert.rejects(runCapability(f.owner.context, 'k5_vault_get_document', { documentId: id }), { code: 'NOT_FOUND' });
    await assert.rejects(documentAccess(f.owner.context, id), { code: 'NOT_FOUND' });
  }

  await assert.rejects(runCapability(f.owner.context, 'k5_vault_list_folders', { caseId: f.shared, parentId: inner.id }), { code: 'NOT_FOUND' });
  const search = await runCapability(f.owner.context, 'k5_knowledge_search', { query: 'Contrato' }) as { sources: { documentId: string }[] };
  assert.ok(search.sources.every(s => s.documentId !== hidden && s.documentId !== nested));
  await assert.rejects(runCapability(f.owner.context, 'k5_knowledge_search', { query: 'Contrato', documentIds: [hidden] }));

  await assert.rejects(runCapability(f.owner.context, 'k5_vault_update_folder_access', { folderId: folder.id, visibility: 'public' }));
  await assert.rejects(runCapability(f.owner.context, 'k5_vault_create_folder', { caseId: f.shared, name: 'Intrusa', parentId: folder.id }));
  await assert.rejects(runCapability(f.owner.context, 'k5_vault_update_document', { documentId: f.sharedDoc, folderId: folder.id }));

  await runCapability(f.guest.context, 'k5_vault_update_folder_access', { folderId: folder.id, visibility: 'public' });
  const now = await runCapability(f.owner.context, 'k5_vault_list_documents', { caseId: f.shared }) as { documents: { id: string }[] };
  assert.deepEqual(new Set(now.documents.map(d => d.id)), new Set([f.sharedDoc, hidden, nested]));
});

test('a restricted folder admits only the people its creator chose among the case participants', async () => {
  const f = await fixture(); await f.grant(); await f.grant(f.stranger);
  await assert.rejects(runCapability(f.guest.context, 'k5_vault_create_folder', { caseId: f.shared, name: 'Sem ninguém', visibility: 'restricted', memberIds: [] }));
  const outsider = randomUUID(); await db.prepare('INSERT INTO "user"(id,name,email) VALUES(?,?,?)').run(outsider, 'Fora', `${outsider}@test.test`);
  await assert.rejects(runCapability(f.guest.context, 'k5_vault_create_folder', { caseId: f.shared, name: 'Com estranho', visibility: 'restricted', memberIds: [outsider] }));
  const { folder } = await runCapability(f.guest.context, 'k5_vault_create_folder', { caseId: f.shared, name: 'Só com a Ana', visibility: 'restricted', memberIds: [f.owner.id] }) as { folder: Folder };
  assert.deepEqual(folder.memberIds, [f.owner.id]);
  const inside = await f.document(f.shared, 'Parecer restrito', folder.id, f.guest.id);
  const ownerView = await runCapability(f.owner.context, 'k5_vault_list_folders', { caseId: f.shared }) as { folders: Folder[] };
  assert.deepEqual(ownerView.folders.map(item => [item.id, item.owned, item.memberIds]), [[folder.id, false, []]]);
  assert.ok(await runCapability(f.owner.context, 'k5_vault_get_document', { documentId: inside }));
  await assert.rejects(runCapability(f.stranger.context, 'k5_vault_get_document', { documentId: inside }), { code: 'NOT_FOUND' });
  const strangerView = await runCapability(f.stranger.context, 'k5_vault_list_folders', { caseId: f.shared }) as { folders: Folder[] };
  assert.equal(strangerView.folders.length, 0);

  await assert.rejects(runCapability(f.owner.context, 'k5_vault_update_folder_access', { folderId: folder.id, visibility: 'public' }), { code: 'FORBIDDEN' });
  await runCapability(f.guest.context, 'k5_vault_update_folder_access', { folderId: folder.id, visibility: 'restricted', memberIds: [f.stranger.id] });
  await assert.rejects(runCapability(f.owner.context, 'k5_vault_get_document', { documentId: inside }), { code: 'NOT_FOUND' });
  assert.ok(await runCapability(f.stranger.context, 'k5_vault_get_document', { documentId: inside }));
});

test('unknown address needs the secret link, and expired/cancelled invitations cannot grant access', async () => {
  const f = await fixture(); const email = `${randomUUID()}@new-user.test`;
  const invitation = await invite(f.owner.context, { email });
  assert.equal(invitation.deliveredInApp, false);
  const id = randomUUID(); await db.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(id, email, 'Nova pessoa');
  const office = await ensureOfficeForUser(db, { id, officeName: 'Escritório pessoal' });
  const context: WorkspaceContext = { userId: id, officeId: office.officeId };
  await assert.rejects(respond(context, invitation.id, true));
  const token = invitation.path.split('/').at(-1)!;
  assert.ok(await invitationForToken(id, token));
  await assert.rejects(invitationForToken(f.stranger.id, token));
  await respond(context, invitation.id, true, token);
  assert.deepEqual((await collaborationOverview(context)).associates.map(p => p.id), [f.owner.id]);
  const expiring = await invite(f.owner.context, { email: f.guest.email });
  await db.prepare("UPDATE collaboration_invitation SET expires_at=CURRENT_TIMESTAMP - INTERVAL '1 second' WHERE id=?").run(expiring.id);
  await assert.rejects(respond(f.guest.context, expiring.id, true));
  const cancelled = await invite(f.owner.context, { email: f.guest.email });
  await assert.rejects(changeAccess(f.guest.context, { action: 'cancel', id: cancelled.id }));
  await changeAccess(f.owner.context, { action: 'cancel', id: cancelled.id });
  await assert.rejects(respond(f.guest.context, cancelled.id, true));
});

test('moving a source to another case revokes the participant access to it', async () => {
  const f = await fixture(); await f.grant();
  const staleScope = await contextForCase(f.guest.context, f.shared);
  await runCapability(f.owner.context, 'k5_vault_update_document', { documentId: f.sharedDoc, caseId: f.privateCase });
  await assert.rejects(getKnowledgeSource(staleScope, { documentId: f.sharedDoc, stableReference: 'página:1' }), { code: 'NOT_FOUND' });
  await assert.rejects(runCapability(f.guest.context, 'k5_vault_download_document', { documentId: f.sharedDoc }));
});

test('moving within a reserved ancestor preserves access without requiring its creator', async () => {
  const f = await fixture(); await f.grant(); await f.grant(f.stranger);
  const { folder } = await runCapability(f.guest.context, 'k5_vault_create_folder', { caseId: f.shared, name: 'Com Ana', visibility: 'restricted', memberIds: [f.owner.id] }) as { folder: Folder };
  const doc = await f.document(f.shared, 'Parecer', folder.id, f.guest.id);
  const { folder: inner } = await runCapability(f.owner.context, 'k5_vault_create_folder', { caseId: f.shared, parentId: folder.id, name: 'Peças' }) as { folder: Folder };
  await runCapability(f.owner.context, 'k5_vault_update_document', { documentId: doc, folderId: inner.id });
  await runCapability(f.owner.context, 'k5_vault_update_document', { documentId: doc, folderId: folder.id });
  await assert.rejects(runCapability(f.stranger.context, 'k5_vault_get_document', { documentId: doc }), { code: 'NOT_FOUND' });
});
