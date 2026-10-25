import './test-setup';
import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import PizZip from 'pizzip';
import { upsertInstallation } from '../src/lib/judicial/repositories/installations';
import { fixtureKey, fixtureTransport } from '../src/lib/judicial/connectors/transport';
import { claimResearchJob } from '../src/lib/research/jobs';
import { discoverStjResources, enqueueStjResource, linkStjDocument,
  processNextStjResource } from '../src/lib/research/stj-ingest';
import { getResearchOriginal } from '../src/lib/research/storage';
import { stjCkanResources, STJ_FULL_TEXT_DATASET, STJ_MIRROR_DATASET } from '../src/lib/research/sources/stj';

const portal = 'https://dadosabertos.web.stj.jus.br';
async function actor() {
  const userId = randomUUID(), officeId = randomUUID(), email = `${userId}@example.test`;
  (await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId,email,'Operadora'));
  (await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId,'Escritório de teste'));
  (await testDb.prepare("INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)")
    .run(randomUUID(),officeId,userId));
  (await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(userId));
  return { userId, officeId, email };
}
async function source(documents = true) {
  return upsertInstallation({ kind:'ckan', courtCode:'STJ', courtName:'Superior Tribunal de Justiça',
    degree:'superior', system:'not_applicable', purpose:'jurisprudence', baseUrl:`${portal}/`,
    authKind:'none', discoveryStatus:'pilot', permissions:{ query:'permitido', cache:'permitido',
      documents: documents ? 'permitido' : 'nao_esclarecido', redistribution:'permitido', ai:'nao_esclarecido' },
    allowedHosts:['dadosabertos.web.stj.jus.br'], enabled:true, liveTransportEnabled:true,
    rateLimitPerMinute:600, dailyRequestBudget:100_000 });
}
function ckan(slug: string, items: Array<{ id: string; name: string; format: 'JSON' | 'ZIP';
  url: string; last_modified?: string; size?: number }>) {
  return { success:true, result:{ name:slug, license_id:'cc-by', resources:items.map(item =>
    ({...item,state:'active',last_modified:item.last_modified ?? '2026-09-22T00:00:00'})) } };
}
function resource(name: string, format: 'JSON' | 'ZIP' = 'JSON') {
  return { id:randomUUID(), name, format, url:`${portal}/dataset/${randomUUID()}/resource/${randomUUID()}/download/${name}` };
}
function mirror(id: string, documentId: string, registrationNumber = '202600001234') {
  return { id, numeroDocumento:documentId, numeroRegistro:registrationNumber, numeroProcesso:'1234567',
    siglaClasse:'REsp', descricaoClasse:'Recurso Especial', nomeOrgaoJulgador:'SEGUNDA TURMA',
    ministroRelator:'MINISTRA TESTE', dataDecisao:'20260920',
    ementa:'A proteção da criança prevaleceu diante dos cuidados prestados pela avó.' };
}
async function runStj(transport: ReturnType<typeof fixtureTransport>) {
  const job = await claimResearchJob('stj-test-worker',['stj_resource']);
  assert.ok(job);
  await processNextStjResource(job,transport,'stj-test-worker');
  return (await testDb.prepare('SELECT status,error_code FROM research_job WHERE id=?').get(job.id))!;
}

test('descoberta e ingestão de espelho são idempotentes e um recurso antigo não sobrescreve o novo', async () => {
  const installation = await source(), person = (await actor()), native = randomUUID();
  const older = resource('20260920.json'), newer = resource('20260921.json');
  const metadata = ckan(STJ_MIRROR_DATASET,[older,newer]);
  const endpoint = `${portal}/api/3/action/package_show?id=${STJ_MIRROR_DATASET}`;
  const transport = fixtureTransport(new Map([
    [fixtureKey(installation.id,'GET',endpoint),{body:JSON.stringify(metadata)}],
    [fixtureKey(installation.id,'GET',older.url),{body:JSON.stringify([mirror(native,'17')])}],
    [fixtureKey(installation.id,'GET',newer.url),{body:JSON.stringify([{...mirror(native,'17'),
      ementa:'Versão posterior: cuidados da avó comprovados.'}])}],
  ]));
  const found = await discoverStjResources({installationId:installation.id,datasetSlug:STJ_MIRROR_DATASET,
    actorEmail:person.email,transport});
  assert.deepEqual(found.map(item => item.id),[older.id,newer.id]);
  const latest = await enqueueStjResource({installationId:installation.id,datasetSlug:STJ_MIRROR_DATASET,
    resource:found[1],actorEmail:person.email});
  assert.equal((await runStj(transport)).status,'completed');
  const first = (await testDb.prepare(`SELECT j.id,j.source_url,m.current_version_id FROM research_judgment j
    JOIN research_material m ON m.judgment_id=j.id AND m.kind='ementa'
    WHERE j.installation_id=? AND j.source_judgment_id=?`).get(installation.id,native))!;
  assert.equal(first.source_url,newer.url);
  const replay = await enqueueStjResource({installationId:installation.id,datasetSlug:STJ_MIRROR_DATASET,
    resource:found[1],actorEmail:person.email});
  assert.equal(replay.jobId,latest.jobId);
  const old = await enqueueStjResource({installationId:installation.id,datasetSlug:STJ_MIRROR_DATASET,
    resource:found[0],actorEmail:person.email});
  assert.notEqual(old.jobId,latest.jobId);
  assert.equal((await runStj(transport)).status,'completed');
  const after = (await testDb.prepare("SELECT current_version_id FROM research_material WHERE judgment_id=? AND kind='ementa'")
    .get(first.id))!;
  assert.equal(after.current_version_id,first.current_version_id);
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM research_judgment WHERE source_judgment_id=?')
    .get(native))!.n,1);
});

test('ZIP de íntegras só publica após vínculo explícito, inclusive ao reprocessar SHA igual', async () => {
  const installation = await source(), person = (await actor()), native = randomUUID();
  const mirrorFile = resource('20260920.json');
  const metadataFile = resource('metadados20260921.json');
  const zipFile = resource('20260921.zip','ZIP');
  const zip = new PizZip();
  zip.file('20260921/70001.txt','Relatório e voto completos sobre a proteção da criança pela avó.');
  const zipBytes = zip.generate({type:'nodebuffer'}) as Buffer;
  const transport = fixtureTransport(new Map([
    [fixtureKey(installation.id,'GET',mirrorFile.url),{body:JSON.stringify([mirror(native,'70001')])}],
    [fixtureKey(installation.id,'GET',metadataFile.url),{body:JSON.stringify([{
      SeqDocumento:'70001',numeroRegistro:'202600001234',tipoDocumento:'ACÓRDÃO',dataPublicacao:'2026-09-21'}])}],
    [fixtureKey(installation.id,'GET',zipFile.url),{body:zipBytes,contentType:'application/octet-stream'}],
  ]));
  const mirrorCandidate = stjCkanResources(ckan(STJ_MIRROR_DATASET,[mirrorFile]),STJ_MIRROR_DATASET)[0];
  const fullCandidates = stjCkanResources(ckan(STJ_FULL_TEXT_DATASET,[metadataFile,zipFile]),STJ_FULL_TEXT_DATASET);
  const metadataCandidate = fullCandidates.find(item => item.kind === 'full_text_json')!;
  const zipCandidate = fullCandidates.find(item => item.kind === 'full_text_zip')!;
  for (const [datasetSlug,item] of [[STJ_MIRROR_DATASET,mirrorCandidate],
    [STJ_FULL_TEXT_DATASET,metadataCandidate],[STJ_FULL_TEXT_DATASET,zipCandidate]] as const) {
    await enqueueStjResource({installationId:installation.id,datasetSlug,resource:item,actorEmail:person.email});
    assert.equal((await runStj(transport)).status,'completed');
  }
  const judgment = (await testDb.prepare('SELECT id FROM research_judgment WHERE installation_id=? AND source_judgment_id=?')
    .get(installation.id,native))!;
  assert.equal((await testDb.prepare("SELECT count(*) AS n FROM research_material_version v JOIN research_material m ON m.id=v.material_id WHERE m.judgment_id=? AND m.kind='full_text'")
    .get(judgment.id))!.n,0);
  assert.equal((await testDb.prepare("SELECT reason FROM research_quarantine WHERE reason='link_missing' ORDER BY created_at DESC LIMIT 1")
    .get())!.reason,'link_missing');
  await linkStjDocument({installationId:installation.id,mirrorId:native,documentId:'70001',
    evidenceUrl:metadataFile.url,evidenceNote:'Operadora conferiu SeqDocumento e número de registro nas duas fontes.',
    actorEmail:person.email});
  await enqueueStjResource({installationId:installation.id,datasetSlug:STJ_FULL_TEXT_DATASET,
    resource:zipCandidate,actorEmail:person.email,force:true});
  assert.equal((await runStj(transport)).status,'completed');
  const version = (await testDb.prepare(`SELECT v.text_content FROM research_material_version v
    JOIN research_material m ON m.current_version_id=v.id WHERE m.judgment_id=? AND m.kind='full_text'`)
    .get(judgment.id))!;
  assert.match(String(version.text_content),/Relatório e voto completos/);
  const saved = (await testDb.prepare('SELECT content_sha256,original_storage_key FROM research_source_resource WHERE source_resource_id=?')
    .get(zipFile.id))!;
  assert.equal(saved.content_sha256,createHash('sha256').update(zipBytes).digest('hex'));
  assert.deepEqual(await getResearchOriginal(String(saved.original_storage_key)),zipBytes);
  await assert.rejects(linkStjDocument({installationId:installation.id,mirrorId:native,
    documentId:'70002',evidenceUrl:metadataFile.url,evidenceNote:'Tentativa sem metadado existente.',
    actorEmail:person.email}), { code:'not_found' });
});
