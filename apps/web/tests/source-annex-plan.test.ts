import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { googleFixture } from './google-fixture';
import { recordingWriter } from './shared-writing-fixture';
import { updateModelAssignment } from '../src/lib/ai-assignments-core';
import { createUploadRef } from '../src/lib/application/uploads-service';
import { createVaultDocument, createVaultFolder, readVaultDocumentFile, processDocument } from '../src/lib/vault';
import { personPolicy, exposedPolicies } from '../src/lib/content-policy';
import { analyzeAnnexes, generateAnnexes, getAnnexPlan } from '../src/lib/annexes';

async function fixture() {
  const f = await googleFixture(); const caseId = randomUUID();
  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, f.officeId, 'Anexos', f.userId);
  const pdf = await PDFDocument.create(); pdf.addPage(); pdf.addPage();
  const upload = await createUploadRef(f.context, new File([new Uint8Array(await pdf.save())], 'scan.pdf', { type: 'application/pdf' }));
  const scan = await createVaultDocument(f.context, upload, { scope: 'case', caseId, policy: personPolicy('', '') });
  await db.prepare("UPDATE vault_document SET status='ready',extracted_version=1,extracted_sha256=sha256 WHERE id=?").run(scan.id);
  await db.prepare('INSERT INTO vault_document_chunk(id,document_id,office_id,ordinal,stable_reference,content) VALUES(?,?,?,0,?,?)')
    .run(randomUUID(), scan.id, f.officeId, 'página:1', 'Documentos de identificação.');
  const folder = await createVaultFolder(f.officeId, f.userId, caseId, 'Petição reservada', null, { visibility: 'private' }, f.context);
  const petitionUpload = await createUploadRef(f.context, new File(['PETITION_SECRET: laudo familiar protegido está juntado como documento comprobatório para exame da demanda.'], 'peticao.txt', { type: 'text/plain' }));
  const petition = await createVaultDocument(f.context, petitionUpload, { scope: 'case', caseId, folderId: folder.id, policy: personPolicy('', '') });
  await processDocument(petition.id, f.officeId);
  return { ...f, caseId, scan, petition };
}
async function provider(t: Parameters<typeof recordingWriter>[0], f: Awaited<ReturnType<typeof fixture>>, outputs: object[] = [{ documents: [{ label: 'Laudo PETITION_SECRET', startPage: 1, endPage: 1, mention: 'laudo familiar protegido' }] }]) {
  const wire = await recordingWriter(t, f.userId, outputs);
  const connection = await db.prepare('SELECT id FROM ai_connection WHERE name=?').get<{ id: string }>(`Writer fixture ${f.userId}`);
  assert.ok(connection);
  await updateModelAssignment(db, f.userId, { scope: 'task', target: 'extraction.annex_plan', model: { mode: 'explicit', connectionId: connection.id, modelId: 'gpt-6-luna' }, effort: { mode: 'provider_default' } });
  return wire;
}

test('independent plans for one scan retain only their own petitions while known edited plans stay bound', async t => {
  const f = await fixture();
  const publicOutput = { documents: [{ label: 'Identificação', startPage: 1, endPage: 1, mention: 'documento de identificação' }] };
  const wire = await provider(t, f, [publicOutput, { documents: [{ label: 'Laudo PETITION_SECRET', startPage: 1, endPage: 1, mention: 'laudo familiar protegido' }] }, publicOutput]);
  const selected = { caseId: f.caseId, scanDocumentId: f.scan.id };
  const petitionText = 'O documento de identificação está juntado para comprovar os fatos narrados nesta petição independente.';
  const publicPlan = await analyzeAnnexes(f.context, { ...selected, petitionText });
  const privatePlan = await analyzeAnnexes(f.context, { ...selected, petitionDocumentId: f.petition.id });
  await db.prepare('UPDATE vault_document SET deleted_at=CURRENT_TIMESTAMP WHERE id=?').run(f.petition.id);
  await assert.rejects(getAnnexPlan(f.context, selected), { code: 'NOT_FOUND' });
  const items = [{ label: 'Identificação revisada', startPage: 1, endPage: 1 }];
  await assert.rejects(generateAnnexes(f.context, { ...selected, planId: privatePlan.planId, items }), { code: 'NOT_FOUND' });
  const historical = await generateAnnexes(f.context, { ...selected, planId: publicPlan.planId, folderName: 'Plano histórico', items });
  assert.ok((await readVaultDocumentFile(f.officeId, historical.documents[0].id, f.userId)).buffer.length);
  const fresh = await analyzeAnnexes(f.context, { ...selected, petitionText });
  assert.equal(wire.length, 3);
  assert.doesNotMatch(JSON.stringify(wire[2].body), /PETITION_SECRET/);
  assert.notEqual(fresh.planId, publicPlan.planId);
  assert.equal((await getAnnexPlan(f.context, selected)).plan?.planId, fresh.planId);
  const generated = await generateAnnexes(f.context, { ...selected, folderName: 'Novo plano independente', items });
  assert.ok((await readVaultDocumentFile(f.officeId, generated.documents[0].id, f.userId)).buffer.length);
  for (const result of [historical, fresh, generated]) {
    assert.ok(exposedPolicies(result)?.every(policy => policy.guards.every(guard => guard.id !== f.petition.id)));
  }
});
