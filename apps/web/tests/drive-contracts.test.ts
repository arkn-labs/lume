import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeDriveCursor, driveFolderCreate, driveFolderUpdate, driveItemMove, driveListQuery, encodeDriveCursor, newestFirst } from '../src/lib/drive';

test('Drive list query defaults to Meu Drive and bounds the limit', () => {
  assert.deepEqual(driveListQuery.parse({}), { tab: 'meu-drive' });
  assert.equal(driveListQuery.parse({ tab: 'recentes', limit: '20' }).limit, 20);
  const cursor = encodeDriveCursor({ updatedAt: '2026-10-29T10:00:00.000Z', id: 'item-1' });
  assert.equal(driveListQuery.parse({ cursor }).cursor, cursor);
  assert.throws(() => driveListQuery.parse({ tab: 'lixeira' }));
  assert.throws(() => driveListQuery.parse({ limit: '0' }));
  assert.throws(() => driveListQuery.parse({ limit: '501' }));
  const invalidCursor = driveListQuery.safeParse({ cursor: '' });
  assert.equal(invalidCursor.success, false);
  assert.equal(invalidCursor.error?.issues[0].message, 'Cursor de paginação inválido.');
});

test('Drive cursors are opaque canonical positions and ordering breaks timestamp ties by id', () => {
  const position = { updatedAt: '2026-10-29T10:00:00.000Z', id: '9d2a70de-3654-4e1f-b0d3-cacaf6a2d149' };
  const cursor = encodeDriveCursor(position);
  assert.match(cursor, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeDriveCursor(cursor), position);
  assert.equal(decodeDriveCursor(`${cursor}=`), null);
  assert.equal(decodeDriveCursor('bm90LWEtY3Vyc29y'), null);
  assert.equal(decodeDriveCursor(encodeDriveCursor({ ...position, updatedAt: 'invalid' })), null);
  assert.equal(decodeDriveCursor(encodeDriveCursor({ ...position, updatedAt: '2026-10-29T10:00:00.000400Z' })), null, 'only the millisecond ISO the listing shows');
  assert.equal(decodeDriveCursor(encodeDriveCursor({ ...position, id: '' })), null);
  assert.equal(decodeDriveCursor(encodeDriveCursor({ ...position, id: 'x'.repeat(129) })), null);
  assert.equal(decodeDriveCursor(Buffer.from(JSON.stringify({ updatedAt: position.updatedAt, id: position.id })).toString('base64url')), null);
  assert.equal(decodeDriveCursor('cursor-invalido'), null);
  assert.equal(decodeDriveCursor('a+b/c'), null);
  // Plain code-unit order on ids, as SQL `COLLATE "C"`: 'B' before 'a', unlike localeCompare.
  const tied = ['b', 'a', 'B', 'c'].map(id => ({ ...position, id }));
  assert.deepEqual(tied.sort(newestFirst).map(item => item.id), ['B', 'a', 'b', 'c']);
  const newer = { ...position, id: 'z', updatedAt: '2026-10-29T10:00:00.001Z' };
  assert.deepEqual([position, newer].sort(newestFirst), [newer, position]);
});

test('Drive folder names are trimmed and reported in pt-BR', () => {
  assert.deepEqual(driveFolderCreate.parse({ name: '  Contratos ' }), { name: 'Contratos', parentId: null });
  const empty = driveFolderCreate.safeParse({ name: '   ' });
  assert.equal(empty.success, false);
  assert.equal(empty.error?.issues[0].code, 'custom');
  assert.match(empty.error?.issues[0].message ?? '', /nome de pasta/);
  assert.equal(driveFolderCreate.safeParse({ name: 'x'.repeat(121) }).success, false);
});

test('a folder update names something to change; null parent is the root', () => {
  assert.equal(driveFolderUpdate.safeParse({}).success, false);
  assert.deepEqual(driveFolderUpdate.parse({ parentId: null }), { parentId: null });
  assert.deepEqual(driveFolderUpdate.parse({ name: 'Novo' }), { name: 'Novo' });
});

test('only Library files and Lume documents move, and the destination is explicit', () => {
  assert.deepEqual(driveItemMove.parse({ kind: 'file', id: 'a', folderId: null }), { kind: 'file', id: 'a', folderId: null });
  assert.equal(driveItemMove.safeParse({ kind: 'case-page', id: 'a', folderId: null }).success, false);
  assert.equal(driveItemMove.safeParse({ kind: 'file', id: 'a' }).success, false);
});
