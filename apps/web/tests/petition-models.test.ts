import { testDb as db } from './test-setup';
import { fixtureSession } from './session-fixture';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Document, Header, Packer, Paragraph } from 'docx';
import PizZip from 'pizzip';
import type { WorkspaceContext } from '../src/lib/application/context';
import { createUploadRef } from '../src/lib/application/uploads-service';
import { createVaultDocument } from '../src/lib/vault';
import { setDocumentTemplate } from '../src/lib/agent-profile';
import { ownedArtifact } from '../src/lib/ai-store';
import { artifactVaultFile } from '../src/lib/artifact-file';
import { personPolicy } from '../src/lib/content-policy';
import { petitionCatalog } from '../src/lib/petition-models/catalog';
import { createPetitionModel, getPetitionModel, instantiatePetitionModel, listPetitionModels, updatePetitionModel } from '../src/lib/petition-models/service';

async function person(): Promise<WorkspaceContext> {
  const officeId = randomUUID();
  await db.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Modelos');
  const userId = randomUUID();
  await db.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@models.test`, 'Pessoa dos modelos');
  await db.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId, sessionId: await fixtureSession(userId) };
}
const text = { kind: 'text', title: 'Minha manifestação', description: 'Texto próprio reutilizável', area: 'civil', category: 'statement', content: 'Requer [providência] para [parte].' };
const base = { kind: 'base', id: 'juntada-de-documentos', version: 1 };

test('petition models: personal ownership, immutable revisions, conflict and independent copies', async () => {
  const owner = await person();
  const colleague = await person();
  const outsider = await person();
  const { model } = await createPetitionModel(owner, text);
  for (const other of [colleague, outsider]) {
    assert.deepEqual((await listPetitionModels(other, { source: 'own' })).items, []);
    await assert.rejects(getPetitionModel(other, model), { code: 'NOT_FOUND' });
    await assert.rejects(updatePetitionModel(other, model.id, { ...text, version: 1 }), { code: 'NOT_FOUND' });
    await assert.rejects(instantiatePetitionModel(other, { model, requestKey: randomUUID() }), { code: 'NOT_FOUND' });
  }
  const forged = { ...colleague, officeId: owner.officeId };
  await assert.rejects(listPetitionModels(forged, { source: 'own' }), { code: 'FORBIDDEN' });
  await assert.rejects(getPetitionModel(forged, model), { code: 'FORBIDDEN' });
  const updated = await updatePetitionModel(owner, model.id, { ...text, content: 'Versão nova para [parte].', version: 1 });
  assert.equal(updated.model.version, 2);
  assert.equal((await getPetitionModel(owner, model)).model.content, text.content);
  await assert.rejects(updatePetitionModel(owner, model.id, { ...text, version: 1 }), { code: 'CONFLICT' });
  const { model: copied } = await createPetitionModel(owner, { kind: 'copy', source: model });
  assert.equal(copied.content, text.content);
  assert.notEqual(copied.id, model.id);
  await updatePetitionModel(owner, copied.id, { ...copied, content: 'Conteúdo da cópia.', version: 1 });
  assert.equal((await getPetitionModel(owner, updated.model)).model.content, updated.model.content);
});

test('petition models: filtered pagination traverses mixed catalog and personal entries without duplicates', async () => {
  const owner = await person();
  await createPetitionModel(owner, { ...text, title: 'Árvore de documentos', description: 'Manifestação do escritório' });
  await createPetitionModel(owner, { ...text, title: 'Último modelo' });
  const ids: string[] = [];
  let cursor: string | null = null;
  do {
    const result = await listPetitionModels(owner, { limit: 2, ...(cursor ? { cursor } : {}) });
    ids.push(...result.items.map(item => `${item.kind}:${item.id}`));
    cursor = result.nextCursor;
  } while (cursor);
  assert.equal(ids.length, petitionCatalog.length + 2);
  assert.equal(new Set(ids).size, ids.length);
  const filtered = await listPetitionModels(owner, { query: 'escritório', source: 'own', area: 'civil', category: 'statement' });
  assert.deepEqual(filtered.items.map(item => item.title), ['Árvore de documentos']);
  assert.deepEqual((await listPetitionModels(owner, { source: 'base', area: 'labor' })).items, []);
  await assert.rejects(listPetitionModels(owner, { cursor: 'invalid' }), { code: 'INVALID' });
});

test('petition models: document export resolves the configured timbrado without copying the prior matter', async () => {
  const owner = await person();
  const bytes = await Packer.toBuffer(new Document({ sections: [{
    headers: { default: new Header({ children: [new Paragraph('TIMBRADO DO ESCRITÓRIO')] }) },
    children: [new Paragraph('FATOS DO PROCESSO ANTERIOR')],
  }] }));
  const upload = await createUploadRef(owner, new File([new Uint8Array(bytes)], 'timbrado.docx'));
  const doc = await createVaultDocument(owner, upload, { scope: 'library', policy: personPolicy('', ''), independentUpload: true });
  await setDocumentTemplate(owner, 'personal', doc.id);
  const result = await instantiatePetitionModel(owner, { model: base, requestKey: randomUUID() });
  const artifact = await ownedArtifact(db, owner, result.document.id);
  assert.ok(artifact);
  assert.equal(artifact.template_id, null);
  const exported = await artifactVaultFile(owner, artifact, 'docx');
  const zip = new PizZip(exported.bytes);
  assert.match(zip.file('word/header1.xml')?.asText() ?? '', /TIMBRADO DO ESCRITÓRIO/);
  assert.match(zip.file('word/document.xml')?.asText() ?? '', /Juntada de documentos/);
  assert.doesNotMatch(zip.file('word/document.xml')?.asText() ?? '', /FATOS DO PROCESSO ANTERIOR/);
  assert.equal((await getPetitionModel(owner, base)).model.content, petitionCatalog.find(item => item.id === base.id)?.content);
});
