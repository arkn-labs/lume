import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDb as db } from './test-setup';
import type { WorkspaceContext } from '../src/lib/application/context';
import { createDriveFolder, deleteDriveFolder, listDrive, moveDriveItem, updateDriveFolder } from '../src/lib/application/drive-service';
import { createPrivateDocument } from '../src/lib/documents/service';
import { artifactPolicy, personPolicy } from '../src/lib/content-policy';
import { DRIVE_MAX_DEPTH, encodeDriveCursor, newestFirst, type DriveItem, type DriveListQuery } from '../src/lib/drive';
import { CapabilityError, statusForCapabilityError } from '../src/lib/capabilities/errors';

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

async function caseFile(context: WorkspaceContext, name: string, caseId: string) {
  const id = randomUUID();
  await db.prepare(`INSERT INTO vault_document(id,office_id,scope,case_id,original_name,stored_name,mime_type,byte_size,sha256,status,created_by)
    VALUES(?,?,'case',?,?,?,'application/pdf',10,'sha','ready',?)`).run(id, context.officeId, caseId, name, `stored-${id}`, context.userId);
  await db.prepare(`INSERT INTO vault_document_version(id,office_id,document_id,version,original_name,stored_name,mime_type,byte_size,sha256,created_by,is_active)
    SELECT ?,office_id,id,1,original_name,stored_name,mime_type,byte_size,sha256,created_by,1 FROM vault_document WHERE id=?`).run(randomUUID(), id);
  return id;
}

async function shareFile(owner: WorkspaceContext, recipient: WorkspaceContext, documentId: string, caseId: string | null, createdAt: string) {
  const id = randomUUID(), threadId = randomUUID();
  const version = await db.prepare('SELECT id FROM vault_document_version WHERE document_id=? AND version=1').get<{ id: string }>(documentId);
  assert.ok(version);
  await db.prepare('INSERT INTO personal_thread(id,created_by) VALUES(?,?)').run(threadId, owner.userId);
  const policy = JSON.stringify(personPolicy('Compartilhado', 'Texto.'));
  await db.prepare(`INSERT INTO vault_document_share(id,office_id,document_id,document_version_id,version,source_case_id,recipient_user_id,
      conversation_id,granted_by,state,access_policy,disclosure_policy,created_at)
    VALUES(?,?,?,?,1,?,?,?,?,'active',?::jsonb,?::jsonb,?)`)
    .run(id, owner.officeId, documentId, version.id, caseId, recipient.userId, threadId, owner.userId, policy, policy, createdAt);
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

async function walkItems(context: WorkspaceContext, query: DriveListQuery) {
  const items: DriveItem[] = [];
  let cursor: string | undefined;
  for (let pageNumber = 0; pageNumber < 20; pageNumber++) {
    const page = await listDrive(context, { ...query, limit: 2, ...(cursor ? { cursor } : {}) });
    assert.equal(page.hasMore, page.nextCursor !== null);
    if (cursor) assert.deepEqual(page.folders, [], 'folders and case entries belong only to the first page');
    items.push(...page.items);
    cursor = page.nextCursor ?? undefined;
    if (!cursor) return items;
  }
  assert.fail('Drive paging did not terminate');
}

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

  for (const tab of ['meu-drive', 'casos', 'arquivos', 'compartilhados', 'recentes'] as const) {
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

test('case pages and shared files are hidden when either policy loses a source', async () => {
  const owner = await office('Dono'), recipient = await office('Destinatário');
  const sourceCaseId = await caseOf(owner, 'Fonte');
  await share(owner, recipient, sourceCaseId);
  const pageCaseId = await caseOf(owner, 'Caso da nota');
  const pageId = randomUUID();
  const pagePolicy = personPolicy('Nota com fonte', 'Texto.');
  pagePolicy.guards = [{ kind: 'case', id: sourceCaseId }];
  await db.prepare(`INSERT INTO case_page(id,office_id,case_id,title,content,content_policy,created_by)
    VALUES(?,?,?,?,?,?::jsonb,?)`).run(pageId, owner.officeId, pageCaseId, 'Nota com fonte', 'Texto.', JSON.stringify(pagePolicy), owner.userId);

  const accessFile = await libraryFile(owner, 'acesso.pdf');
  const disclosureFile = await libraryFile(owner, 'divulgacao.pdf');
  const accessShare = await shareFile(owner, recipient, accessFile, null, '2026-10-29T10:00:00.000Z');
  const disclosureShare = await shareFile(owner, recipient, disclosureFile, null, '2026-10-29T10:00:01.000Z');
  const accessPolicy = personPolicy('Acesso', 'Texto.');
  accessPolicy.guards = [{ kind: 'case', id: sourceCaseId }];
  await db.prepare('UPDATE vault_document_share SET access_policy=?::jsonb WHERE id=?').run(JSON.stringify(accessPolicy), accessShare);
  const disclosurePolicy = personPolicy('Divulgação', 'Texto.');
  disclosurePolicy.guards = [{ kind: 'case', id: sourceCaseId }];
  await db.prepare('UPDATE vault_document_share SET disclosure_policy=?::jsonb WHERE id=?').run(JSON.stringify(disclosurePolicy), disclosureShare);

  assert.ok((await listDrive(owner, { tab: 'recentes' })).items.some(item => item.id === pageId));
  const before = await listDrive(recipient, { tab: 'compartilhados' });
  assert.ok(before.items.some(item => item.id === accessShare));
  assert.ok(before.items.some(item => item.id === disclosureShare));

  await db.prepare('UPDATE vault_case SET deleted_at=CURRENT_TIMESTAMP WHERE id=?').run(sourceCaseId);
  assert.ok(!(await listDrive(owner, { tab: 'recentes' })).items.some(item => item.id === pageId));
  const after = await listDrive(recipient, { tab: 'compartilhados' });
  assert.ok(!after.items.some(item => item.id === accessShare), "the sender's access policy still applies");
  assert.ok(!after.items.some(item => item.id === disclosureShare), "the recipient's disclosure policy still applies");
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
  assert.equal(driveEntry.href, `/app/vault?folderId=${folder.id}`);
  const caseEntry = root.folders.find(entry => entry.id === caseId);
  assert.ok(caseEntry && caseEntry.kind === 'case');
  assert.deepEqual(caseEntry.meta, { openTasks: 2, openDeadlines: 1, nextDueOn: '2026-11-10', participants: 1 });
  assert.equal(caseEntry.href, `/app/vault/cases/${caseId}`);
  assert.ok(!root.folders.some(entry => entry.id === theirCase), 'Meu Drive lists only the office own cases');
  assert.ok(root.items.some(item => item.id === rootFile && item.kind === 'file' && item.mediaType === 'application/pdf'
    && item.place === 'library' && item.driveFolderId === null));
  assert.ok(!root.items.some(item => item.id === file), 'a file in a folder is not at the root');
  assert.equal(root.items.find(item => item.id === released.id)?.place, 'library');
  assert.equal(root.items.find(item => item.id === released.id)?.driveFolderId, null);
  assert.equal(root.items.find(item => item.id === released.id)?.released, true);
  assert.equal(root.items.find(item => item.id === kept.id)?.released, false);
  assert.equal(root.items.find(item => item.id === kept.id)?.private, true);

  const inside = await listDrive(owner, { tab: 'meu-drive', folderId: folder.id });
  assert.deepEqual(inside.path, [{ id: folder.id, name: 'Modelos' }]);
  assert.deepEqual(inside.items.map(item => item.id), [file]);
  assert.equal(inside.items[0].place, 'library');
  assert.equal(inside.items[0].driveFolderId, folder.id);
  assert.deepEqual(inside.folders, []);

  const cases = await listDrive(owner, { tab: 'casos' });
  assert.deepEqual(cases.folders.map(entry => entry.id), [caseId]);
  assert.deepEqual(cases.items, []);
  await assert.rejects(listDrive(owner, { tab: 'casos', folderId: folder.id }), { code: 'INVALID' });

  const filesOnly = await listDrive(owner, { tab: 'arquivos' });
  assert.deepEqual(filesOnly.path, []);
  assert.deepEqual(filesOnly.folders.map(entry => entry.id), [folder.id]);
  assert.equal(filesOnly.folders[0].kind, 'drive-folder');
  assert.equal(filesOnly.folders[0].href, `/app/vault?tab=arquivos&folderId=${folder.id}`);
  assert.ok(!filesOnly.folders.some(entry => entry.kind === 'case'), 'Arquivos never includes cases');
  assert.ok(filesOnly.items.some(item => item.id === rootFile));
  assert.ok(filesOnly.items.some(item => item.id === kept.id));
  const filesInside = await listDrive(owner, { tab: 'arquivos', folderId: folder.id });
  assert.deepEqual(filesInside.path, [{ id: folder.id, name: 'Modelos' }]);
  assert.deepEqual(filesInside.items.map(item => item.id), [file]);

  const shared = await listDrive(owner, { tab: 'compartilhados' });
  const sharedCase = shared.folders.find(entry => entry.id === theirCase);
  assert.ok(sharedCase && sharedCase.kind === 'case' && sharedCase.meta.ownerOfficeName === 'Escritório Souza');
  assert.ok(!shared.folders.some(entry => entry.id === caseId));

  const recent = await listDrive(owner, { tab: 'recentes', limit: 3 });
  assert.equal(recent.items.length, 3);
  assert.equal(recent.hasMore, true);
  assert.ok(recent.nextCursor);
  const sorted = [...recent.items].sort(newestFirst);
  assert.deepEqual(recent.items, sorted);
  const all = await listDrive(owner, { tab: 'recentes', limit: 50 });
  assert.equal(all.nextCursor, null);
  assert.ok(all.items.some(item => item.kind === 'case-page' && item.place === 'case' && item.caseId === caseId && item.caseName === 'Ação de cobrança'));
  assert.ok(all.items.some(item => item.id === file && item.place === 'library' && item.driveFolderId === folder.id), 'Recentes reaches files inside Drive folders');
});

test('keyset paging walks Meu Drive without duplicates or gaps, including updatedAt ties', async () => {
  const context = await office('Paginação');
  const folder = await createDriveFolder(context, { name: 'Só na primeira página', parentId: null });
  const newer = await libraryFile(context, 'novo.pdf');
  const older = await libraryFile(context, 'antigo.pdf');
  const tiedFiles = [await libraryFile(context, 'a.pdf'), await libraryFile(context, 'b.pdf'), await libraryFile(context, 'c.pdf')];
  const tiedDocuments = [
    (await createPrivateDocument(context, { title: 'Minuta A', content: 'Texto.' })).id,
    (await createPrivateDocument(context, { title: 'Minuta B', content: 'Texto.' })).id,
  ];
  // Postgres keeps microseconds; the listing and the cursor show milliseconds. Items in the same
  // millisecond are one tie broken by id, also across a page boundary.
  const tiedAt = '2026-10-29T10:00:00.000Z';
  const micros = ['2026-10-29T10:00:00.000400Z', '2026-10-29T10:00:00.000100Z', tiedAt];
  for (const [index, id] of tiedFiles.entries()) await db.prepare('UPDATE vault_document SET updated_at=? WHERE id=?').run(micros[index], id);
  await db.prepare('UPDATE ai_artifact SET updated_at=? WHERE office_id=?').run('2026-10-29T10:00:00.000900Z', context.officeId);
  await db.prepare('UPDATE vault_document SET updated_at=? WHERE id=?').run('2026-10-29T11:00:00.000Z', newer);
  await db.prepare('UPDATE vault_document SET updated_at=? WHERE id=?').run('2026-10-29T09:00:00.000Z', older);

  const order = (ids: string[]) => [...ids].sort((x, y) => x < y ? -1 : x > y ? 1 : 0);
  const expectedIds = [newer, ...order([...tiedFiles, ...tiedDocuments]), older];
  const paged = await walkItems(context, { tab: 'meu-drive' });
  assert.deepEqual(paged.map(item => item.id), expectedIds);
  assert.ok(paged.slice(1, -1).every(item => item.updatedAt === tiedAt));
  assert.deepEqual(paged, [...paged].sort(newestFirst));
  const first = await listDrive(context, { tab: 'meu-drive', limit: 2 });
  assert.ok(first.folders.some(entry => entry.id === folder.id));
  assert.equal(first.hasMore, true);
  const all = await listDrive(context, { tab: 'meu-drive', limit: 500 });
  assert.deepEqual(all.items.map(item => item.id), expectedIds);
  assert.equal(all.hasMore, false);
  assert.equal(all.nextCursor, null);
});

test('keyset paging walks Recentes and identifies library and case places', async () => {
  const context = await office('Recentes paginados');
  const caseId = await caseOf(context, 'Caso paginado');
  const libraryId = await libraryFile(context, 'biblioteca.pdf');
  const caseFileId = await caseFile(context, 'peca.pdf', caseId);
  await createPrivateDocument(context, { title: 'Minuta', content: 'Texto.' });
  const pageId = randomUUID();
  await db.prepare(`INSERT INTO case_page(id,office_id,case_id,title,content,content_policy,created_by)
    VALUES(?,?,?,?,?,?::jsonb,?)`).run(pageId, context.officeId, caseId, 'Nota', 'Texto.', JSON.stringify(personPolicy('Nota', 'Texto.')), context.userId);
  const tiedAt = '2026-10-29T10:00:00.000Z';
  await db.prepare('UPDATE vault_document SET updated_at=? WHERE office_id=?').run(tiedAt, context.officeId);
  await db.prepare('UPDATE ai_artifact SET updated_at=? WHERE office_id=?').run(tiedAt, context.officeId);
  await db.prepare('UPDATE case_page SET updated_at=? WHERE office_id=?').run(tiedAt, context.officeId);

  const expected = await listDrive(context, { tab: 'recentes', limit: 500 });
  const paged = await walkItems(context, { tab: 'recentes' });
  assert.deepEqual(paged.map(item => item.id), expected.items.map(item => item.id));
  assert.equal(new Set(paged.map(item => item.id)).size, expected.items.length);
  const library = paged.find(item => item.id === libraryId);
  assert.equal(library?.place, 'library');
  assert.equal(library?.driveFolderId, null);
  for (const id of [caseFileId, pageId]) {
    const item = paged.find(candidate => candidate.id === id);
    assert.equal(item?.place, 'case');
    assert.equal(item?.caseId, caseId);
    assert.equal(item?.caseName, 'Caso paginado');
  }
});

test('keyset paging walks Compartilhados and fills the shared item place', async () => {
  const owner = await office('Remetente'), recipient = await office('Destinatário');
  const caseId = await caseOf(owner, 'Caso compartilhado paginado');
  await share(owner, recipient, caseId);
  const tiedAt = '2026-10-29T10:00:00.000Z';
  const libraryId = await libraryFile(owner, 'modelo.pdf');
  const ownerFolder = await createDriveFolder(owner, { name: 'Pasta do remetente', parentId: null });
  await moveDriveItem(owner, { kind: 'file', id: libraryId, folderId: ownerFolder.id });
  const caseFileId = await caseFile(owner, 'documento.pdf', caseId);
  const otherId = await libraryFile(owner, 'outro.pdf');
  const libraryShare = await shareFile(owner, recipient, libraryId, null, tiedAt);
  const caseShare = await shareFile(owner, recipient, caseFileId, caseId, tiedAt);
  const otherShare = await shareFile(owner, recipient, otherId, null, '2026-10-29T10:00:00.000700Z');
  const olderShare = await shareFile(owner, recipient, otherId, null, '2026-10-28T10:00:00.000Z');

  const expected = await listDrive(recipient, { tab: 'compartilhados', limit: 500 });
  assert.ok(expected.folders.some(entry => entry.id === caseId));
  const tied = [libraryShare, caseShare, otherShare].sort((x, y) => x < y ? -1 : x > y ? 1 : 0);
  assert.deepEqual(expected.items.map(item => item.id), [...tied, olderShare]);
  const paged = await walkItems(recipient, { tab: 'compartilhados' });
  assert.deepEqual(paged.map(item => item.id), [...tied, olderShare]);
  const library = paged.find(item => item.id === libraryShare);
  assert.equal(library?.place, 'library');
  assert.equal(library?.driveFolderId, null, "another office's Drive folder is never exposed");
  const fromCase = paged.find(item => item.id === caseShare);
  assert.equal(fromCase?.place, 'case');
  assert.equal(fromCase?.caseId, caseId);
  assert.equal(fromCase?.caseName, 'Caso compartilhado paginado');
  assert.equal((await listDrive(recipient, { tab: 'casos' })).nextCursor, null);
});

test('an invalid cursor is a pt-BR 400 and a foreign cursor remains only a position', async () => {
  const a = await office('Origem do cursor'), b = await office('Outro escritório');
  const error = await listDrive(a, { tab: 'recentes', cursor: 'cursor-invalido' }).then(() => null, reason => reason);
  // The route answers with apiError, which maps a CapabilityError by statusForCapabilityError.
  assert.ok(error instanceof CapabilityError);
  assert.equal(statusForCapabilityError(error), 400);
  assert.deepEqual({ error: error.message, code: error.code }, { error: 'Cursor de paginação inválido.', code: 'INVALID' });

  const folderB = await createDriveFolder(b, { name: 'Pasta B', parentId: null });
  const insideB = await libraryFile(b, 'dentro-b.pdf');
  const rootB = await libraryFile(b, 'raiz-b.pdf');
  await moveDriveItem(b, { kind: 'file', id: insideB, folderId: folderB.id });
  const fileA = await libraryFile(a, 'a.pdf');
  // A position that names office A's file and lies after everything: B still sees only its own level.
  const foreign = encodeDriveCursor({ updatedAt: '2999-01-01T00:00:00.000Z', id: fileA });
  const inside = await listDrive(b, { tab: 'meu-drive', folderId: folderB.id, cursor: foreign });
  assert.deepEqual(inside.items.map(item => item.id), [insideB]);
  assert.deepEqual(inside.path, [{ id: folderB.id, name: 'Pasta B' }]);
  assert.deepEqual(inside.folders, []);
  const root = await listDrive(b, { tab: 'meu-drive', cursor: foreign });
  assert.deepEqual(root.items.map(item => item.id), [rootB]);
  const recent = await listDrive(b, { tab: 'recentes', cursor: foreign });
  assert.ok(!recent.items.some(item => item.id === fileA));
  await assert.rejects(listDrive(a, { tab: 'meu-drive', folderId: folderB.id, cursor: foreign }), { code: 'NOT_FOUND' });
});

test('a guest case scope cannot open the Drive', async () => {
  const owner = await office('Dono'), guest = await office('Convidado');
  const caseId = await caseOf(owner, 'Caso');
  await share(owner, guest, caseId);
  const scoped: WorkspaceContext = { ...guest, officeId: owner.officeId, caseScope: { caseId, homeOfficeId: guest.officeId } };
  await assert.rejects(listDrive(scoped, { tab: 'meu-drive' }), { code: 'FORBIDDEN' });
  await assert.rejects(createDriveFolder(scoped, { name: 'Intrusa', parentId: null }), { code: 'FORBIDDEN' });
});
