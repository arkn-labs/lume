import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canMoveItem, driveApiHref, driveItemKind, driveLocation, driveScreenHref, driveTabOf, emptyMessage, filterListing, folderMeta, itemCardMeta, itemPlace, itemRowDetail, mergeDrivePages,
} from '../src/components/drive/drive-model';
import type { DriveFolderEntry, DriveItem, DriveListing } from '../src/lib/drive';

const at = '2026-10-29T10:00:00.000Z';
const file = (title: string, extra: Partial<DriveItem> = {}): DriveItem => ({ id: title, kind: 'file', title, updatedAt: at, href: `/app/vault/files/${title}`, place: 'library', driveFolderId: null, private: false, ...extra });
const lumeDocument = (extra: Partial<DriveItem> = {}): DriveItem => ({ id: 'a1', kind: 'lume-document', title: 'Minuta', updatedAt: at, href: '/app/documents/a1', place: 'library', driveFolderId: null, private: true, released: false, ...extra });
const folder = (folderCount: number, itemCount: number): DriveFolderEntry => ({ id: 'f1', kind: 'drive-folder', name: 'Contratos', updatedAt: at, href: '/app/drive?folderId=f1', meta: { folderCount, itemCount } });
const caseFolder = (openTasks: number, openDeadlines: number, ownerOfficeName?: string): DriveFolderEntry => ({
  id: 'c1', kind: 'case', name: 'Silva', updatedAt: at, href: '/app/vault/cases/c1', meta: { openTasks, openDeadlines, participants: 1, ...(ownerOfficeName ? { ownerOfficeName } : {}) },
});

test('the address names the tab; only Meu Drive keeps a folder', () => {
  assert.equal(driveTabOf('recentes'), 'recentes');
  assert.equal(driveTabOf('lixeira'), 'meu-drive');
  assert.equal(driveTabOf(null), 'meu-drive');
  assert.deepEqual(driveLocation(null, 'f1'), { tab: 'meu-drive', folderId: 'f1' });
  assert.deepEqual(driveLocation('casos', 'f1'), { tab: 'casos', folderId: null });
  assert.deepEqual(driveLocation('meu-drive', ''), { tab: 'meu-drive', folderId: null });
});

test('tabs and folders lead to one address each, and read the matching listing', () => {
  assert.equal(driveScreenHref('meu-drive'), '/app/drive');
  assert.equal(driveScreenHref('meu-drive', 'f 1'), '/app/drive?folderId=f+1');
  assert.equal(driveScreenHref('recentes', 'f1'), '/app/drive?tab=recentes');
  assert.equal(driveApiHref('meu-drive', 'f1'), '/api/drive?tab=meu-drive&folderId=f1');
  assert.equal(driveApiHref('compartilhados', 'f1'), '/api/drive?tab=compartilhados');
  assert.equal(driveApiHref('recentes', null, 'abc_-1'), '/api/drive?tab=recentes&cursor=abc_-1');
  assert.equal(driveApiHref('meu-drive', 'f1', null), '/api/drive?tab=meu-drive&folderId=f1');
});

test('a folder line counts what it holds; a case line counts deadlines and the other open tasks', () => {
  assert.equal(folderMeta(folder(0, 0)), 'Vazia');
  assert.equal(folderMeta(folder(1, 3)), '1 pasta · 3 itens');
  assert.equal(folderMeta(folder(2, 1)), '2 pastas · 1 item');
  assert.equal(folderMeta(caseFolder(5, 2)), '2 prazos · 3 tarefas');
  assert.equal(folderMeta(caseFolder(1, 1)), '1 prazo');
  assert.equal(folderMeta(caseFolder(0, 0)), 'Nada pendente');
  assert.equal(folderMeta(caseFolder(4, 1, 'Silva Advogados')), 'com Silva Advogados');
});

test('an item line says when it changed and who reads it', () => {
  const now = new Date('2026-10-29T12:00:00.000Z');
  assert.equal(itemCardMeta(lumeDocument(), now), 'há 2 h · só você');
  assert.equal(itemCardMeta(lumeDocument({ released: true }), now), 'há 2 h · liberado no caso');
  assert.equal(itemCardMeta(file('laudo.pdf'), now), 'há 2 h');
  assert.equal(itemCardMeta(lumeDocument(), null), 'só você');
  assert.equal(itemRowDetail(lumeDocument()), 'Documento · só você');
  assert.equal(itemRowDetail(file('laudo.pdf')), 'PDF');
  assert.equal(itemRowDetail({ ...file('Nota'), kind: 'case-page' }), 'Documento · nota do caso');
});

test('a file is drawn by its name, else by its media type', () => {
  assert.equal(driveItemKind(lumeDocument()), 'lume');
  assert.equal(driveItemKind(file('planilha.xlsx')), 'sheet');
  assert.equal(driveItemKind(file('scan', { mediaType: 'image/png' })), 'image');
  assert.equal(driveItemKind(file('sem extensão', { mediaType: 'application/pdf' })), 'pdf');
  assert.equal(driveItemKind(file('sem extensão')), 'file');
});

test('only Library files of Meu Drive and the person\'s Lume documents move', () => {
  assert.equal(canMoveItem(file('a.pdf'), 'meu-drive'), true);
  assert.equal(canMoveItem(file('a.pdf'), 'recentes'), false);
  assert.equal(canMoveItem(file('a.pdf'), 'compartilhados'), false);
  assert.equal(canMoveItem(lumeDocument(), 'recentes'), true);
  assert.equal(canMoveItem({ ...file('Nota'), kind: 'case-page' }, 'recentes'), false);
});

test('the search narrows folders and items by name, ignoring case and accents', () => {
  const listing = { folders: [folder(0, 0), caseFolder(0, 0)], items: [file('Petição inicial.docx'), file('laudo.pdf')] };
  const found = filterListing(listing, '  PETICAO ');
  assert.deepEqual(found.items.map(item => item.title), ['Petição inicial.docx']);
  assert.deepEqual(found.folders, []);
  assert.deepEqual(filterListing(listing, 'silva').folders.map(item => item.id), ['c1']);
  assert.equal(filterListing(listing, '').items.length, 2);
});

test('each empty tab has its own quiet sentence', () => {
  assert.equal(emptyMessage('meu-drive', null), 'Seu Drive está vazio. Crie uma pasta ou envie arquivos.');
  assert.equal(emptyMessage('meu-drive', 'f1'), 'Esta pasta está vazia.');
  assert.match(emptyMessage('compartilhados', null), /compartilhado/);
});

test('pages merge into one listing: the folders of the first page, every item once in order, the last cursor', () => {
  const page = (items: DriveItem[], nextCursor: string | null, folders: DriveFolderEntry[] = []): DriveListing =>
    ({ path: [{ id: 'f1', name: 'Contratos' }], folders, items, hasMore: Boolean(nextCursor), nextCursor });
  assert.equal(mergeDrivePages([]), undefined);
  const merged = mergeDrivePages([
    page([file('a.pdf'), lumeDocument({ id: 'b.pdf' })], 'c1', [folder(1, 1)]),
    page([file('b.pdf'), lumeDocument({ id: 'b.pdf' }), file('a.pdf'), file('c.pdf')], null),
  ])!;
  assert.deepEqual(merged.items.map(item => `${item.kind}:${item.id}`), ['file:a.pdf', 'lume-document:b.pdf', 'file:b.pdf', 'file:c.pdf']);
  assert.deepEqual(merged.folders.map(item => item.id), ['f1']);
  assert.deepEqual(merged.path, [{ id: 'f1', name: 'Contratos' }]);
  assert.equal(merged.nextCursor, null);
  assert.equal(merged.hasMore, false);
  assert.equal(mergeDrivePages([page([file('a.pdf')], 'c1')])!.hasMore, true);
});

test('where items mix, each line names its place: the case, Meu Drive or Mensagens', () => {
  const now = new Date('2026-10-29T12:00:00.000Z');
  const inCase = file('laudo.pdf', { place: 'case', caseId: 'c1', caseName: 'Silva', driveFolderId: undefined });
  assert.equal(itemPlace(inCase, 'recentes'), 'Caso · Silva');
  assert.equal(itemPlace({ ...inCase, caseName: undefined }, 'compartilhados'), 'Caso');
  assert.equal(itemPlace(file('a.pdf'), 'recentes'), 'Meu Drive');
  assert.equal(itemPlace(file('a.pdf'), 'compartilhados'), 'Recebido em Mensagens');
  assert.equal(itemRowDetail(inCase, 'recentes'), 'Caso · Silva');
  assert.equal(itemRowDetail(lumeDocument(), 'recentes'), 'Meu Drive · só você');
  assert.equal(itemRowDetail({ ...inCase, kind: 'case-page' }, 'recentes'), 'Caso · Silva · nota do caso');
  assert.equal(itemCardMeta(inCase, now, 'recentes'), 'Caso · Silva · há 2 h');
  assert.equal(itemCardMeta(file('a.pdf'), now, 'compartilhados'), 'Recebido em Mensagens · há 2 h');
  // Meu Drive holds only its own items, so its lines keep the type and the time.
  assert.equal(itemRowDetail(inCase, 'meu-drive'), 'PDF');
  assert.equal(itemCardMeta(lumeDocument(), now, 'meu-drive'), 'há 2 h · só você');
});
