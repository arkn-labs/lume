import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDb as db } from './test-setup';
import type { WorkspaceContext } from '../src/lib/application/context';
import { createDriveFolder, deleteDriveFolder, listDrive, moveDriveItem, updateDriveFolder } from '../src/lib/application/drive-service';
import { createPrivateDocument } from '../src/lib/documents/service';
import { artifactPolicy, personPolicy } from '../src/lib/content-policy';
import { DRIVE_MAX_DEPTH } from '../src/lib/drive';

async function office(name: string): Promise<WorkspaceContext> {
  const context = { userId: randomUUID(), officeId: randomUUID() };
  await db.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(context.officeId, name);
  await db.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(context.userId, `${context.userId}@example.test`, `Advogado ${name}`);
  await db.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), context.officeId, context.userId);
  return context;
}

/** A Library file as ingestion leaves it, with no policy of its own: visible to its office only. */
async function libraryFile(context: WorkspaceContext, name: string) {
  const id = randomUUID();
  await db.prepare(`INSERT INTO vault_document(id,office_id,scope,original_name,stored_name,mime_type,byte_size,sha256,status,created_by)
    VALUES(?,?,'library',?,?,'application/pdf',10,'sha','ready',?)`).run(id, context.officeId, name, `stored-${id}`, context.userId);
  await db.prepare(`INSERT INTO vault_document_version(id,office_id,document_id,version,original_name,stored_name,mime_type,byte_size,sha256,created_by,is_active)
    SELECT ?,office_id,id,1,original_name,stored_name,mime_type,byte_size,sha256,created_by,1 FROM vault_document WHERE id=?`).run(randomUUID(), id);
  return id;
}

async function caseOf(context: WorkspaceContext, name: string) {
  const id = randomUUID();
  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(id, context.officeId, name, context.userId);
  return id;
}

async function share(owner: WorkspaceContext, guest: WorkspaceContext, caseId: string) {
  await db.prepare('INSERT INTO case_participant(office_id,case_id,user_id,invited_by) VALUES(?,?,?,?)').run(owner.officeId, caseId, guest.userId, owner.userId);
}

const visible = async (documentId: string, userId: string) =>
  (await db.prepare('SELECT lume_vault_visible(?,?) AS v').get<{ v: boolean }>(documentId, userId))?.v;

test('office B cannot list, rename, delete or move into office A Drive folders', async () => {
  const a = await office('Escritório A'), b = await office('Escritório B');
  const folder = await createDriveFolder(a, { name: 'Contratos', parentId: null });
  const fileB = await libraryFile(b, 'b.pdf');
  await assert.rejects(listDrive(b, { tab: 'meu-drive', folderId: folder.id }), { code: 'NOT_FOUND' });
  await assert.rejects(updateDriveFolder(b, folder.id, { name: 'Tomada' }), { code: 'NOT_FOUND' });
  await assert.rejects(deleteDriveFolder(b, folder.id), { code: 'NOT_FOUND' });
  await assert.rejects(createDriveFolder(b, { name: 'Dentro', parentId: folder.id }), { code: 'NOT_FOUND' });
  await assert.rejects(moveDriveItem(b, { kind: 'file', id: fileB, folderId: folder.id }), { code: 'NOT_FOUND' });
  // Even straight SQL cannot point B's file at A's folder: the composite key binds the office.
  await assert.rejects(db.prepare('UPDATE vault_document SET drive_folder_id=? WHERE id=?').run(folder.id, fileB));
  // B's Drive root does not show A's folder.
  assert.ok(!(await listDrive(b, { tab: 'meu-drive' })).folders.some(entry => entry.id === folder.id));
  // B cannot move A's file or A's Lume document either.
  const fileA = await libraryFile(a, 'a.pdf');
  const docA = await createPrivateDocument(a, { title: 'Minuta A', content: 'Texto.' });
  const folderB = await createDriveFolder(b, { name: 'Minha', parentId: null });
  await assert.rejects(moveDriveItem(b, { kind: 'file', id: fileA, folderId: folderB.id }), { code: 'NOT_FOUND' });
  await assert.rejects(moveDriveItem(b, { kind: 'lume-document', id: docA.id, folderId: folderB.id }), { code: 'NOT_FOUND' });
});

test('a case participant from another office never sees Meu Drive folders or their contents', async () => {
  const owner = await office('Dono'), guest = await office('Convidado');
  const caseId = await caseOf(owner, 'Caso compartilhado');
  await share(owner, guest, caseId);
  const folder = await createDriveFolder(owner, { name: 'Particular', parentId: null });
  const file = await libraryFile(owner, 'parecer.pdf');
  const document = await createPrivateDocument(owner, { title: 'Minuta', content: 'Rascunho.' });
  await moveDriveItem(owner, { kind: 'file', id: file, folderId: folder.id });
  await moveDriveItem(owner, { kind: 'lume-document', id: document.id, folderId: folder.id });

  for (const tab of ['meu-drive', 'casos', 'compartilhados', 'recentes'] as const) {
    const listing = await listDrive(guest, { tab });
    assert.ok(!listing.folders.some(entry => entry.id === folder.id), tab);
    assert.ok(!listing.items.some(item => item.id === file || item.id === document.id), tab);
  }
  await assert.rejects(listDrive(guest, { tab: 'meu-drive', folderId: folder.id }), { code: 'NOT_FOUND' });
  assert.equal(await visible(file, guest.userId), false);
  assert.equal(await visible(file, owner.userId), true);
  // The guest does see the shared case, with the owner's office name.
  const shared = await listDrive(guest, { tab: 'compartilhados' });
  const entry = shared.folders.find(item => item.id === caseId);
  assert.ok(entry && entry.kind === 'case' && entry.meta.ownerOfficeName === 'Dono');
});

test('moving into a folder never shares: access, policy and participants are unchanged', async () => {
  const owner = await office('Dono'), guest = await office('Associado');
  const caseId = await caseOf(owner, 'Caso');
  await share(owner, guest, caseId);
  const folder = await createDriveFolder(owner, { name: 'Pasta', parentId: null });
  const file = await libraryFile(owner, 'contrato.pdf');
  const source = personPolicy('Caso', 'Texto');
  source.guards = [{ kind: 'case', id: caseId }];
  const document = await createPrivateDocument(owner, { title: 'Minuta do caso', content: 'Texto.', sources: [source] });
  const before = await db.prepare('SELECT content_policy FROM ai_artifact WHERE id=?').get<{ content_policy: unknown }>(document.id);
  const shares = async () => Number((await db.prepare('SELECT count(*) AS n FROM vault_document_share').get<{ n: string }>())?.n);
  const sharesBefore = await shares();

  await moveDriveItem(owner, { kind: 'file', id: file, folderId: folder.id });
  await moveDriveItem(owner, { kind: 'lume-document', id: document.id, folderId: folder.id });

  assert.equal(await visible(file, guest.userId), false);
  assert.deepEqual((await db.prepare('SELECT content_policy FROM ai_artifact WHERE id=?').get<{ content_policy: unknown }>(document.id))?.content_policy, before?.content_policy);
  assert.equal(await shares(), sharesBefore);
  // The Lume document stays private to its author, even for a participant of the case it cites.
  await assert.rejects(artifactPolicy(guest, document.id), { code: 'NOT_FOUND' });
  await assert.rejects(moveDriveItem(guest, { kind: 'lume-document', id: document.id, folderId: null }), { code: 'NOT_FOUND' });
  // And it is not released to the case by being organized.
  const listing = await listDrive(owner, { tab: 'meu-drive', folderId: folder.id });
  assert.equal(listing.items.find(item => item.id === document.id)?.released, false);
  assert.equal(Number((await db.prepare('SELECT count(*) AS n FROM case_page WHERE source_artifact_id=?').get<{ n: string }>(document.id))?.n), 0);
});

test('a Lume document hidden by its own policy is neither listed nor movable', async () => {
  const owner = await office('Dono');
  const caseId = await caseOf(owner, 'Caso');
  const source = personPolicy('Caso', 'Texto');
  source.guards = [{ kind: 'case', id: caseId }];
  const document = await createPrivateDocument(owner, { title: 'Minuta do caso', content: 'Texto.', sources: [source] });
  assert.ok((await listDrive(owner, { tab: 'meu-drive' })).items.some(item => item.id === document.id));
  await db.prepare('UPDATE vault_case SET deleted_at=CURRENT_TIMESTAMP WHERE id=?').run(caseId);
  assert.ok(!(await listDrive(owner, { tab: 'meu-drive' })).items.some(item => item.id === document.id));
  assert.ok(!(await listDrive(owner, { tab: 'recentes' })).items.some(item => item.id === document.id));
  await assert.rejects(moveDriveItem(owner, { kind: 'lume-document', id: document.id, folderId: null }), { code: 'NOT_FOUND' });
});

test('folders nest up to the depth limit, never into themselves', async () => {
  const context = await office('Profundo');
  let parentId: string | null = null;
  const chain: string[] = [];
  for (let level = 1; level <= DRIVE_MAX_DEPTH; level++) {
    const folder: { id: string } = await createDriveFolder(context, { name: `Nível ${level}`, parentId });
    chain.push(folder.id);
    parentId = folder.id;
  }
  await assert.rejects(createDriveFolder(context, { name: 'Fundo demais', parentId }), { code: 'CONFLICT' });
  // The database refuses it too, even without the service.
  await assert.rejects(db.prepare('INSERT INTO drive_folder(id,office_id,parent_id,name,created_by) VALUES(?,?,?,?,?)')
    .run(randomUUID(), context.officeId, parentId, 'Direto', context.userId));
  // Moving a two-level subtree under level 7 would make level 9.
  const top = await createDriveFolder(context, { name: 'Solta', parentId: null });
  await createDriveFolder(context, { name: 'Filha', parentId: top.id });
  await assert.rejects(updateDriveFolder(context, top.id, { parentId: chain[DRIVE_MAX_DEPTH - 2] }), { code: 'CONFLICT' });
  await updateDriveFolder(context, top.id, { parentId: chain[DRIVE_MAX_DEPTH - 3] });
  // A folder cannot go inside its own subtree.
  await assert.rejects(updateDriveFolder(context, chain[0], { parentId: chain[3] }), { code: 'CONFLICT' });
  await assert.rejects(db.prepare('UPDATE drive_folder SET parent_id=? WHERE id=?').run(chain[3], chain[0]));
  const path = (await listDrive(context, { tab: 'meu-drive', folderId: chain[2] })).path;
  assert.deepEqual(path.map(crumb => crumb.id), chain.slice(0, 3));
});

test('names are unique per level, and only an empty folder is removed', async () => {
  const context = await office('Organizado');
  const folder = await createDriveFolder(context, { name: 'Contratos', parentId: null });
  await assert.rejects(createDriveFolder(context, { name: 'contratos', parentId: null }), { code: 'CONFLICT' });
  const child = await createDriveFolder(context, { name: 'Contratos', parentId: folder.id });
  await assert.rejects(deleteDriveFolder(context, folder.id), { code: 'CONFLICT' });
  await deleteDriveFolder(context, child.id);

  const file = await libraryFile(context, 'a.pdf');
  await moveDriveItem(context, { kind: 'file', id: file, folderId: folder.id });
  await assert.rejects(deleteDriveFolder(context, folder.id), { code: 'CONFLICT' });
  await assert.rejects(db.prepare('UPDATE drive_folder SET deleted_at=CURRENT_TIMESTAMP WHERE id=?').run(folder.id));
  await moveDriveItem(context, { kind: 'file', id: file, folderId: null });

  const document = await createPrivateDocument(context, { title: 'Nota', content: 'Texto.' });
  await moveDriveItem(context, { kind: 'lume-document', id: document.id, folderId: folder.id });
  await assert.rejects(deleteDriveFolder(context, folder.id), { code: 'CONFLICT' });
  await moveDriveItem(context, { kind: 'lume-document', id: document.id, folderId: null });

  await deleteDriveFolder(context, folder.id);
  assert.ok(await db.prepare('SELECT 1 FROM drive_folder WHERE id=? AND deleted_at IS NOT NULL').get(folder.id));
  await assert.rejects(moveDriveItem(context, { kind: 'file', id: file, folderId: folder.id }), { code: 'NOT_FOUND' });
  await assert.rejects(db.prepare('UPDATE vault_document SET drive_folder_id=? WHERE id=?').run(folder.id, file));
  // The name is free again once the folder is removed.
  await createDriveFolder(context, { name: 'Contratos', parentId: null });
});

test('a file that goes to a case leaves the Drive; a case file cannot be placed in it', async () => {
  const context = await office('Mudança');
  const caseId = await caseOf(context, 'Caso');
  const folder = await createDriveFolder(context, { name: 'Pasta', parentId: null });
  const file = await libraryFile(context, 'a.pdf');
  await moveDriveItem(context, { kind: 'file', id: file, folderId: folder.id });
  await db.prepare("UPDATE vault_document SET case_id=?,scope='case' WHERE id=?").run(caseId, file);
  assert.equal((await db.prepare('SELECT drive_folder_id FROM vault_document WHERE id=?').get<{ drive_folder_id: string | null }>(file))?.drive_folder_id, null);
  await assert.rejects(moveDriveItem(context, { kind: 'file', id: file, folderId: folder.id }), { code: 'NOT_FOUND' });
  await assert.rejects(db.prepare('UPDATE vault_document SET drive_folder_id=? WHERE id=?').run(folder.id, file));
});

test('listing shape per tab, with case meta and the released flag', async () => {
  const owner = await office('Escritório Silva'), associate = await office('Escritório Souza');
  const caseId = await caseOf(owner, 'Ação de cobrança');
  await share(owner, associate, caseId);
  const theirCase = await caseOf(associate, 'Caso do Souza');
  await share(associate, owner, theirCase);
  for (const [due, status] of [['2026-11-10', 'pending'], [null, 'in_progress'], ['2026-11-01', 'completed']] as const) {
    await db.prepare(`INSERT INTO agenda_activity(id,office_id,kind,title,status,due_on,case_id,created_by,created_at,updated_at)
      VALUES(?,?,'task',?,?,?,?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`).run(randomUUID(), owner.officeId, `Tarefa ${status}`, status, due, caseId, owner.userId);
  }
  const folder = await createDriveFolder(owner, { name: 'Modelos', parentId: null });
  const file = await libraryFile(owner, 'modelo.pdf');
  await moveDriveItem(owner, { kind: 'file', id: file, folderId: folder.id });
  const rootFile = await libraryFile(owner, 'solto.pdf');
  const released = await createPrivateDocument(owner, { title: 'Liberada', content: 'Texto liberado.' });
  const kept = await createPrivateDocument(owner, { title: 'Particular', content: 'Texto particular.' });
  const pagePolicy = personPolicy('Liberada', 'Texto liberado.');
  await db.prepare(`INSERT INTO case_page(id,office_id,case_id,title,content,content_policy,created_by,source_artifact_id)
    VALUES(?,?,?,?,?,?::jsonb,?,?)`).run(randomUUID(), owner.officeId, caseId, 'Liberada', 'Texto liberado.', JSON.stringify(pagePolicy), owner.userId, released.id);

  const root = await listDrive(owner, { tab: 'meu-drive' });
  assert.deepEqual(root.path, []);
  const driveEntry = root.folders.find(entry => entry.id === folder.id);
  assert.ok(driveEntry && driveEntry.kind === 'drive-folder');
  assert.deepEqual(driveEntry.meta, { folderCount: 0, itemCount: 1 });
  assert.equal(driveEntry.href, `/app/drive?folderId=${folder.id}`);
  const caseEntry = root.folders.find(entry => entry.id === caseId);
  assert.ok(caseEntry && caseEntry.kind === 'case');
  assert.deepEqual(caseEntry.meta, { openTasks: 2, openDeadlines: 1, participants: 1 });
  assert.equal(caseEntry.href, `/app/vault/cases/${caseId}`);
  assert.ok(!root.folders.some(entry => entry.id === theirCase), 'Meu Drive lists only the office own cases');
  assert.ok(root.items.some(item => item.id === rootFile && item.kind === 'file' && item.mediaType === 'application/pdf'));
  assert.ok(!root.items.some(item => item.id === file), 'a file in a folder is not at the root');
  assert.equal(root.items.find(item => item.id === released.id)?.released, true);
  assert.equal(root.items.find(item => item.id === kept.id)?.released, false);
  assert.equal(root.items.find(item => item.id === kept.id)?.private, true);

  const inside = await listDrive(owner, { tab: 'meu-drive', folderId: folder.id });
  assert.deepEqual(inside.path, [{ id: folder.id, name: 'Modelos' }]);
  assert.deepEqual(inside.items.map(item => item.id), [file]);
  assert.deepEqual(inside.folders, []);

  const cases = await listDrive(owner, { tab: 'casos' });
  assert.deepEqual(cases.folders.map(entry => entry.id), [caseId]);
  assert.deepEqual(cases.items, []);
  await assert.rejects(listDrive(owner, { tab: 'casos', folderId: folder.id }), { code: 'INVALID' });

  const shared = await listDrive(owner, { tab: 'compartilhados' });
  const sharedCase = shared.folders.find(entry => entry.id === theirCase);
  assert.ok(sharedCase && sharedCase.kind === 'case' && sharedCase.meta.ownerOfficeName === 'Escritório Souza');
  assert.ok(!shared.folders.some(entry => entry.id === caseId));

  const recent = await listDrive(owner, { tab: 'recentes', limit: 3 });
  assert.equal(recent.items.length, 3);
  assert.equal(recent.hasMore, true);
  const sorted = [...recent.items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
  assert.deepEqual(recent.items, sorted);
  const all = await listDrive(owner, { tab: 'recentes', limit: 50 });
  assert.ok(all.items.some(item => item.kind === 'case-page'));
  assert.ok(all.items.some(item => item.id === file), 'Recentes reaches files inside Drive folders');
});

test('a guest case scope cannot open the Drive', async () => {
  const owner = await office('Dono'), guest = await office('Convidado');
  const caseId = await caseOf(owner, 'Caso');
  await share(owner, guest, caseId);
  const scoped: WorkspaceContext = { ...guest, officeId: owner.officeId, caseScope: { caseId, homeOfficeId: guest.officeId } };
  await assert.rejects(listDrive(scoped, { tab: 'meu-drive' }), { code: 'FORBIDDEN' });
  await assert.rejects(createDriveFolder(scoped, { name: 'Intrusa', parentId: null }), { code: 'FORBIDDEN' });
});
