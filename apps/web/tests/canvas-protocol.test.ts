import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTouches } from '@k5/contracts/canvas-protocol';

test('canvas: each Cofre file a reading tool returned lights up once, and nothing else does', () => {
  assert.deepEqual(readTouches('k5_vault_get_document', { document: { id: 'doc 1', name: 'Laudo.pdf' } }),
    [{ action: 'touch', href: '/app/vault/files/doc%201' }]);
  assert.deepEqual(readTouches('k5_knowledge_get_source', { source: { documentId: 'doc-2' } }),
    [{ action: 'touch', href: '/app/vault/files/doc-2' }]);
  const search = readTouches('k5_knowledge_search', { sources: [{ documentId: 'a' }, { documentId: 'b' }, { documentId: 'a' }, { documentId: null },
    ...['c', 'd', 'e', 'f', 'g'].map(documentId => ({ documentId }))] });
  assert.deepEqual(search.map(touch => touch.href), ['a', 'b', 'c', 'd', 'e', 'f'].map(id => `/app/vault/files/${id}`));
  assert.deepEqual(readTouches('k5_vault_list_documents', { documents: [{ id: 'x' }] }), []);
  assert.deepEqual(readTouches('k5_vault_get_document', null), []);
});
