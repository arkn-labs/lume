import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import test from 'node:test';
import { googleFixture } from './google-fixture';
import { createUploadRef } from '../src/lib/application/uploads-service';
import { addDocumentVersion } from '../src/lib/application/vault-service';
import { createVaultDocument, processDocument } from '../src/lib/vault';
import { personPolicy, observeDocument } from '../src/lib/content-policy';
import { objectStorage } from '../src/lib/storage';

test('actual stale extraction completion cannot overwrite replacement chunks or readiness', async t => {
  const f = await googleFixture();
  const original = await createUploadRef(f.context, new File(['STALE_WORKER_CONTENT'], 'contrato.txt', { type: 'text/plain' }));
  const document = await createVaultDocument(f.context, original, { scope: 'library', policy: personPolicy('', '') });
  const storage = await objectStorage(), get = storage.get.bind(storage);
  const entered = Promise.withResolvers<void>(), released = Promise.withResolvers<void>();
  t.mock.method(storage, 'get', async (key: string) => {
    const bytes = await get(key);
    if (key === original.storageKey) { entered.resolve(); await released.promise; }
    return bytes;
  });
  const worker = processDocument(document.id, f.officeId);
  const failed = assert.rejects(worker, /perdeu/);
  await entered.promise;
  const replacement = await createUploadRef(f.context, new File(['CURRENT_REPLACEMENT_CONTENT'], 'contrato.txt', { type: 'text/plain' }));
  await addDocumentVersion(f.context, { documentId: document.id, uploadRef: replacement.id });
  released.resolve(); await failed;
  assert.equal(await db.prepare('SELECT 1 FROM vault_document_chunk WHERE document_id=?').get(document.id), undefined);
  await assert.rejects(observeDocument(f.userId, document.id), { code: 'NOT_READY' });
  await processDocument(document.id, f.officeId);
  const actual = await observeDocument(f.userId, document.id);
  assert.match(actual.content, /CURRENT_REPLACEMENT_CONTENT/);
  assert.doesNotMatch(actual.content, /STALE_WORKER_CONTENT/);
  assert.equal(actual.policy.observed.find(pin => pin.kind === 'document')?.version, '2');
});
