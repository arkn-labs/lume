import { fixtureSession } from './session-fixture';
import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { reviewCitations } from '../src/lib/citations/review';
import { conversationSources, recordSources, sourcesFromTool } from '../src/lib/citations/sources';
import { saveConnection, connectionView } from '../src/lib/typesafe/config';
import { connectionSettings } from '../src/lib/typesafe/contracts';
import type { DecisionRequest } from '../src/lib/typesafe/client';
import { createConversation } from '../src/lib/ai-store';
import { runCapability } from '../src/lib/agent-tools';
import { createUploadRef } from '../src/lib/application/uploads-service';
import { createVaultDocument, processDocument } from '../src/lib/vault';
import { personPolicy } from '../src/lib/content-policy';

const text = [
  'Dos fatos. O réu, no processo 1234567-89.2024.8.26.0100, não pagou.',
  '',
  'Requer a citação, nos termos do art. 319, IV, do CPC. A mora gera juros desde o evento danoso (Súmula 54 do STJ).',
  '',
  'O STJ decidiu no REsp 1.234.567/SP que o dano é presumido. Aplica-se a Lei 8.078/1990.',
].join('\n');
const noul = (value: number) => ({ type: 'noul' as const, noul: value });

async function fixture() {
  const officeId = randomUUID(), userId = randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório');
  await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@test.local`, 'Advogada');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(userId);
  return { officeId, userId, sessionId: await fixtureSession(userId) };
}

test('citations: Jev decides what is a citation and whether the consulted source backs it', async () => {
  const owner = await fixture();
  await saveConnection(owner.userId, connectionSettings.parse({ apiKey: `fake-${owner.officeId}`, enabled: true, documents: 'enabled', version: (await connectionView()).version }));
  const conversation = await createConversation(testDb, owner);
  const upload = await createUploadRef(owner, new File(['O art. 319 do CPC lista os requisitos da petição inicial.'], 'manual.txt', { type: 'text/plain' }));
  const document = await createVaultDocument(owner, upload, { scope: 'library', policy: personPolicy('', '') });
  await processDocument(document.id, owner.officeId);
  const consulted = await runCapability(owner, 'k5_knowledge_search', { query: 'requisitos petição inicial' });
  await recordSources(owner, conversation.id, [
    ...sourcesFromTool('k5_research_score_jurisprudence', { results: [{ title: 'REsp 1.234.567/SP', court: 'STJ', caseNumber: '1.234.567', url: 'https://stj.jus.br/resp', summary: 'Dano moral presumido em negativação indevida.', linkFound: true },
      { title: 'REsp inventado', court: 'STJ', caseNumber: '9.999.999', url: 'https://stj.jus.br/inventado', summary: 'Sem fonte.', linkFound: false }] }),
    ...sourcesFromTool('k5_knowledge_search', consulted),
  ]);
  const sources = await conversationSources(owner, conversation.id);
  assert.equal(sources.length, 2);

  const asked: string[] = [];
  const sentCitations: Array<{ text: string; paragraph: string }> = [];
  const send = async (_key: string, request: DecisionRequest) => {
    asked.push(...Object.keys(request.questions));
    const state = request.state as { citations: Array<{ text: string; paragraph: string }> };
    sentCitations.push(...state.citations);
    const pick = (name: string, value: string, confidence: number) => {
      const keys = Object.keys((request.questions[name] as { criteria: Record<string, string> }).criteria);
      const rest = (1 - confidence) / (keys.length - 1);
      return { type: 'choice' as const, choice: value, confidence, probabilities: Object.fromEntries(keys.map(key => [key, key === value ? confidence : rest])) };
    };
    const answers = Object.fromEntries(Object.keys(request.questions).map(name => {
      const [kind, index] = name.split('_');
      const citation = state.citations[Number(index)].text;
      if (kind === 'kind') return [name, citation.includes('-89.2024') ? pick(name, 'mention', 0.95) : pick(name, citation.startsWith('REsp') || citation.startsWith('Súmula') ? 'precedent' : 'statute', 0.9)];
      if (kind === 'match') return [name, noul(0.92)];
      return [name, citation.startsWith('REsp') ? pick(name, 'supports', 0.93) : pick(name, 'partial', 0.8)];
    }));
    return { model: request.model, usage: { input_tokens: 10, output_tokens: 0 }, answers };
  };
  const review = await reviewCitations(owner, text, sources, { send });
  assert.equal(review.status, 'evaluated');
  assert.deepEqual(sentCitations.map(citation => citation.text), [
    '1234567-89.2024.8.26.0100', 'art. 319, IV, do CPC', 'Súmula 54 do STJ', 'REsp 1.234.567/SP', 'Lei 8.078/1990',
  ]);
  assert.match(sentCitations.find(citation => citation.text === 'art. 319, IV, do CPC')!.paragraph, /^Requer a citação/);
  assert.equal(review.mentions, 1, 'the client case number is not a citation');
  assert.deepEqual(review.items.map(item => [item.text, item.kind, item.status, item.source?.title ?? null]), [
    ['art. 319, IV, do CPC', 'statute', 'weak', sources.find(source => source.kind === 'vault')!.title],
    ['Súmula 54 do STJ', 'precedent', 'no_source', null],
    ['REsp 1.234.567/SP', 'precedent', 'verified', 'REsp 1.234.567/SP'],
    ['Lei 8.078/1990', 'statute', 'no_source', null],
  ]);
  assert.equal(asked.filter(name => name.startsWith('match_')).length, 2);

  await saveConnection(owner.userId, connectionSettings.parse({ enabled: true, documents: 'off', version: (await connectionView()).version }));
  const offline = await reviewCitations(owner, text, sources, { send });
  assert.equal(offline.status, 'disabled');
  assert.equal(offline.mentions, 0);
  assert.deepEqual(offline.items.map(item => item.status), ['no_source', 'unchecked', 'no_source', 'unchecked', 'no_source']);
});

test('citations: a corpus judgment the Lume read is a conversation source until its catalog is revoked', async () => {
  const owner = await fixture();
  const installationId = randomUUID(), judgmentId = randomUUID(), materialId = randomUUID(), versionId = randomUUID(), sourceJudgmentId = randomUUID();
  const ementa = 'Usucapião extraordinária. Art. 1.238 do Código Civil. Posse por quinze anos.';
  await testDb.prepare(`INSERT INTO judicial_source_installation(id,kind,court_code,court_name,degree,system,purpose,auth_kind,discovery_status,permission_query,permission_cache,permission_documents,permission_redistribution,permission_ai,enabled)
    VALUES(?,'jurisprudence_api',?,'STJ','second','proprietary','jurisprudence','none','pilot','permitido','permitido','permitido','permitido','permitido',1)`).run(installationId, installationId.slice(0, 8));
  await testDb.prepare(`INSERT INTO research_judgment(id,installation_id,source_judgment_id,tribunal,case_number,title,source_url,metadata_hash,collected_at,status)
    VALUES(?,?,?,'STJ','1.234.567','REsp 1.234.567/SP','https://stj.jus.br/resp','fixture',CURRENT_TIMESTAMP,'active')`).run(judgmentId, installationId, sourceJudgmentId);
  await testDb.prepare("INSERT INTO research_material(id,judgment_id,kind,status,current_version_id) VALUES(?,?,'ementa','ready',?)").run(materialId, judgmentId, versionId);
  await testDb.prepare(`INSERT INTO research_material_version(id,material_id,sha256,mime_type,byte_size,text_content,parser_version,citation_metadata_json,metadata_revision,collected_at,published_at)
    VALUES(?,?,?,'text/plain',?,?,'fixture',?::jsonb,1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`).run(versionId, materialId, createHash('sha256').update(ementa).digest('hex'), ementa.length, ementa, JSON.stringify({tribunal:'STJ',courtUnit:null,caseNumber:'1.234.567',title:'REsp 1.234.567/SP',decisionDate:null,sourceUrl:'https://stj.jus.br/resp',sourceJudgmentId}));
  const conversation = await createConversation(testDb, owner);
  await recordSources(owner, conversation.id, sourcesFromTool('k5_research_get_judgment', await runCapability(owner, 'k5_research_get_judgment', { judgmentId })));
  const [source] = await conversationSources(owner, conversation.id);
  assert.deepEqual([source.kind, source.title, source.court, source.caseNumber, source.url, source.text],
    ['web_jurisprudence', 'REsp 1.234.567/SP', 'STJ', '1.234.567', 'https://stj.jus.br/resp', ementa]);
  await testDb.prepare("UPDATE judicial_source_installation SET permission_ai='proibido' WHERE id=?").run(installationId);
  assert.deepEqual(await conversationSources(owner, conversation.id), []);
});

test('citations: web_search sources and repeated/long recordSources writes are idempotent and respect the 4000-char limit', async () => {
  const owner = await fixture();
  const conversation = await createConversation(testDb, owner);
  const longArticle = `Art. 5º da Constituição Federal. ${'Inciso de texto oficial. '.repeat(220)}`;
  assert.ok(longArticle.length > 4_000);
  const exaSources = sourcesFromTool('web_search', {
    results: [
      { title: 'Art. 5º CF — Planalto', url: 'https://www.planalto.gov.br/ccivil_03/constituicao/constituicao.htm', publishedDate: null, text: longArticle },
    ],
  });
  assert.equal(exaSources.length, 1);
  assert.equal(exaSources[0]!.kind, 'web');

  // Record a blank-text placeholder first, then the full text, then repeat the blank placeholder.
  await recordSources(owner, conversation.id, [{ kind: 'web', ref: exaSources[0]!.ref, url: exaSources[0]!.url, title: '', text: '' }]);
  await recordSources(owner, conversation.id, exaSources);
  await recordSources(owner, conversation.id, [{ kind: 'web', ref: exaSources[0]!.ref, url: exaSources[0]!.url, title: '', text: '' }]);

  const stored = await conversationSources(owner, conversation.id);
  assert.equal(stored.length, 1);
  assert.equal(stored[0]!.title, 'Art. 5º CF — Planalto');
  assert.equal(stored[0]!.text.length, 4_000);
  assert.match(stored[0]!.text, /^Art\. 5º da Constituição Federal\./);
});
