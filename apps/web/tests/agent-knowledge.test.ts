import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { addKnowledge, knowledgeCandidates, knowledgePrompt, knowledgeSettings, listKnowledge, removeKnowledge, updateKnowledge, ALWAYS_BUDGET } from '../src/lib/agent-knowledge';
import { alwaysReadChars, knowledgeEntries } from '@k5/contracts/agent-knowledge';
import { createVaultFolder, updateVaultFolderAccess } from '../src/lib/vault';
import type { WorkspaceContext } from '../src/lib/application/context';

async function office() {
  const officeId = randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório');
  const userId = randomUUID();
  await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@test.local`, 'Advogada');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  const admin: WorkspaceContext = { officeId, userId };
  /** A Cofre document with its extracted text split in chunks, as ingestion leaves it. */
  const document = async (name: string, chunks: string[], status = 'ready') => {
    const id = randomUUID();
    await testDb.prepare(`INSERT INTO vault_document (id, office_id, scope, original_name, stored_name, mime_type, byte_size, sha256, status, extracted_characters, created_by)
      VALUES (?, ?, 'library', ?, ?, 'text/plain', 10, 'sha', ?, ?, ?)`)
      .run(id, officeId, name, `stored-${id}`, status, chunks.join('\n').length, admin.userId);
    await testDb.prepare(`INSERT INTO vault_document_version(id,office_id,document_id,version,original_name,stored_name,mime_type,byte_size,sha256,created_by,is_active)
      SELECT ?,office_id,id,1,original_name,stored_name,mime_type,byte_size,sha256,created_by,1 FROM vault_document WHERE id=?`).run(randomUUID(), id);
    if (status === 'ready') await testDb.prepare('UPDATE vault_document SET extracted_version=1,extracted_sha256=sha256 WHERE id=?').run(id);
    for (const [ordinal, content] of chunks.entries()) {
      await testDb.prepare('INSERT INTO vault_document_chunk (id, document_id, office_id, ordinal, stable_reference, content) VALUES (?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), id, officeId, ordinal, `linha:${ordinal + 1}`, content);
    }
    return id;
  };
  return { officeId, admin, document };
}

test('agent knowledge: scopes and offices are enforced', async () => {
  const a = await office();
  const b = await office();
  const reviewer = a.admin;
  const colleague = b.admin;
  const own = await a.document('meu.txt', ['texto pessoal']);
  const foreign = await b.document('outro.txt', ['de outro escritório']);

  await assert.rejects(addKnowledge(a.admin, 'office', foreign, 'always'), { code: 'NOT_FOUND' });
  const personal = await addKnowledge(reviewer, 'personal', own, 'always');
  await assert.rejects(addKnowledge(reviewer, 'personal', own, 'search'), { code: 'CONFLICT' });

  assert.match(await knowledgePrompt(reviewer), /texto pessoal/);
  assert.equal(await knowledgePrompt(colleague), '');
  assert.deepEqual(await listKnowledge(colleague), { office: [], personal: [] });
  // Another lawyer naming the id changes nothing.
  await assert.rejects(updateKnowledge(colleague, 'personal', personal.id, personal.version, 'search'), { code: 'NOT_FOUND' });
  await assert.rejects(removeKnowledge(colleague, 'personal', personal.id), { code: 'NOT_FOUND' });

  const updated = await updateKnowledge(reviewer, 'personal', personal.id, personal.version, 'search', 'quando citar');
  assert.equal(updated.mode, 'search');
  await assert.rejects(updateKnowledge(reviewer, 'personal', personal.id, personal.version, 'always'), { code: 'CONFLICT' });

  // Deleting the document in the Cofre takes it out of the prompt and the list.
  await testDb.prepare('UPDATE vault_document SET deleted_at=CURRENT_TIMESTAMP WHERE id=?').run(own);
  assert.equal(await knowledgePrompt(reviewer), '');
  assert.deepEqual((await listKnowledge(reviewer)).personal, []);
});

test('agent knowledge: associate folder access applies to candidates, settings and prompts after revocation', async () => {
  const owner = await office();
  const associate = await office();
  const caseId = randomUUID();
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)')
    .run(caseId, owner.officeId, 'Caso compartilhado', owner.admin.userId);
  await testDb.prepare('INSERT INTO case_participant(office_id,case_id,user_id,invited_by) VALUES(?,?,?,?)')
    .run(owner.officeId, caseId, associate.admin.userId, owner.admin.userId);
  const guest = { ...associate.admin, officeId: owner.officeId, caseScope: { caseId, homeOfficeId: associate.officeId } };
  const parent = await createVaultFolder(owner.officeId, associate.admin.userId, caseId, 'Reservado', null, { visibility: 'private' }, guest);
  const child = await createVaultFolder(owner.officeId, associate.admin.userId, caseId, 'Pública', parent.id, { visibility: 'public' }, guest);
  const documentId = await owner.document('segredo-do-associado.txt', ['conteúdo confidencial do associado']);
  await testDb.prepare("UPDATE vault_document SET scope='case',case_id=?,folder_id=?,created_by=? WHERE id=?")
    .run(caseId, child.id, associate.admin.userId, documentId);

  assert.deepEqual(await knowledgeCandidates(owner.admin), []);
  for (const scope of ['office', 'personal'] as const)
    await assert.rejects(addKnowledge(owner.admin, scope, documentId, 'always'), { code: 'NOT_FOUND' });
  assert.deepEqual((await knowledgeCandidates({ officeId: owner.officeId, userId: associate.admin.userId })).map(item => item.id), [documentId]);

  await updateVaultFolderAccess(owner.officeId, parent.id, associate.admin.userId, { visibility: 'restricted', memberIds: [owner.admin.userId] }, guest);
  assert.deepEqual((await knowledgeCandidates(owner.admin)).map(item => item.id), [documentId]);
  const saved = await addKnowledge(owner.admin, 'office', documentId, 'always');
  await addKnowledge(owner.admin, 'personal', documentId, 'search');
  assert.match(await knowledgePrompt(owner.admin), /conteúdo confidencial do associado/);

  await updateVaultFolderAccess(owner.officeId, parent.id, associate.admin.userId, { visibility: 'private' }, guest);
  assert.deepEqual(await listKnowledge(owner.admin), { office: [], personal: [] });
  assert.deepEqual(await knowledgeCandidates(owner.admin), []);
  assert.equal(await knowledgePrompt(owner.admin), '');
  await assert.rejects(updateKnowledge(owner.admin, 'office', saved.id, saved.version, 'always'), { code: 'NOT_FOUND' });

  await updateVaultFolderAccess(owner.officeId, parent.id, associate.admin.userId, { visibility: 'public' }, guest);
  assert.match(await knowledgePrompt(owner.admin), /conteúdo confidencial do associado/);
});

test('agent knowledge: the settings the app loads carry the budget, the candidates and one entry per document', async () => {
  const a = await office();
  const b = await office();
  const manual = await a.document('manual.txt', ['redija com clareza']);
  const contract = await a.document('contrato.txt', ['cláusula primeira']);
  await b.document('alheio.txt', ['de outro escritório']);
  await addKnowledge(a.admin, 'office', manual, 'always');
  await addKnowledge(a.admin, 'personal', manual, 'search');
  await addKnowledge(a.admin, 'personal', contract, 'search');

  const settings = await knowledgeSettings(a.admin);
  assert.equal(settings.budget, ALWAYS_BUDGET);
  assert.deepEqual(new Set(settings.candidates.map(item => item.id)), new Set([manual, contract]));
  const entries = knowledgeEntries(settings);
  assert.deepEqual(entries.map(entry => [entry.item.documentId, entry.scope, entry.copies.length]), [[manual, 'office', 2], [contract, 'personal', 1]]);
  assert.equal(alwaysReadChars(entries), 'redija com clareza'.length);
  assert.deepEqual((await knowledgeSettings(b.admin)).office, []);
});
