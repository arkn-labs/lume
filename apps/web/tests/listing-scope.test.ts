import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase as db } from './test-setup';
import { createPrivateDocument } from '../src/lib/documents/service';
import { personPolicy } from '../src/lib/content-policy';
import { listArtifacts } from '../src/lib/application/artifacts-service';
import { listDocuments } from '../src/lib/application/vault-service';
import { toolSummary } from '../src/lib/agent-tools';
import type { WorkspaceContext } from '../src/lib/application/context';

async function fixture() {
  const owner = { userId: randomUUID(), officeId: randomUUID() };
  await db.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(owner.officeId, 'Escopo das listagens');
  await db.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(owner.userId, `${owner.userId}@example.test`, 'Advogada');
  await db.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), owner.officeId, owner.userId);
  const caseId = randomUUID(), otherCaseId = randomUUID();
  for (const id of [caseId, otherCaseId]) await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(id, owner.officeId, `Caso ${id.slice(0, 4)}`, owner.userId);
  const vaultDocument = async (name: string, inCase: string | null) => {
    const id = randomUUID();
    await db.prepare(`INSERT INTO vault_document(id,office_id,case_id,scope,original_name,stored_name,mime_type,byte_size,sha256,status,created_by)
      VALUES(?,?,?,?,?,?,'text/plain',1,'hash','ready',?)`).run(id, owner.officeId, inCase, inCase ? 'case' : 'library', name, `${id}.txt`, owner.userId);
    await db.prepare('INSERT INTO vault_document_version(id,office_id,document_id,version,original_name,stored_name,mime_type,byte_size,sha256,created_by,is_active) SELECT ?,office_id,id,1,original_name,stored_name,mime_type,byte_size,sha256,created_by,1 FROM vault_document WHERE id=?').run(randomUUID(), id);
    await db.prepare('UPDATE vault_document SET extracted_version=1,extracted_sha256=sha256 WHERE id=?').run(id);
    return id;
  };
  const tied = personPolicy('Caso', 'Texto');
  tied.guards = [{ kind: 'case', id: caseId }];
  // Two drafts of this case and four elsewhere, the outside ones newer, as in the reported turn.
  const related = [];
  for (const title of ['Minuta – Instrumento de Ingresso', 'Minuta – Instrumento de Ingresso v2']) related.push(await createPrivateDocument(owner, { title, content: 'Texto do caso.', sources: [tied] }));
  const unrelated = [];
  for (const title of ['LUME LABS — Minuta de contrato de ingresso', 'Outra minuta', 'Parecer', 'Notificação']) unrelated.push(await createPrivateDocument(owner, { title, content: 'Outro texto.' }));
  const caseDocuments = [await vaultDocument('Contrato social.pdf', caseId), await vaultDocument('Procuração.pdf', caseId)];
  for (const name of ['Outro caso.pdf']) await vaultDocument(name, otherCaseId);
  for (const name of ['Modelo 1.pdf', 'Modelo 2.pdf', 'Modelo 3.pdf']) await vaultDocument(name, null);
  return { owner, caseId, otherCaseId, related, unrelated, caseDocuments };
}

test('listings stay inside the turn\'s case, selection or open document unless the model asks for everywhere', async () => {
  const f = await fixture();
  const agent = (listingScope?: WorkspaceContext['listingScope']): WorkspaceContext => ({ ...f.owner, invocation: 'agent', conversationId: randomUUID(), listingScope });
  const ids = (items: Array<{ id: string }>) => items.map(item => item.id).sort();

  const inCase = await listArtifacts(agent({ caseId: f.caseId, documentIds: [] }), { limit: 10 });
  assert.deepEqual(ids(inCase.artifacts), [...f.related.map(row => row.id)].sort(), 'no draft from outside the case joins the comparison');
  assert.ok(inCase.artifacts.every(item => item.relation === 'case'));
  assert.equal(inCase.context, 'context');
  assert.equal(inCase.outsideContext, 4);
  assert.equal(toolSummary('k5_artifacts_list', inCase, false), 'Listou documentos da Justisia: 2 documento(s) no contexto · 4 fora dele');

  const everywhere = await listArtifacts(agent({ caseId: f.caseId, documentIds: [] }), { limit: 10, everywhere: true });
  assert.equal(everywhere.artifacts.length, 6);
  assert.equal(everywhere.context, 'all');
  // Without a chat context (the HTTP adapter) the listing is unchanged.
  const plain = await listArtifacts({ ...f.owner, invocation: 'webmcp' }, { limit: 10 });
  assert.equal(plain.artifacts.length, 6);
  assert.equal(plain.context, undefined);

  const open = f.unrelated[0].id;
  const focused = await listArtifacts(agent({ documentIds: [], artifactId: open }), { limit: 10 });
  assert.deepEqual(focused.artifacts.map(item => [item.id, item.relation]), [[open, 'open']]);

  const derived = personPolicy('Fonte', 'Texto');
  derived.guards = [{ kind: 'document', id: f.caseDocuments[0] }];
  const fromSource = await createPrivateDocument(f.owner, { title: 'Resumo do contrato social', content: 'Resumo.', sources: [derived] });
  const bySource = await listArtifacts(agent({ documentIds: [f.caseDocuments[0]] }), { limit: 10 });
  assert.deepEqual(bySource.artifacts.map(item => [item.id, item.relation]), [[fromSource.id, 'source']]);

  const caseVault = await listDocuments(agent({ caseId: f.caseId, documentIds: [] }), { limit: 20, offset: 0 });
  assert.deepEqual(ids(caseVault.documents), [...f.caseDocuments].sort());
  assert.equal(caseVault.total, 2);
  assert.equal(toolSummary('k5_vault_list_documents', caseVault, false), 'Listou documentos do Cofre: 2 documento(s) do caso');
  // Naming another case does not leave the context without everywhere.
  const other = await listDocuments(agent({ caseId: f.caseId, documentIds: [] }), { caseId: f.otherCaseId, limit: 20, offset: 0 });
  assert.deepEqual(ids(other.documents), [...f.caseDocuments].sort());
  const elsewhere = await listDocuments(agent({ caseId: f.caseId, documentIds: [] }), { caseId: f.otherCaseId, everywhere: true, limit: 20, offset: 0 });
  assert.equal(elsewhere.documents.length, 1);
  const selected = await listDocuments(agent({ caseId: f.caseId, documentIds: [f.caseDocuments[1]] }), { limit: 20, offset: 0 });
  assert.deepEqual(selected.documents.map(item => item.id), [f.caseDocuments[1]]);
  assert.equal(selected.context, 'selection');
  assert.equal((await listDocuments(agent(), { limit: 20, offset: 0 })).total, 6);
});
