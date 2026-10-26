import { fixtureSession } from './session-fixture';
import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { WorkspaceContext } from '../src/lib/application/context';
import { upsertInstallation } from '../src/lib/judicial/repositories/installations';
import { type SourceJudgment } from '../src/lib/research/sources/tjdft';
import { upsertSourceJudgment } from '../src/lib/research/catalog';
import { searchResearchCorpus, startResearchSearch, getResearchSearch, getResearchJudgment, listResearchHistory, requestResearchMaterial, getResearchOriginal as getResearchOriginalForUser } from '../src/lib/application/research-service';
import { fixtureTransport, fixtureKey } from '../src/lib/judicial/connectors/transport';
import { processNextResearchExternalJob } from '../src/lib/research/worker';
import { enqueueResearchJob } from '../src/lib/research/jobs';
import { stageResearchPdf, processNextResearchExtraction } from '../src/lib/research/pdf';
import { getResearchOriginal, putResearchOriginal, researchStorageKey, sweepResearchOrphans } from '../src/lib/research/storage';
import { createHash } from 'node:crypto';
import { ConnectorError } from '../src/lib/judicial/contracts';
import type { Transport } from '../src/lib/judicial/connectors/transport';
import { publishMaterialText } from '../src/lib/research/catalog';
import { ResearchError } from '../src/lib/research/contracts';
import { testStorageRoot } from './test-setup';
import { utimes } from 'node:fs/promises';
import { resolve } from 'node:path';

async function actor(): Promise<WorkspaceContext> {
  const officeId=randomUUID(),userId=randomUUID();
  (await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId,`${userId}@test.invalid`,'Pesquisador'));
  (await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId,'Escritório de teste'));
  (await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(),officeId,userId));
  return {officeId,userId,sessionId:await fixtureSession(userId)};
}
async function source() {
  return upsertInstallation({kind:'jurisprudence_api',courtCode:'TJDFT',courtName:'Tribunal de Justiça do Distrito Federal',
    degree:'second',system:'proprietary',purpose:'jurisprudence',baseUrl:'https://jurisdf.tjdft.jus.br/',
    authKind:'none',discoveryStatus:'pilot',permissions:{query:'permitido',cache:'permitido',
      documents:'permitido',redistribution:'permitido',ai:'nao_esclarecido'},
    allowedHosts:['jurisdf.tjdft.jus.br'],enabled:true,liveTransportEnabled:true,
    rateLimitPerMinute:600,dailyRequestBudget:1000});
}
function record(id:string,ementa='Guarda judicial concedida à avó materna'):SourceJudgment {
  return {sourceJudgmentId:id,tribunal:'TJDFT',courtUnit:'Turma Cível',caseNumber:`070${id}-00.2023.8.07.0001`,
    className:'Apelação',rapporteur:'Relatoria',title:`Julgado ${id}`,decisionDate:'2023-06-21',sourceUpdatedAt:null,
    sourceUrl:null,ementa,fullText:null,fullTextStatus:'unavailable'};
}

function onePagePdf():Buffer {
  const stream='BT /F1 24 Tf 72 720 Td (Guarda a avo materna) Tj ET';
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let content='%PDF-1.4\n';
  const offsets=[0];
  for (const [index,object] of objects.entries()) { offsets.push(Buffer.byteLength(content)); content+=`${index+1} 0 obj\n${object}\nendobj\n`; }
  const xref=Buffer.byteLength(content);
  content+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) content+=`${String(offset).padStart(10,'0')} 00000 n \n`;
  content+=`trailer\n<< /Root 1 0 R /Size ${objects.length+1} >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(content,'ascii');
}

test('PDF binário preserva bytes/hash e o worker publica texto extraído por página',async()=>{
  (await testDb.exec("UPDATE research_job SET status='cancelled' WHERE status IN ('queued','running')"));
  const person=(await actor());
  const installation=await upsertInstallation({kind:'ckan',courtCode:'STJ',courtName:'Superior Tribunal de Justiça',
    degree:'superior',system:'not_applicable',purpose:'jurisprudence',baseUrl:'https://dadosabertos.web.stj.jus.br/',
    authKind:'none',discoveryStatus:'pilot',permissions:{query:'permitido',cache:'permitido',documents:'permitido',
      redistribution:'permitido',ai:'nao_esclarecido'},allowedHosts:['dadosabertos.web.stj.jus.br'],enabled:true,
    liveTransportEnabled:true,rateLimitPerMinute:600,dailyRequestBudget:1000});
  const judgmentId=await upsertSourceJudgment(installation,{...record(`stj-${randomUUID()}`),tribunal:'STJ',
    ementa:'Guarda à avó',fullTextStatus:'pending'});
  const bytes=onePagePdf();
  const transport=fixtureTransport(new Map([[fixtureKey(installation.id,'GET','/sample.pdf'),
    {contentType:'application/pdf',body:bytes}]]));
  const downloaded=await transport.requestBinary!(installation,'/sample.pdf',{maxBytes:50*1024*1024});
  assert.deepEqual(downloaded.bytes,bytes);
  const versionId=await stageResearchPdf(installation,judgmentId,downloaded.bytes,'https://dadosabertos.web.stj.jus.br/sample.pdf');
  const material=(await testDb.prepare("SELECT id FROM research_material WHERE judgment_id=? AND kind='full_text'").get(judgmentId))!;
  await enqueueResearchJob({officeId:person.officeId,userId:person.userId,installationId:installation.id,
    materialId:String(material.id),kind:'extract_material',request:{versionId},idempotencyKey:`extract:${versionId}`});
  assert.equal(await processNextResearchExtraction(),true);
  const version=(await testDb.prepare('SELECT sha256,storage_key,text_content,published_at FROM research_material_version WHERE id=?').get(versionId))!;
  assert.equal(version.sha256,createHash('sha256').update(bytes).digest('hex'));
  assert.deepEqual(await getResearchOriginal(String(version.storage_key)),bytes);
  assert.match(String(version.text_content),/Guarda a avo materna/);
  assert.ok(version.published_at);
  assert.equal((await testDb.prepare('SELECT reference FROM research_chunk WHERE material_version_id=?').get(versionId))!.reference,'página:1');
});

test('Worker sem bindings compartilhados recusa original antes do filesystem',async()=>{
  const installation=await source();
  const judgmentId=await upsertSourceJudgment(installation,{
    ...record(`runtime-${randomUUID()}`),fullText:'AMOSTRA DE TESTE: inteiro teor local.',fullTextStatus:'ready',
  });
  const row=(await testDb.prepare("SELECT current_version_id FROM research_material WHERE judgment_id=? AND kind='full_text'")
    .get(judgmentId)) as {current_version_id:string}|undefined;
  assert.ok(row?.current_version_id);
  const person=(await actor());
  assert.match(Buffer.from((await getResearchOriginalForUser(person,row.current_version_id)).bytes).toString('utf8'),/AMOSTRA DE TESTE/);
  const storageKey=(await testDb.prepare('SELECT storage_key FROM research_material_version WHERE id=?')
    .get(row.current_version_id)) as {storage_key:string}|undefined;
  assert.ok(storageKey?.storage_key);
  const previous=process.env.K5_RUNTIME;
  const unsupported=(error: unknown) => error instanceof ResearchError && error.code==='unsupported' &&
    /pesquisa está temporariamente indisponível/.test(error.message);
  try {
    process.env.K5_RUNTIME='cloudflare';
    await assert.rejects(getResearchOriginalForUser(person,row.current_version_id),unsupported);
    await assert.rejects(getResearchOriginal(storageKey.storage_key),unsupported);
    await assert.rejects(putResearchOriginal(Buffer.from('outro original'),'txt'),unsupported);
  } finally {
    if (previous===undefined) delete process.env.K5_RUNTIME;
    else process.env.K5_RUNTIME=previous;
  }
});

test('revogar documentos durante transporte impede publicação e retira inteiro teor do FTS',async()=>{
  (await testDb.exec("UPDATE research_job SET status='cancelled' WHERE status IN ('queued','running')"));
  const installation=await source(),person=(await actor()),token=`revoga${randomUUID().replaceAll('-','')}`;
  const id=await upsertSourceJudgment(installation,{...record(token,`${token} ementa`),fullTextStatus:'pending'});
  await publishMaterialText(installation,id,'full_text','termoexclusivofulltext revogado','text/plain');
  assert.equal((await searchResearchCorpus(person,{theme:'termoexclusivofulltext'})).results.some((item)=>item.id===id),true);
  (await testDb.prepare("UPDATE judicial_source_installation SET permission_documents='proibido' WHERE id=?").run(installation.id));
  assert.equal((await searchResearchCorpus(person,{theme:'termoexclusivofulltext'})).results.some((item)=>item.id===id),false);
  await assert.rejects(publishMaterialText(installation,id,'full_text','versão publicada após revogação','text/plain'),
    /deixou de permitir/);
  assert.equal((await testDb.prepare(`SELECT count(*) AS n FROM research_material_version v
    JOIN research_material m ON m.id=v.material_id WHERE m.judgment_id=? AND m.kind='full_text'`).get(id))!.n,1);
  (await testDb.prepare("UPDATE judicial_source_installation SET permission_documents='permitido' WHERE id=?").run(installation.id));

  const pending=`pending${randomUUID().replaceAll('-','')}`;
  const pendingId=await upsertSourceJudgment(installation,{...record(pending,`${pending} ementa`),fullTextStatus:'pending'});
  const search=await startResearchSearch(person,{theme:pending,includeSources:false,idempotencyKey:randomUUID()});
  const fixture=fixtureTransport(new Map([[fixtureKey(installation.id,'POST','/api/v1/pesquisa'),{
    body:JSON.stringify({hits:{value:1},registros:[{identificador:pending,ementa:`${pending} ementa`,
      possuiInteiroTeor:true,inteiroTeorHtml:'Conteúdo que não pode ser publicado'}]})}]]),async ()=>{
    (await testDb.prepare("UPDATE judicial_source_installation SET permission_documents='proibido' WHERE id=?").run(installation.id));
  });
  assert.equal((await processNextResearchExternalJob({transport:fixture}))?.status,'failed');
  assert.equal((await testDb.prepare(`SELECT count(*) AS n FROM research_material_version v JOIN research_material m ON m.id=v.material_id
    WHERE m.judgment_id=? AND m.kind='full_text'`).get(pendingId))!.n,0);
  assert.equal((await getResearchSearch(person,search.id)).pages[0].progress.unavailable>=1,true);
});

test('Retry-After não é encurtado e quota adia job sem gastar tentativas',async()=>{
  (await testDb.exec("UPDATE research_job SET status='cancelled' WHERE status IN ('queued','running')"));
  (await testDb.exec('DELETE FROM research_source_budget'));
  const installation=await source(),person=(await actor()),theme=`retry${randomUUID().replaceAll('-','')}`;
  const search=await startResearchSearch(person,{theme,includeSources:true,idempotencyKey:randomUUID()});
  const transport:Transport={mode:'fixture',request:async()=>{throw new ConnectorError('rate_limited','Aguarde',1800);}};
  const before=Date.now();
  assert.equal((await processNextResearchExternalJob({transport}))?.status,'queued');
  const job=(await testDb.prepare("SELECT id,attempts,run_after FROM research_job WHERE search_id=? AND kind='search_page'").get(search.id))!;
  assert.equal(job.attempts,1);
  assert.ok(Number(job.run_after)>=before+1_800_000);
  (await testDb.prepare("UPDATE research_job SET run_after=0 WHERE id=?").run(job.id));
  (await testDb.prepare("UPDATE judicial_source_installation SET rate_limit_per_minute=1 WHERE id=?").run(installation.id));
  assert.equal((await processNextResearchExternalJob({transport}))?.status,'deferred');
  const after=(await testDb.prepare('SELECT attempts,status,run_after,error_code FROM research_job WHERE id=?').get(job.id))!;
  assert.equal(after.attempts,1);
  assert.equal(after.status,'queued');
  assert.equal(after.error_code,'budget_exceeded');
});

test('falha entre armazenamento e banco deixa órfão removível sem tocar versões válidas',async()=>{
  const installation=await source();
  const id=await upsertSourceJudgment(installation,{...record(`storage-${randomUUID()}`),fullTextStatus:'pending'});
  const bytes=Buffer.concat([onePagePdf(),Buffer.from(`\n% ${randomUUID()}\n`)]);
  const key=researchStorageKey(bytes,'pdf');
  (await testDb.exec(`CREATE FUNCTION research_fail_version_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected_failure'; END $$;
CREATE TRIGGER research_fail_version BEFORE INSERT ON research_material_version FOR EACH ROW EXECUTE FUNCTION research_fail_version_fn();`));
  try { await assert.rejects(stageResearchPdf(installation,id,bytes,'https://jurisdf.tjdft.jus.br/official.pdf'),/injected_failure/); }
  finally { (await testDb.exec('DROP TRIGGER research_fail_version ON research_material_version')); }
  assert.deepEqual(await getResearchOriginal(key),bytes);
  assert.ok(await sweepResearchOrphans(0)>=1);
  await assert.rejects(getResearchOriginal(key));
});

test('limpeza conserva original STJ enquanto checkpoint de ingestão o utiliza',async()=>{
  const installation=await source();
  const key=await putResearchOriginal(Buffer.from(`{ "sentinela": "${randomUUID()}" }`),'json');
  const originalKey=await putResearchOriginal(Buffer.from(`PK\u0003\u0004${randomUUID()}`),'zip');
  await utimes(resolve(testStorageRoot,'research',key),new Date(0),new Date(0));
  await utimes(resolve(testStorageRoot,'research',originalKey),new Date(0),new Date(0));
  const resourceId=randomUUID();
  (await testDb.prepare(`INSERT INTO research_source_resource
    (id,installation_id,source_resource_id,source_url,resource_kind,checkpoint,original_storage_key,status)
    VALUES(?,?,?,'https://dadosabertos.web.stj.jus.br/recurso.zip','mirror_zip',?,?,'running')`)
    .run(resourceId,installation.id,randomUUID(),JSON.stringify({jobId:randomUUID(),storageKey:key,nextIndex:0}),originalKey));
  await sweepResearchOrphans(0);
  assert.match((await getResearchOriginal(key)).toString('utf8'),/sentinela/);
  assert.match((await getResearchOriginal(originalKey)).toString('binary'),/^PK/);
  (await testDb.prepare("UPDATE research_source_resource SET checkpoint=NULL,status='completed' WHERE id=?").run(resourceId));
  assert.ok(await sweepResearchOrphans(0)>=1);
  await assert.rejects(getResearchOriginal(key));
  assert.match((await getResearchOriginal(originalKey)).toString('binary'),/^PK/);
  (await testDb.prepare('UPDATE research_source_resource SET original_storage_key=NULL WHERE id=?').run(resourceId));
  assert.ok(await sweepResearchOrphans(0)>=1);
  await assert.rejects(getResearchOriginal(originalKey));
});

test('replay reconstitui job de material após queda entre resultado e fila',async()=>{
  (await testDb.exec("UPDATE research_job SET status='cancelled' WHERE status IN ('queued','running')"));
  const installation=await source(),person=(await actor()),native=`replay-${randomUUID()}`;
  const theme=`replay${randomUUID().replaceAll('-','')}`;
  const search=await startResearchSearch(person,{theme,includeSources:true,idempotencyKey:randomUUID()});
  const page=search.pages[0];
  const judgmentId=await upsertSourceJudgment(installation,{
    ...record(native,`${theme} guarda`),fullTextStatus:'pending',
  });

  (await testDb.prepare(`INSERT INTO research_search_result
    (id,search_id,page_id,judgment_id,position,origin) VALUES(?,?,?,?,0,'source')`)
    .run(randomUUID(),search.id,page.id,judgmentId));
  const fixture=fixtureTransport(new Map([[fixtureKey(installation.id,'POST','/api/v1/pesquisa'),{
    body:JSON.stringify({hits:{value:1},registros:[{identificador:native,ementa:`${theme} guarda`,possuiInteiroTeor:true}]})
  }]]));
  assert.equal((await processNextResearchExternalJob({transport:fixture}))?.status,'completed');
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM research_search_result WHERE search_id=? AND judgment_id=?')
    .get(search.id,judgmentId))!.n,1);
  assert.equal((await testDb.prepare(`SELECT count(*) AS n FROM research_job WHERE search_id=? AND page_id=?
    AND kind='fetch_material' AND status='queued'`).get(search.id,page.id))!.n,1);
});

test('espelho STJ fica pesquisável sem agendar download individual impossível',async()=>{
  const person=(await actor()),theme=`espelho${randomUUID().replaceAll('-','')}`;
  const installation=await upsertInstallation({kind:'ckan',courtCode:'STJ',courtName:'Superior Tribunal de Justiça',
    degree:'superior',system:'not_applicable',purpose:'jurisprudence',baseUrl:'https://dadosabertos.web.stj.jus.br/',
    authKind:'none',discoveryStatus:'pilot',permissions:{query:'permitido',cache:'permitido',documents:'permitido',
      redistribution:'permitido',ai:'nao_esclarecido'},allowedHosts:['dadosabertos.web.stj.jus.br'],enabled:true,
    liveTransportEnabled:true,rateLimitPerMinute:600,dailyRequestBudget:1000});
  const judgmentId=await upsertSourceJudgment(installation,{
    ...record(theme,`${theme} guarda`),tribunal:'STJ',fullTextStatus:'pending',
  });
  const search=await startResearchSearch(person,{theme,includeSources:false,idempotencyKey:randomUUID()});
  assert.equal(search.pages[0].results[0]?.id,judgmentId);
  assert.equal(search.pages[0].results[0]?.fullTextStatus,'unavailable');
  const detail=await getResearchJudgment(person,judgmentId);
  const material=detail.materials.find(item=>item.kind==='full_text');
  assert.equal(material?.status,'unavailable');
  assert.equal(material?.unavailableReason,'source_import_required');
  assert.deepEqual(await requestResearchMaterial(person,{judgmentId,kind:'full_text'}),
    {jobId:null,status:'unavailable'});
  assert.equal((await testDb.prepare("SELECT count(*) AS n FROM research_job WHERE material_id=? AND kind='fetch_material'")
    .get(material?.id))!.n,0);
});

test('o histórico mostra o mesmo status que o detalhe da pesquisa',async()=>{
  await source();
  const person=await actor(),theme=`statusunico${randomUUID().replaceAll('-','')}`;
  const historyStatus=async(searchId:string)=>(await listResearchHistory(person)).find(item=>item.id===searchId)?.status;
  assert.deepEqual(await listResearchHistory(person),[]);
  const finished=await startResearchSearch(person,{theme,includeSources:false,idempotencyKey:randomUUID()});
  assert.equal(finished.status,'completed');
  assert.equal(await historyStatus(finished.id),finished.status);
  const external=await startResearchSearch(person,{theme:`${theme} externa`,includeSources:true,idempotencyKey:randomUUID()});
  assert.equal(external.status,'running');
  assert.equal(await historyStatus(external.id),external.status);
  await testDb.prepare("UPDATE research_job SET status='failed' WHERE search_id=?").run(external.id);
  assert.equal((await getResearchSearch(person,external.id)).status,'partial');
  assert.equal(await historyStatus(external.id),'partial');
  await testDb.prepare("UPDATE research_search_page SET status='partial' WHERE search_id=?").run(finished.id);
  assert.equal((await getResearchSearch(person,finished.id)).status,'partial');
  assert.equal(await historyStatus(finished.id),'partial');
});
