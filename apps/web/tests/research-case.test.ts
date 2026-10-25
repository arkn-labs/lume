import { fixtureSession } from './session-fixture';
import './test-setup';
import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { WorkspaceContext } from '../src/lib/application/context';
import { saveResearchCaseProfile } from '../src/lib/research/case-profile';
import { assessResearchCaseMaterial, processNextResearchAssessment } from '../src/lib/research/case-assessment';
import { addResearchCaseReference, updateResearchCaseReference } from '../src/lib/research/case-references';
import { selectedPinnedResearchSources, selectedResearchSources } from '../src/lib/ai-sources';
import { exportUsageDataset, listUsageExamples, reviewUsageExample } from '../src/lib/usage-evaluation/service';
import { personPolicy } from '../src/lib/content-policy';
import { rerankResearchResults } from '../src/lib/typesafe/research-rerank';
import { saveConnection, connectionView } from '../src/lib/typesafe/config';
import { connectionSettings } from '../src/lib/typesafe/contracts';
import type { DecisionTransport } from '../src/lib/typesafe/client';

async function fixture() {
  const officeId = randomUUID(), userId = randomUUID(), caseId = randomUUID(), documentId = randomUUID(), chunkId = randomUUID();
  (await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório de teste'));
  (await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@example.test`, 'Advogada'));
  (await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId));
  (await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, officeId, 'Caso da cliente', userId));
  (await testDb.prepare(`INSERT INTO vault_document(id,office_id,case_id,scope,original_name,stored_name,mime_type,byte_size,sha256,status,created_by)
    VALUES(?,?,?,'case','relato.txt',?,'text/plain',100,?,'ready',?)`)
    .run(documentId, officeId, caseId, randomUUID(), randomUUID().replaceAll('-', ''), userId));
  await testDb.prepare(`INSERT INTO vault_document_version(id,office_id,document_id,version,original_name,stored_name,mime_type,byte_size,sha256,created_by,is_active)
    SELECT ?,office_id,id,1,original_name,stored_name,mime_type,byte_size,sha256,created_by,1 FROM vault_document WHERE id=?`).run(randomUUID(), documentId);
  await testDb.prepare('UPDATE vault_document SET extracted_version=1,extracted_sha256=sha256 WHERE id=?').run(documentId);
  (await testDb.prepare('INSERT INTO vault_document_chunk(id,document_id,office_id,ordinal,stable_reference,content) VALUES(?,?,?,?,?,?)')
    .run(chunkId, documentId, officeId, 0, 'linha:1', 'A avó cuida da criança desde janeiro, conforme o relatório anexado.'));
  return { context: { officeId, userId, sessionId: await fixtureSession(userId) } as WorkspaceContext, caseId, documentId, chunkId };
}

async function publicMaterial() {
  const installationId = randomUUID(), judgmentId = randomUUID(), materialId = randomUUID(), versionId = randomUUID(), chunkId = randomUUID();
  (await testDb.prepare(`INSERT INTO judicial_source_installation(id,kind,court_code,court_name,degree,system,purpose,auth_kind,discovery_status,
    permission_query,permission_cache,permission_documents,permission_redistribution,permission_ai,enabled)
    VALUES(?,'jurisprudence_api',?,'Tribunal de Justiça','second','proprietary','jurisprudence','none','pilot',
    'permitido','permitido','permitido','permitido','permitido',1)`).run(installationId, `TJ${installationId.slice(0, 6)}`));
  (await testDb.prepare(`INSERT INTO research_judgment(id,installation_id,source_judgment_id,tribunal,title,metadata_hash,collected_at,status)
    VALUES(?,?,?,?,?,?,?,'active')`).run(judgmentId, installationId, randomUUID(), 'TJDFT', 'Guarda pela avó', 'abc', '2026-09-01'));
  (await testDb.prepare(`INSERT INTO research_material(id,judgment_id,kind,status,current_version_id) VALUES(?,?,'ementa','ready',?)`)
    .run(materialId, judgmentId, versionId));
  const text = 'Acórdão sobre guarda da criança pela avó em situação de cuidado continuado.';
  (await testDb.prepare(`INSERT INTO research_material_version(id,material_id,sha256,mime_type,byte_size,text_content,parser_version,citation_metadata_json,
    metadata_revision,collected_at,published_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .run(versionId, materialId, randomUUID().replaceAll('-', ''), 'text/plain', text.length, text, 'v1',
      JSON.stringify({ tribunal: 'TJDFT', title: 'Guarda pela avó', courtUnit: null, caseNumber: '0001', decisionDate: '2026-01-02', sourceUrl: 'https://example.test/julgado' }),
      1, '2026-09-01', '2026-09-01'));
  (await testDb.prepare('INSERT INTO research_chunk(id,material_version_id,ordinal,text_content,reference) VALUES(?,?,0,?,?)')
    .run(chunkId, versionId, text, 'ementa:1'));
  return { installationId, judgmentId, materialId, versionId, chunkId, text };
}

const profileInput = (f: Awaited<Awaited<ReturnType<typeof fixture>>>) => ({ caseId: f.caseId, expectedVersion: 0,
  legalQuestion: 'Quando a guarda pode ser atribuída à avó?', objective: 'Avaliar pedido de guarda.',
  thesis: 'A guarda deve permanecer com a avó.',
  documentedFacts: [{ text: 'A avó cuida da criança desde janeiro.', documentIds: [f.documentId], chunkIds: [f.chunkId] }],
  allegedFacts: ['O pai está ausente.'], gaps: ['Falta comprovar a rotina escolar.'], documentIds: [f.documentId] });

const sendOpposes: DecisionTransport = async (_key, request) => ({ model: request.model, usage: { input_tokens: 100, output_tokens: 20 },
  answers: Object.fromEntries(Object.entries(request.questions).map(([name, question]) => {
    if (question.type === 'score') {
      const score = name === 'factual' ? 3 : 4;
      return [name, { type: 'score', score, confidence: 0.8,
        probabilities: Object.fromEntries(question.criteria.map((_, i) => [String(i), Number(i === score)])) }];
    }
    const choice = name === 'stance' ? 'opposes' : 'adequate';
    return [name, { type: 'choice', choice, confidence: 0.8,
      probabilities: Object.fromEntries(Object.keys(question.criteria ?? {}).map(key => [key, Number(key === choice)])) }];
  })) });

async function enableResearch(f: Awaited<ReturnType<typeof fixture>>) {
  await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(f.context.userId);
  await saveConnection(f.context.userId, connectionSettings.parse({ apiKey: 'synthetic-key-not-secret', enabled: true,
    research: 'enabled', version: (await connectionView()).version }));
}

test('different judgments for the same question and facts stay in one evaluation split', async () => {
  const owner = await fixture();
  await saveResearchCaseProfile(owner.context, profileInput(owner));
  await enableResearch(owner);
  for (const suffix of ['Primeiro precedente.', 'Segundo precedente.']) {
    const material = await publicMaterial(), text = `${material.text} ${suffix}`;
    await testDb.prepare('UPDATE research_material_version SET text_content=? WHERE id=?').run(text, material.versionId);
    await testDb.prepare('UPDATE research_chunk SET text_content=? WHERE id=?').run(text, material.chunkId);
    const assessment = await assessResearchCaseMaterial(owner.context, { caseId: owner.caseId, materialVersionId: material.versionId });
    await processNextResearchAssessment({ send: sendOpposes });
    await addResearchCaseReference(owner.context, { caseId: owner.caseId, materialVersionId: material.versionId,
      purpose: 'foundation', assessmentId: assessment.id });
    const example = (await listUsageExamples(owner.context)).find(value => value.review.kind === 'pending')!;
    await reviewUsageExample(owner.context, { id: example.id, kind: 'ranking', inputDigest: example.inputDigest, version: 0, label: 'relevant' });
  }
  const { examples } = await exportUsageDataset(owner.context);
  assert.equal(examples.length, 2);
  assert.notEqual(examples[0].inputDigest, examples[1].inputDigest);
  assert.equal(new Set(examples.map(example => example.split)).size, 1, 'the same research context cannot enter both development and validation');
});

test('research rerank uses its own mode and private versioned cache', async () => {
  const a = (await fixture()), b = (await fixture());
  (await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(a.context.userId));
  await saveConnection(a.context.userId, connectionSettings.parse({ apiKey: 'synthetic-key-not-secret', enabled: true,
    rag: 'off', research: 'shadow', version: (await connectionView()).version }));
  const candidates = [{ id: 'a', text: 'Pouco útil.', versionFingerprint: 'v1' }, { id: 'b', text: 'Diretamente útil.', versionFingerprint: 'v1' }];
  let calls = 0;
  const send: DecisionTransport = async (_key, request) => {
    calls++;
    return { model: request.model, usage: { input_tokens: 20, output_tokens: 10 }, answers: Object.fromEntries(
      Object.entries(request.questions).map(([name, question]) => {
        const score = name.endsWith('_0') ? 0 : 4;
        return [name, { type: 'score', score, confidence: 1,
          probabilities: Object.fromEntries((question.type === 'score' ? question.criteria : []).map((_, i) => [String(i), Number(i === score)])) }];
      })) };
  };
  const first = await rerankResearchResults(a.context, 'guarda à avó', candidates, { send, policies: candidate => [personPolicy('',candidate.text)] });
  assert.equal(first.applied, false); assert.deepEqual(first.candidates, candidates);
  assert.equal((await rerankResearchResults(a.context, 'guarda à avó', candidates, { send, policies: candidate => [personPolicy('',candidate.text)] })).status, 'evaluated');
  assert.equal(calls, 1);
  await saveConnection(a.context.userId, connectionSettings.parse({ apiKey: 'synthetic-key-not-secret', enabled: true,
    rag: 'off', research: 'enabled', version: (await connectionView()).version }));
  const enabled = await rerankResearchResults(a.context, 'guarda à avó', candidates, { send, policies: candidate => [personPolicy('',candidate.text)] });
  assert.equal(enabled.applied, true); assert.deepEqual(enabled.candidates.map(item => item.id), ['b', 'a']);
  assert.equal(calls, 2);

  assert.equal((await rerankResearchResults(b.context, 'guarda à avó', candidates, { send, policies: candidate => [personPolicy('',candidate.text)] })).status, 'evaluated');
  assert.equal(calls, 3);
  const changed = await rerankResearchResults(a.context, 'guarda à avó', [{ ...candidates[0], versionFingerprint: 'v2' }, candidates[1]], { send, policies: candidate => [personPolicy('',candidate.text)] });
  assert.equal(changed.status, 'evaluated'); assert.equal(calls, 4);
});

test('reference update changes only its pinned version; exhausted leases terminate', async () => {
  const a = (await fixture()), material = (await publicMaterial());
  await saveResearchCaseProfile(a.context, profileInput(a));
  const oldAssessment = await assessResearchCaseMaterial(a.context, { caseId: a.caseId, materialVersionId: material.versionId });
  const oldLink = await addResearchCaseReference(a.context, { caseId: a.caseId, materialVersionId: material.versionId,
    purpose: 'foundation', assessmentId: oldAssessment.id, bypassEvaluation: true });
  const newVersionId = randomUUID(), newChunkId = randomUUID(), newText = 'Acórdão atualizado: guarda provisória pela avó.';
  (await testDb.prepare(`INSERT INTO research_material_version(id,material_id,sha256,mime_type,byte_size,text_content,parser_version,citation_metadata_json,
    metadata_revision,collected_at,published_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .run(newVersionId, material.materialId, randomUUID().replaceAll('-', ''), 'text/plain', newText.length, newText,
      'v1', JSON.stringify({ title: 'Guarda provisória', tribunal: 'TJDFT' }), 2, '2026-09-02', '2026-09-02'));
  (await testDb.prepare('INSERT INTO research_chunk(id,material_version_id,ordinal,text_content,reference) VALUES(?,?,0,?,?)')
    .run(newChunkId, newVersionId, newText, 'ementa:1'));
  (await testDb.prepare('UPDATE research_material SET current_version_id=? WHERE id=?').run(newVersionId, material.materialId));
  const newAssessment = await assessResearchCaseMaterial(a.context, { caseId: a.caseId, materialVersionId: newVersionId });
  await assert.rejects(updateResearchCaseReference(a.context, { referenceId: oldLink.id, expectedVersion: oldLink.version,
    materialVersionId: newVersionId }), { code: 'APPROVAL_REQUIRED' });
  const updated = await updateResearchCaseReference(a.context, { referenceId: oldLink.id, expectedVersion: oldLink.version,
    materialVersionId: newVersionId, assessmentId: newAssessment.id, bypassEvaluation: true });
  assert.equal(updated.materialVersionId, newVersionId);
  assert.equal((await selectedResearchSources(a.context, a.caseId, [oldLink.id]))[0].text, newText);
  assert.equal((await selectedPinnedResearchSources(a.context, a.caseId,
    [{ referenceId: oldLink.id, materialVersionId: material.versionId }]))[0].text, material.text);
  const exhaustedId = randomUUID();
  (await testDb.prepare(`INSERT INTO research_case_assessment(id,office_id,case_id,material_version_id,requested_by,input_fingerprint,status,mode,question_version,
    attempts,lease_until) VALUES(?,?,?,?,?,?,'running','enabled','test',5,0)`).run(exhaustedId, a.context.officeId, a.caseId, newVersionId,
      a.context.userId, randomUUID()));
  assert.equal(await processNextResearchAssessment(), true);
  assert.equal((await testDb.prepare('SELECT status FROM research_case_assessment WHERE id=?').get(exhaustedId))!.status, 'unavailable');
});
