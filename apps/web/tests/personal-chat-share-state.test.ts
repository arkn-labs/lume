import { testDb as db, testStorageRoot } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { personPolicy } from '../src/lib/content-policy';
import { test } from 'node:test';
import type { WorkspaceContext } from '../src/lib/application/context';
import type { PersonContext } from '../src/lib/personal-chat/auth';
import { createShareOutput, type CreateShareInput } from '../src/lib/personal-chat/domain';
import { ensureOfficeForUser } from '../src/lib/offices';
import { getMessageForViewer, startThread } from '../src/lib/personal-chat/service';
import { createShare, readDocumentShare } from '../src/lib/personal-chat/shares';
import { localObjectStorage, objectStorage, resetObjectStorageForTests, storageKey } from '../src/lib/storage';

resetObjectStorageForTests(localObjectStorage(testStorageRoot));

async function user(name: string) {
  const id = randomUUID(), email = `${id}@share-state.test`, sessionId = randomUUID();
  await db.prepare('INSERT INTO "user"(id,name,email,"emailVerified") VALUES(?,?,?,true)').run(id, name, email);
  await db.prepare(`INSERT INTO session(id,userId,token,expiresAt,createdAt,updatedAt)
    VALUES(?,?,?,CURRENT_TIMESTAMP+INTERVAL '1 day',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`).run(sessionId, id, randomUUID());
  const office = await ensureOfficeForUser(db, { id, officeName: `${name} Advocacia` });
  return {
    person: { userId: id, email, name, sessionId } satisfies PersonContext,
    workspace: { userId: id, officeId: office.officeId, sessionId } satisfies WorkspaceContext,
  };
}

async function fixture() {
  const owner = await user('Ana'), recipient = await user('Bia');
  const { thread } = await startThread(owner.person, owner.workspace.officeId, {
    requestId: randomUUID(), recipient: { kind: 'exact_email', email: recipient.person.email },
  });
  const documentId = randomUUID(), storedName = storageKey(owner.workspace.officeId, documentId, '.txt');
  const content = Buffer.from('Versão compartilhada.');
  const sha = createHash('sha256').update(content).digest('hex');
  await (await objectStorage()).put(storedName, content);
  await db.prepare(`INSERT INTO vault_document(id,office_id,scope,original_name,stored_name,mime_type,byte_size,sha256,status,created_by)
    VALUES(?,?,'library','Contrato.txt',?,'text/plain',?,?,'ready',?)`)
    .run(documentId, owner.workspace.officeId, storedName, content.length, sha, owner.person.userId);
  await db.prepare(`INSERT INTO vault_document_version(id,office_id,document_id,version,original_name,stored_name,mime_type,byte_size,sha256,created_by,independent_upload_by,content_policy)
    VALUES(?,?,?,1,'Contrato.txt',?,'text/plain',?,?,?,?,?::jsonb)`)
    .run(randomUUID(), owner.workspace.officeId, documentId, storedName, content.length, sha, owner.person.userId,owner.person.userId,JSON.stringify({...personPolicy('',''),digest:sha}));
  const input: CreateShareInput = { kind: 'document', documentId, version: 1, clientMessageId: randomUUID(), idempotencyKey: randomUUID() };
  return { owner, recipient, thread, documentId, input, content };
}

test('share metadata and bytes withhold a contradictory or missing exact version binding',async()=>{
  const f=await fixture();
  const created=createShareOutput.parse(await createShare(f.owner.person,f.owner.workspace,f.thread.id,f.input));
  assert.equal(created.kind,'document');if(created.kind!=='document')assert.fail('Expected document share');
  const before=await getMessageForViewer(created.message.id,f.recipient.person.userId);
  assert.equal(before.body.kind,'document_share');if(before.body.kind!=='document_share')assert.fail('Expected document share');
  assert.equal(before.body.state,'active');
  await db.prepare(`UPDATE vault_document_share SET file_binding=jsonb_set(file_binding,'{sha256}',to_jsonb(?::text)) WHERE id=?`).run('b'.repeat(64),created.share.id);
  for(const binding of ['contradictory','missing']) {
    if(binding==='missing')await db.prepare('UPDATE vault_document_share SET file_binding=NULL WHERE id=?').run(created.share.id);
    const hidden=await getMessageForViewer(created.message.id,f.recipient.person.userId);
    assert.equal(hidden.body.kind,'document_share');if(hidden.body.kind!=='document_share')assert.fail('Expected document share');
    assert.equal(hidden.body.state,'unavailable');assert.equal(hidden.body.name,'Documento indisponível');assert.equal(hidden.body.contentUrl,'');
    await assert.rejects(readDocumentShare(f.recipient.person,created.share.id));
  }
});
