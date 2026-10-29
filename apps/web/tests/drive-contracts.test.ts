import { test } from 'node:test';
import assert from 'node:assert/strict';
import { driveFolderCreate, driveFolderUpdate, driveItemMove, driveListQuery } from '../src/lib/drive';

test('Drive list query defaults to Meu Drive and bounds the limit', () => {
  assert.deepEqual(driveListQuery.parse({}), { tab: 'meu-drive' });
  assert.equal(driveListQuery.parse({ tab: 'recentes', limit: '20' }).limit, 20);
  assert.throws(() => driveListQuery.parse({ tab: 'lixeira' }));
  assert.throws(() => driveListQuery.parse({ limit: '0' }));
  assert.throws(() => driveListQuery.parse({ limit: '501' }));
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
