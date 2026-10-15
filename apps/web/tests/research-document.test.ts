import { testDb } from './test-setup';
import { fixtureSession } from './session-fixture';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID,createHash } from 'node:crypto';
import { z } from 'zod';
import { createPrivateDocument,updatePrivateDocument } from '../src/lib/documents/service';
import { createPage } from '../src/lib/case-pages/service';
import type { WorkspaceContext } from '../src/lib/application/context';
import { upsertInstallation } from '../src/lib/judicial/repositories/installations';
import { upsertSourceJudgment } from '../src/lib/research/catalog';
import { searchCorpus } from '../src/lib/research/retrieval';
import { defaultResearchCriteria,resolveResearchCriteria,searchFiltersSchema,researchCriteriaSchema,sourceIntentSchema,confirmResearchDocumentSchema,type ResearchSearchView } from '../src/lib/research/contracts';
import { copyResearchEmenta } from '../src/lib/research/citation';
import { startResearchSearch,getResearchSearch,getResearchJudgment,requestResearchPage,listResearchHistory } from '../src/lib/application/research-service';
import { startResearchDocument,confirmResearchDocumentQueries,cancelResearchDocument,retryResearchDocument,processNextResearchDocumentRun,listResearchDocumentOptions,type ResearchDocumentWorkerOptions } from '../src/lib/application/research-document-service';
import { admissionTransport,contentAdmission } from '../src/lib/content-admission';
import { personPolicy } from '../src/lib/content-policy';
import { recordUsageInTransaction } from '../src/lib/ai-runtime';
import { withTransaction } from '../src/lib/database';
import { saveConnection } from '../src/lib/typesafe/config';
import type { DecisionTransport } from '../src/lib/typesafe/client';
import { createUploadRef } from '../src/lib/application/uploads-service';
import { ingestUpload,addDocumentVersion } from '../src/lib/application/vault-service';
import { processDocument } from '../src/lib/vault';
import { postUsage,usageStatus } from '../src/lib/billing/usage';
import { runCapability } from '../src/lib/agent-tools';
import { documentAssessmentFit } from '../src/lib/research/document-assessment';
import type { ResearchQuestion } from '../src/lib/research/contracts';
import type { Evaluation } from '../src/lib/typesafe/contracts';

async function actor():Promise<WorkspaceContext> {
  const officeId=randomUUID(),userId=randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId,'Pesquisa documental');
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId,`${userId}@test.invalid`,'Pesquisadora');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(),officeId,userId);
  return {officeId,userId,sessionId:await fixtureSession(userId)};
}
const model={task:'extraction.research_questions' as const,provider:'openai' as const,modelId:'gpt-6-luna',apiKey:'synthetic-no-network',connectionId:'document-test',effort:null,modelSource:'test',effortSource:'test'};
const planSend:NonNullable<ResearchDocumentWorkerOptions['planSend']>=async({prompt,dispatch})=>{
  await dispatch(createHash('sha256').update(prompt).digest('hex'));
  const input=z.object({sections:z.array(z.object({id:z.string(),text:z.string()}))}).parse(JSON.parse(prompt));
  const first=input.sections[0];assert.ok(first);
  return {object:{questions:[{wording:'A demora do voo autoriza indenização?',quotes:[{sectionId:first.id,quote:first.text.slice(0,100)}],facts:[{kind:'reported_in_piece',text:'A peça relata atraso.',quoteIndexes:[0]}],proceduralContext:'Pedido de indenização em ação cível.',thesis:'A demora justifica indenização.',gaps:['Comprovação do dano não foi apresentada.'],queries:[{text:'atraso voo indenização',purpose:'main'},{text:'atraso voo ausência dano',purpose:'counterpoint'}]}]},usage:{inputTokens:100,outputTokens:50}};
};
const assessmentSend:DecisionTransport=async(_key,request)=>({model:request.model,answers:Object.fromEntries(Object.entries(request.questions).map(([name,question])=>[name,question.type==='score'?{type:'score',score:3,confidence:1,probabilities:Object.fromEntries(question.criteria.map((_,i)=>[String(i),i===3?1:0]))}:{type:'choice',choice:name==='stance'?'opposes':'partial',confidence:1,probabilities:Object.fromEntries(Object.keys(question.type==='choice'?question.criteria:{}).map(choice=>[choice,choice===(name==='stance'?'opposes':'partial')?1:0]))}])),usage:{input_tokens:20,output_tokens:10}});
async function corpus(ai:'permitido'|'nao_esclarecido'='permitido',count=3) {
  const tribunal=`TJ${randomUUID().slice(0,8)}`;
  const source=await upsertInstallation({kind:'jurisprudence_api',courtCode:tribunal,courtName:'Acervo sintético',degree:'second',system:'proprietary',purpose:'jurisprudence',authKind:'none',discoveryStatus:'pilot',permissions:{query:'permitido',cache:'permitido',documents:'permitido',redistribution:'permitido',ai},enabled:true,allowedHosts:[],rateLimitPerMinute:1000,dailyRequestBudget:1000});
  const records=[];
  for(let i=0;i<count;i++) {
    const record={sourceJudgmentId:randomUUID(),tribunal,courtUnit:'Turma',caseNumber:'0000001-00.2026.8.07.0001',title:`Decisão sintética ${i}`,className:'Cível',rapporteur:null,decisionType:'acordao' as const,decisionDate:`2026-10-${String(i+1).padStart(2,'0')}`,judicialPublicationDate:'2026-10-12',sourceUpdatedAt:null,sourceUrl:null,ementa:`Atraso de voo e indenização. ${i%2?'Ausência de dano permite contraponto.':'Dano comprovado permite reparação.'}`,fullText:null,fullTextStatus:'unavailable' as const};
    records.push({id:await upsertSourceJudgment(source,record),record});
  }
  return {source,records,criteria:{...defaultResearchCriteria,installations:{kind:'selected' as const,values:[source.id]}}};
}
async function piece(context:WorkspaceContext,content='O passageiro relata atraso do voo e pede indenização.') {
  return createPrivateDocument(context,{title:'Peça sintética pessoal',content});
}
async function start(context:WorkspaceContext,criteria=defaultResearchCriteria,content?:string) {
  const document=await piece(context,content);
  const input={kind:'document' as const,source:{kind:'editor' as const,ref:{kind:'artifact' as const,id:document.id},expectedVersion:document.version,scope:{kind:'whole' as const}},hint:'',criteria,idempotencyKey:randomUUID()};
  return {document,input,view:await startResearchDocument(context,input)};
}
async function reach(context:WorkspaceContext,id:string,kind:string,options:ResearchDocumentWorkerOptions={model,planSend,assessmentSend}) {
  for(let i=0;i<20;i++) {const view=await getResearchSearch(context,id);if(view.document?.state.kind===kind)return view;if(!await processNextResearchDocumentRun(options))break;}
  assert.equal((await getResearchSearch(context,id)).document?.state.kind,kind);return getResearchSearch(context,id);
}
function confirmation(view:ResearchSearchView,criteria=defaultResearchCriteria) {
  assert.ok(view.document&&['review','ready','partial'].includes(view.document.state.kind));const plan=view.document?.plan;assert.ok(plan);
  return {searchId:view.id,expectedRevision:plan.revision,questions:plan.questions.map(({id,wording,thesis,queries})=>({id,wording,thesis,queries})),criteria,sources:{kind:'corpus' as const},idempotencyKey:randomUUID()};
}
async function typesafe(context:WorkspaceContext,mode:'off'|'shadow'|'enabled',dailyTokens=2_000_000) {
  await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?) ON CONFLICT DO NOTHING').run(context.userId);
  const previous=await testDb.prepare('SELECT version FROM typesafe_platform_connection WHERE id=1').get<{version:number}>();
  await saveConnection(context.userId,{apiKey:'synthetic-typesafe-key',enabled:true,model:'jev-1.13.0',rag:'off',documents:'off',agenda:'off',research:mode,feedback:'off',email:'off',dailyTokens,concurrency:4,version:previous?.version??0});
}

test('critérios civis fixam fim do mês e rejeitam recortes inválidos',()=>{
  const resolved=resolveResearchCriteria({...defaultResearchCriteria,period:{kind:'relative',amount:1,unit:'month'}},new Date('2024-03-31T18:00:00Z'));
  assert.equal(resolved.fromDate,'2024-02-29');assert.equal(resolved.anchorDate,'2024-03-31');assert.equal(resolved.dateField,'judgment_date');
  assert.equal(searchFiltersSchema.safeParse({courts:[],fromDate:'2026-10-13',toDate:'2026-01-01'}).success,false);
});
test('identificador exato conserva decisões do mesmo processo sem fallback temático',async()=>{
  const owner=await actor(),fixture=await corpus();
  const input={kind:'identifier' as const,identifier:{kind:'cnj' as const,value:'00000010020268070001',tribunal:fixture.source.courtCode},criteria:fixture.criteria,sources:{kind:'corpus' as const},idempotencyKey:randomUUID()};
  const view=await startResearchSearch(owner,input);assert.equal(view.pages[0].results.length,3);
  const absent=await startResearchSearch(owner,{...input,identifier:{...input.identifier,value:'99999910020268070001'},idempotencyKey:randomUUID()});assert.equal(absent.pages[0].results.length,0);
  await assert.rejects(startResearchSearch(owner,{...input,identifier:{...input.identifier,value:'0000001'},idempotencyKey:randomUUID()}));
});
test('snapshots de pesquisa e leitor conservam ementa, data e citação anteriores',async()=>{
  const owner=await actor(),fixture=await corpus();
  const view=await startResearchSearch(owner,{kind:'topic',query:'atraso voo',criteria:{...fixture.criteria,order:'judgment_date'},sources:{kind:'corpus'},idempotencyKey:randomUUID()});
  const result=view.pages[0].results[0],snapshot=result.snapshot;assert.ok(snapshot);assert.equal(snapshot.citation.judicialPublicationDate,'2026-10-12');assert.equal(snapshot.identity,'consistent');
  const item=fixture.records.find(value=>value.id===result.id);assert.ok(item);
  await upsertSourceJudgment(fixture.source,{...item.record,ementa:'Ementa substituída no acervo atual.',title:'Título atual diferente',decisionDate:'2026-10-13'});
  const reopened=await getResearchSearch(owner,view.id),historical=reopened.pages[0].results.find(value=>value.id===result.id);assert.deepEqual(historical?.snapshot,snapshot);
  const reader=await getResearchJudgment(owner,result.id,{searchId:view.id});assert.equal(reader.ementa,snapshot.ementa);assert.equal(reader.title,snapshot.citation.title);assert.match(copyResearchEmenta(snapshot),/Atraso de voo/);assert.doesNotMatch(copyResearchEmenta(snapshot),/substituída/);
});
test('captura pessoal é idempotente e não expõe peça a outra pessoa ou escritório',async()=>{
  const owner=await actor(),other=await actor(),created=await start(owner);
  assert.equal((await startResearchDocument(owner,created.input)).id,created.view.id);
  await assert.rejects(startResearchDocument(owner,{...created.input,hint:'outro pedido'}),{code:'CONFLICT'});
  await assert.rejects(getResearchSearch(other,created.view.id),{code:'not_found'});
  await assert.rejects(startResearchDocument(other,{...created.input,idempotencyKey:randomUUID()}));
  const options=await listResearchDocumentOptions(other);assert.equal(options.documents.some(value=>value.title==='Peça sintética pessoal'),false);
  await cancelResearchDocument(owner,{searchId:created.view.id,idempotencyKey:randomUUID()});
});
test('recorte exige trecho real e editor com mais de cem parágrafos conserva texto',async()=>{
  const owner=await actor(),document=await piece(owner,'Texto real da primeira parte.\n\nTexto real da segunda parte.');
  const base={kind:'document' as const,source:{kind:'editor' as const,ref:{kind:'artifact' as const,id:document.id},expectedVersion:1,scope:{kind:'excerpt' as const,reference:'parágrafo:1',text:'Trecho inventado'}},hint:'',criteria:defaultResearchCriteria,idempotencyKey:randomUUID()};
  await assert.rejects(startResearchDocument(owner,base),{code:'INVALID'});
  const selected=await startResearchDocument(owner,{...base,source:{...base.source,scope:{kind:'excerpt',reference:'parágrafo:1',text:'Texto real'}},idempotencyKey:randomUUID()});assert.equal(selected.document?.coverage?.characters,10);assert.deepEqual(selected.document?.coverage?.omittedReferences,['parágrafo:2']);
  await cancelResearchDocument(owner,{searchId:selected.id,idempotencyKey:randomUUID()});
  const long=await start(owner,defaultResearchCriteria,Array.from({length:150},(_,i)=>`Parágrafo ${i}`).join('\n\n'));assert.equal(long.view.document?.coverage?.usedReferences.length,150);await cancelResearchDocument(owner,{searchId:long.view.id,idempotencyKey:randomUUID()});
  await assert.rejects(start(owner,defaultResearchCriteria,'a'.repeat(60001)),{code:'SCOPE_REQUIRED'});
});
test('questões verificadas, revisão única e pool salvo reabrem sem IA em modo off',async()=>{
  const owner=await actor(),fixture=await corpus('permitido',25);await typesafe(owner,'off');
  const created=await start(owner,fixture.criteria);let sends=0;
  const review=await reach(owner,created.view.id,'review',{model,planSend:async input=>{sends++;const result=await planSend(input);const raw=z.object({questions:z.array(z.object({queries:z.array(z.object({text:z.string(),purpose:z.string()}))}).passthrough())}).parse(result.object);raw.questions[0].queries[0].text='reparação';raw.questions[0].queries[1].text='ausência';return {...result,object:raw};}});
  const plan=review.document?.plan;assert.ok(plan);assert.equal(plan.questions[0].basis[0].quote,'O passageiro relata atraso do voo e pede indenização.');assert.equal(plan.questions[0].facts[0].kind,'reported_in_piece');
  const confirm=confirmation(review,fixture.criteria),confirmed=await confirmResearchDocumentQueries(owner,confirm);assert.equal(confirmed.document?.revision,2);assert.equal((await confirmResearchDocumentQueries(owner,confirm)).id,review.id);
  await assert.rejects(confirmResearchDocumentQueries(owner,{...confirm,idempotencyKey:randomUUID()}),{code:'CONFLICT'});
  const ready=await reach(owner,review.id,'ready');assert.equal(ready.pages[0].results.length,20);assert.ok(ready.pages[0].results.every(result=>result.fit?.kind==='not_assessed'));
  const cursor=ready.pages[0].nextCursor;assert.ok(cursor);const second=await requestResearchPage(owner,ready.id,cursor),replay=await requestResearchPage(owner,ready.id,cursor);assert.equal(second.id,replay.id);assert.equal(second.results.length,5);assert.equal(new Set([...ready.pages[0].results,...second.results].map(value=>value.id)).size,25);
  await getResearchSearch(owner,ready.id);await listResearchHistory(owner);assert.equal(sends,1);
  const usage=await testDb.prepare('SELECT COUNT(*) AS n FROM ai_usage WHERE office_id=?').get<{n:number}>(owner.officeId);assert.equal(usage?.n,1);
});
test('revogação da origem redige título e histórico; nova sessão lê conclusão autorizada',async()=>{
  const owner=await actor(),fixture=await corpus();await typesafe(owner,'off');const created=await start(owner,fixture.criteria),review=await reach(owner,created.view.id,'review');
  await confirmResearchDocumentQueries(owner,confirmation(review,fixture.criteria));const ready=await reach(owner,review.id,'ready');
  await testDb.prepare('DELETE FROM session WHERE id=?').run(owner.sessionId);const next={...owner,sessionId:await fixtureSession(owner.userId)};assert.equal((await getResearchSearch(next,ready.id)).status,'ready');
  await testDb.prepare('DELETE FROM ai_artifact WHERE id=?').run(created.document.id);const restricted=await getResearchSearch(next,ready.id);assert.equal(restricted.document?.state.kind,'restricted');assert.equal(restricted.theme,'Pesquisa indisponível');assert.equal(restricted.pages.length,0);assert.equal((await listResearchHistory(next)).find(value=>value.id===ready.id)?.theme,'Pesquisa indisponível');
});
test('editar o original depois da captura não muda a peça fixada e versão antiga não inicia',async()=>{
  const owner=await actor(),created=await start(owner);await updatePrivateDocument(owner,{id:created.document.id,version:1,title:'Peça editada',content:'Texto novo diferente.'});
  await assert.rejects(startResearchDocument(owner,{...created.input,idempotencyKey:randomUUID()}),{code:'CONFLICT'});
  const review=await reach(owner,created.view.id,'review');assert.match(review.document?.plan?.questions[0].basis[0].quote??'',/passageiro/);assert.equal(review.document?.sourceVersion,1);await cancelResearchDocument(owner,{searchId:review.id,idempotencyKey:randomUUID()});
});
test('conclusão paga reconcilia commit aceito sem redispatch ou segundo débito',async()=>{
  const owner=await actor(),created=await start(owner);let sends=0,commits=0;
  const review=await reach(owner,created.view.id,'review',{model,planSend:async input=>{sends++;return planSend(input);},afterPlanningCommit:async()=>{commits++;if(commits===1)throw new Error('lost_commit_ack');}});
  assert.equal(sends,1);assert.equal(commits,2);assert.equal(review.document?.revision,1);
  const receipts=await testDb.prepare(`SELECT a.usage_id,u.status,c.reference FROM research_document_attempt a JOIN ai_usage u ON u.id=a.usage_id
    LEFT JOIN credit_entry c ON c.reference='usage:'||a.usage_id WHERE a.search_id=?`).all<{usage_id:string;status:string;reference:string}>(review.id);assert.equal(receipts.length,1);assert.equal(receipts[0].status,'completed');assert.ok(receipts[0].reference);
  await cancelResearchDocument(owner,{searchId:review.id,idempotencyKey:randomUUID()});
});
test('cancelamento durante chamada impede checkpoint tardio e não cobra sucesso',async()=>{
  const owner=await actor(),created=await start(owner);let sends=0;
  await processNextResearchDocumentRun({model,planSend:async input=>{sends++;const answer=await planSend(input);await cancelResearchDocument(owner,{searchId:created.view.id,idempotencyKey:randomUUID()});return answer;}});
  const view=await getResearchSearch(owner,created.view.id);assert.equal(view.document?.state.kind,'cancelled');assert.equal(view.document?.plan,null);assert.equal(sends,1);
  const usage=await testDb.prepare('SELECT status,charged_usd_micro AS charged FROM ai_usage WHERE office_id=?').all<{status:string;charged:number|null}>(owner.officeId);assert.equal(usage.length,1);assert.equal(usage[0].status,'failed');assert.equal(usage[0].charged,null);
});
test('lease expirado após despacho fica incerto e somente retry explícito envia novamente',async()=>{
  const owner=await actor(),created=await start(owner);let sends=0;
  await processNextResearchDocumentRun({model,planSend:async input=>{sends++;await input.dispatch('expired-wire');await testDb.prepare("UPDATE research_document_run SET lease_until=clock_timestamp()-INTERVAL '1 second' WHERE search_id=?").run(created.view.id);throw new Error('network_without_receipt');}});
  const interrupted=await getResearchSearch(owner,created.view.id);assert.equal(interrupted.document?.state.kind,'interrupted');assert.equal(interrupted.document?.plan,null);
  await processNextResearchDocumentRun({model,planSend:async input=>{sends++;return planSend(input);}});assert.equal(sends,1);
  await retryResearchDocument(owner,{searchId:created.view.id,expectedRevision:0,idempotencyKey:randomUUID()});await reach(owner,created.view.id,'review',{model,planSend:async input=>{sends++;return planSend(input);}});assert.equal(sends,2);await cancelResearchDocument(owner,{searchId:created.view.id,idempotencyKey:randomUUID()});
});
test('trecho falso e ausência de configuração produzem falha honesta sem recomendações',async()=>{
  const owner=await actor(),created=await start(owner);
  await processNextResearchDocumentRun({model,planSend:async input=>{const result=await planSend(input);const output=z.object({questions:z.array(z.object({quotes:z.array(z.object({quote:z.string(),sectionId:z.string()}))}).passthrough())}).parse(result.object);output.questions[0].quotes[0].quote='Fato inventado que não está na peça';return {...result,object:output};}});
  const invalid=await getResearchSearch(owner,created.view.id);assert.notEqual(invalid.document?.state.kind,'review');assert.equal(invalid.pages.length,0);
  const unconfigured=await start(owner);await reach(owner,unconfigured.view.id,'failed',{});assert.equal((await getResearchSearch(owner,unconfigured.view.id)).document?.state.kind,'failed');
});
test('off/shadow preservam recuperação e enabled mantém contraponto sem peso favorável',async()=>{
  const owner=await actor(),fixture=await corpus();
  for(const mode of ['shadow','enabled'] as const) {
    await typesafe(owner,mode);const created=await start(owner,fixture.criteria),review=await reach(owner,created.view.id,'review');await confirmResearchDocumentQueries(owner,confirmation(review,fixture.criteria));let committed=0;
    const ready=await reach(owner,review.id,'ready',{model,planSend,assessmentSend,afterAssessmentCommit:async()=>{committed++;if(committed===1)throw new Error('typesafe_commit_ack_lost');}});
    assert.equal(ready.pages[0].results.length,3);assert.ok(ready.pages[0].results.every(result=>mode==='shadow'?result.fit?.kind==='not_assessed'&&result.fit.reason==='shadow':result.fit?.kind==='assessed'&&result.fit.stance==='opposes'));
    const evaluations=await testDb.prepare('SELECT COUNT(*) AS n FROM typesafe_evaluation WHERE office_id=?').get<{n:number}>(owner.officeId);assert.ok((evaluations?.n??0)>=3);
    const charged=await testDb.prepare("SELECT COUNT(*) AS n FROM ai_usage WHERE office_id=? AND task<>'extraction.research_questions'").get<{n:number}>(owner.officeId);assert.equal(charged?.n,0);
  }
});
test('fonte local sem permissão de IA e limite central conservam candidatos recuperados',async()=>{
  const owner=await actor();await typesafe(owner,'enabled',1000);const fixture=await corpus('nao_esclarecido'),created=await start(owner,fixture.criteria),review=await reach(owner,created.view.id,'review');await confirmResearchDocumentQueries(owner,confirmation(review,fixture.criteria));
  const partial=await reach(owner,review.id,'partial');assert.equal(partial.pages[0].results.length,3);assert.ok(partial.pages[0].results.every(result=>result.fit?.kind==='failed'));
  const evaluations=await testDb.prepare('SELECT COUNT(*) AS n FROM typesafe_evaluation WHERE office_id=?').get<{n:number}>(owner.officeId);assert.equal(evaluations?.n,0);
  const output=await runCapability(owner,'k5_research_get_search',{searchId:review.id});assert.equal(z.object({search:z.object({pages:z.array(z.object({results:z.array(z.unknown())}))})}).parse(output).search.pages[0].results.length,3);
  const direct=await runCapability(owner,'k5_research_start_search',{kind:'topic',query:'atraso voo',criteria:fixture.criteria,sources:{kind:'corpus'},idempotencyKey:randomUUID()});assert.equal(z.object({search:z.object({pages:z.array(z.object({results:z.array(z.unknown())}))})}).parse(direct).search.pages[0].results.length,3);
});
test('um transporte de tentativa paga recusa redispatch mesmo após primeira resposta',async()=>{
  const owner=await actor();let calls=0;
  const transport=admissionTransport(contentAdmission(owner,{},[personPolicy('','')]),async()=>{calls++;return Response.json({ok:true});},{dispatchOnce:true});
  await transport.fetch('https://example.test/controlled',{method:'POST',body:'{}'});await assert.rejects(transport.fetch('https://example.test/controlled',{method:'POST',body:'{}'}),{code:'CONFLICT'});assert.equal(calls,1);
});
test('UUID estável de uso reconcilia identidade e recusa outro escritório',async()=>{
  const owner=await actor(),other=await actor(),id=randomUUID(),usage={inputTokens:10,outputTokens:10};
  await withTransaction(tx=>recordUsageInTransaction(tx,id,owner.officeId,owner.userId,model,model.task,'completed',usage));await withTransaction(tx=>recordUsageInTransaction(tx,id,owner.officeId,owner.userId,model,model.task,'completed',usage));
  await assert.rejects(withTransaction(tx=>recordUsageInTransaction(tx,id,other.officeId,owner.userId,model,model.task,'completed',usage)),/Conflicting usage/);
  assert.equal((await testDb.prepare('SELECT COUNT(*) AS n FROM ai_usage WHERE id=?').get<{n:number}>(id))?.n,1);
});
test('cursor de corpus rejeita outro filtro e datas inclusive ordenam antes do limite',async()=>{
  const fixture=await corpus('permitido',25);const filters={installations:[fixture.source.id],courts:[fixture.source.courtCode],decisionTypes:['acordao' as const],order:'judgment_date' as const,fromDate:'2026-10-01',toDate:'2026-10-25'};
  const first=await searchCorpus({theme:'atraso voo',filters});assert.equal(first.results.length,20);assert.equal(first.results[0].decisionDate,'2026-10-25');assert.equal(first.total,25);assert.ok(first.nextCursor);
  await assert.rejects(searchCorpus({theme:'atraso voo',filters:{...filters,order:'relevance'},cursor:first.nextCursor}));
});

test('paginação documental só publica páginas de revisões prontas ou parciais',async()=>{
  const owner=await actor(),fixture=await corpus('permitido',1);await typesafe(owner,'off');const created=await start(owner,fixture.criteria);
  await assert.rejects(requestResearchPage(owner,created.view.id),{code:'CONFLICT'});
  const review=await reach(owner,created.view.id,'review');await assert.rejects(requestResearchPage(owner,review.id),{code:'CONFLICT'});
  await confirmResearchDocumentQueries(owner,confirmation(review,fixture.criteria));await assert.rejects(requestResearchPage(owner,review.id),{code:'CONFLICT'});
  assert.equal((await testDb.prepare('SELECT COUNT(*) AS n FROM research_search_page WHERE search_id=?').get<{n:number}>(review.id))?.n,0);
  const ready=await reach(owner,review.id,'ready');assert.equal((await requestResearchPage(owner,ready.id)).results.length,1);
  await confirmResearchDocumentQueries(owner,confirmation(ready,fixture.criteria));await assert.rejects(requestResearchPage(owner,ready.id),{code:'CONFLICT'});
  await cancelResearchDocument(owner,{searchId:ready.id,idempotencyKey:randomUUID()});
  await assert.rejects(requestResearchPage(owner,ready.id),{code:'CONFLICT'});
});

test('histórico usa resumos e conta apenas páginas da revisão atual sem carregar resultados',async()=>{
  const owner=await actor(),fixture=await corpus('permitido',1);await typesafe(owner,'off');const created=await start(owner,fixture.criteria),review=await reach(owner,created.view.id,'review');
  await confirmResearchDocumentQueries(owner,confirmation(review,fixture.criteria));const ready=await reach(owner,review.id,'ready');
  const criteria={...fixture.criteria,order:'judgment_date' as const};const next=await confirmResearchDocumentQueries(owner,confirmation(ready,criteria));
  await testDb.prepare("UPDATE research_document_checkpoint SET value='{}'::jsonb WHERE search_id=? AND checkpoint='results'").run(ready.id);
  const history=(await listResearchHistory(owner)).find(item=>item.id===ready.id);assert.ok(history);
  assert.equal(history.pageCount,0);assert.equal(history.status,'retrieving');assert.equal(history.theme,next.theme);assert.deepEqual(history.filters,next.filters);
  await cancelResearchDocument(owner,{searchId:ready.id,idempotencyKey:randomUUID()});
});

test('upsert conserva metadados judiciais omitidos e substitui valores fornecidos',async()=>{
  const fixture=await corpus('permitido',1),stored=fixture.records[0];
  await upsertSourceJudgment(fixture.source,{...stored.record,nativeDecisionType:'AC',typeMappingVersion:'mapping-v1'});
  const omitted={...stored.record,decisionType:undefined,judicialPublicationDate:undefined};
  await upsertSourceJudgment(fixture.source,omitted);
  const fields='SELECT decision_type,native_decision_type,type_mapping_version,judicial_publication_date FROM research_judgment WHERE id=?';
  assert.deepEqual(await testDb.prepare(fields).get(stored.id),{decision_type:'acordao',native_decision_type:'AC',type_mapping_version:'mapping-v1',judicial_publication_date:'2026-10-12'});
  await upsertSourceJudgment(fixture.source,{...stored.record,decisionType:'decisao',nativeDecisionType:'D',typeMappingVersion:'mapping-v2',judicialPublicationDate:'2026-10-13'});
  assert.deepEqual(await testDb.prepare(fields).get(stored.id),{decision_type:'decisao',native_decision_type:'D',type_mapping_version:'mapping-v2',judicial_publication_date:'2026-10-13'});
});

test('comparação parcial renormaliza pesos sem atribuir notas a dimensões desconhecidas',()=>{
  const question:ResearchQuestion={id:randomUUID(),wording:'Cabe indenização?',origin:'person_reviewed',basis:[],facts:[],proceduralContext:null,thesis:null,gaps:[],queries:[{id:randomUUID(),text:'indenização',purpose:'main'}]};
  const score=(value:number)=>({type:'score' as const,score:value,confidence:1,probabilities:{}});
  const base:Evaluation={status:'evaluated',mode:'enabled',response:{model:'synthetic',answers:{legal:score(3),adequacy:{type:'choice',choice:'adequate',confidence:1,probabilities:{}}},usage:{input_tokens:0,output_tokens:0}}};
  const cases:Array<[Partial<Record<'factual'|'procedural',ReturnType<typeof score>>>,number]>=[[{},0.75],[{factual:score(1)},0.5],[{procedural:score(0)},0.5]];
  for(const [dimensions,expected] of cases) {
    assert.ok(base.response);const fit=documentAssessmentFit(question,{...base,response:{...base.response,answers:{...base.response.answers,...dimensions}}},[]);
    assert.equal(fit.kind,'assessed');if(fit.kind!=='assessed')throw new Error('Expected assessment');
    assert.equal(fit.composite,expected);assert.equal(fit.adequacy,'partial');assert.equal(fit.factual,dimensions.factual?.score??null);assert.equal(fit.procedural,dimensions.procedural?.score??null);
  }
});
test('PDF e DOCX do Cofre aguardam extração real, preservam origem e não refazem OCR',async()=>{
  const owner=await actor();const {PDFDocument}=await import('pdf-lib'),{Document,Packer,Paragraph}=await import('docx');
  const pdf=await PDFDocument.create();pdf.addPage().drawText('O passageiro relata atraso do voo e pede indenizacao.');
  const files=[new File([Buffer.from(await pdf.save())],'peca.pdf',{type:'application/pdf'}),new File([Buffer.from(await Packer.toBuffer(new Document({sections:[{children:[new Paragraph('O passageiro relata atraso do voo e pede indenizacao.')]}]})))],'peca.docx',{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})];
  for(const file of files) {
    const upload=await createUploadRef(owner,file),document=(await ingestUpload(owner,{uploadRef:upload.id,scope:'library'})).document;
    const input={kind:'document' as const,source:{kind:'vault' as const,documentId:document.id,expectedVersion:1,scope:{kind:'whole' as const}},hint:'',criteria:defaultResearchCriteria,idempotencyKey:randomUUID()};
    const started=await startResearchDocument(owner,input);assert.equal(started.document?.state.kind,'preparing');
    await cancelResearchDocument(owner,{searchId:started.id,idempotencyKey:randomUUID()});assert.equal((await testDb.prepare('SELECT status FROM vault_document WHERE id=?').get<{status:string}>(document.id))?.status,'queued');
    await processDocument(document.id,owner.officeId);
    const prepared=await startResearchDocument(owner,{...input,idempotencyKey:randomUUID()}),review=await reach(owner,prepared.id,'review');
    assert.match(review.document?.plan?.questions[0].basis[0].quote??'',/passageiro/);assert.equal(review.document?.sourceVersion,1);assert.ok(review.document?.coverage?.usedReferences[0].includes(file.name.endsWith('.pdf')?'página:':'parágrafo:'));
    const charged=await testDb.prepare("SELECT COUNT(*) AS n FROM credit_entry WHERE office_id=? AND kind='ocr'").get<{n:number}>(owner.officeId);assert.equal(charged?.n,0);
    const updatedUpload=await createUploadRef(owner,file);await addDocumentVersion(owner,{documentId:document.id,uploadRef:updatedUpload.id});
    await assert.rejects(startResearchDocument(owner,{...input,idempotencyKey:randomUUID()}),{code:'CONFLICT'});
    await cancelResearchDocument(owner,{searchId:prepared.id,idempotencyKey:randomUUID()});
  }
});
test('limite de uso esgotado falha antes do despacho e não registra sucesso ou débito',async()=>{
  const owner=await actor(),{limitMicro}=await usageStatus(owner.officeId);await withTransaction(tx=>postUsage(tx,{officeId:owner.officeId,kind:'usage',amount:-limitMicro,reference:`exhaust:${randomUUID()}`}));
  const created=await start(owner);let sends=0;await processNextResearchDocumentRun({model,planSend:async input=>{sends++;return planSend(input);}});
  const view=await getResearchSearch(owner,created.view.id);assert.equal(view.document?.state.kind,'failed');if(view.document?.state.kind==='failed')assert.equal(view.document.state.reason,'insufficient_credits');assert.equal(sends,0);
  assert.equal((await testDb.prepare('SELECT COUNT(*) AS n FROM ai_usage WHERE office_id=?').get<{n:number}>(owner.officeId))?.n,0);
});
test('mesmo candidato guarda comparações e contrapontos separados por questão',async()=>{
  const owner=await actor(),fixture=await corpus();await typesafe(owner,'enabled');const created=await start(owner,fixture.criteria);
  const multi:NonNullable<ResearchDocumentWorkerOptions['planSend']>=async input=>{const result=await planSend(input);const raw=z.object({questions:z.array(z.object({wording:z.string(),thesis:z.string()}).passthrough())}).parse(result.object);const first=raw.questions[0];return {...result,object:{questions:[first,{...first,wording:'O contrato afasta o dever de reparar?',thesis:'O contrato afasta a indenização.'}]}};};
  const review=await reach(owner,created.view.id,'review',{model,planSend:multi});await confirmResearchDocumentQueries(owner,confirmation(review,fixture.criteria));const ready=await reach(owner,review.id,'ready');
  for(const result of ready.pages[0].results){assert.equal(result.questionIds?.length,2);assert.equal(result.comparisons?.length,2);assert.equal(new Set(result.comparisons?.map(comparison=>comparison.questionId)).size,2);}
});
test('dois workers não despacham a mesma etapa; fence vencido rejeita resposta tardia',async()=>{
  const owner=await actor(),created=await start(owner),dispatched=Promise.withResolvers<void>(),release=Promise.withResolvers<void>();let sends=0;
  const running=processNextResearchDocumentRun({model,planSend:async input=>{sends++;const output=await planSend(input);dispatched.resolve();await release.promise;return output;}});
  await dispatched.promise;
  try{assert.equal(await processNextResearchDocumentRun({model,planSend}),false);await testDb.prepare("UPDATE research_document_run SET lease_until=clock_timestamp()-INTERVAL '1 second' WHERE search_id=?").run(created.view.id);assert.equal(await processNextResearchDocumentRun({model,planSend}),false);}finally{release.resolve();await running;}
  assert.equal(sends,1);const view=await getResearchSearch(owner,created.view.id);assert.equal(view.document?.state.kind,'interrupted');assert.equal(view.document?.plan,null);
  assert.equal((await testDb.prepare('SELECT COUNT(*) AS n FROM research_document_revision WHERE search_id=?').get<{n:number}>(view.id))?.n,0);
});
test('sessão encerrada antes do despacho exige nova ação, sem reaproveitar sua autoridade',async()=>{
  const owner=await actor(),created=await start(owner);await testDb.prepare('DELETE FROM session WHERE id=?').run(owner.sessionId);let sends=0;
  await processNextResearchDocumentRun({model,planSend:async input=>{sends++;return planSend(input);}});
  const next={...owner,sessionId:await fixtureSession(owner.userId)},view=await getResearchSearch(next,created.view.id);assert.equal(view.document?.state.kind,'interrupted');assert.equal(sends,0);
  await retryResearchDocument(next,{searchId:view.id,expectedRevision:0,idempotencyKey:randomUUID()});await reach(next,view.id,'review');await cancelResearchDocument(next,{searchId:view.id,idempotencyKey:randomUUID()});
});
test('permissão pública de IA revogada durante comparação preserva recuperação sem motivos aplicados',async()=>{
  const owner=await actor(),fixture=await corpus('permitido',1);await typesafe(owner,'enabled');const created=await start(owner,fixture.criteria),review=await reach(owner,created.view.id,'review');await confirmResearchDocumentQueries(owner,confirmation(review,fixture.criteria));
  const partial=await reach(owner,review.id,'partial',{model,planSend,assessmentSend:async(key,request,signal)=>{const result=await assessmentSend(key,request,signal);await testDb.prepare("UPDATE judicial_source_installation SET permission_ai='nao_esclarecido' WHERE id=?").run(fixture.source.id);return result;}});
  assert.equal(partial.pages[0].results.length,1);assert.equal(partial.pages[0].results[0].fit?.kind,'failed');assert.ok(partial.pages[0].results[0].comparisons?.every(comparison=>comparison.fit.kind==='failed'));
});
test('conclusão incompatível não cria um segundo failed usage depois de commit aceito',async()=>{
  const owner=await actor(),created=await start(owner);let observed=0,sends=0;
  await processNextResearchDocumentRun({model,planSend:async input=>{sends++;return planSend(input);},afterPlanningCommit:async()=>{observed++;if(observed===1){await testDb.prepare("UPDATE research_document_attempt SET output_digest='conflicting_receipt' WHERE search_id=? AND status='accepted'").run(created.view.id);throw new Error('lost_commit_ack_with_conflicting_receipt');}}});
  const view=await getResearchSearch(owner,created.view.id);assert.equal(view.document?.state.kind,'review');assert.equal(sends,1);const usages=await testDb.prepare('SELECT status FROM ai_usage WHERE office_id=?').all<{status:string}>(owner.officeId);assert.deepEqual(usages.map(usage=>usage.status),['completed']);
  await cancelResearchDocument(owner,{searchId:view.id,idempotencyKey:randomUUID()});
});
test('leitura agente projeta fonte local-only sem texto e preserva itens admitidos para IA',async()=>{
  const owner=await actor(),fixture=await corpus('permitido',2),allowed=await corpus('permitido',1),criteria={...fixture.criteria,installations:{kind:'selected' as const,values:[fixture.source.id,allowed.source.id]}};await typesafe(owner,'off');const created=await start(owner,criteria),review=await reach(owner,created.view.id,'review');await confirmResearchDocumentQueries(owner,confirmation(review,criteria));const ready=await reach(owner,review.id,'ready');
  await testDb.prepare("UPDATE judicial_source_installation SET permission_ai='nao_esclarecido' WHERE id=?").run(fixture.source.id);
  const manual=await runCapability(owner,'k5_research_get_search',{searchId:ready.id}),agent=await runCapability({...owner,invocation:'agent'},'k5_research_get_search',{searchId:ready.id});
  const schema=z.object({search:z.object({pages:z.array(z.object({results:z.array(z.object({title:z.string(),ementa:z.string().nullable(),sourceJudgmentId:z.string(),availability:z.unknown().optional()}))}))})});
  assert.match(schema.parse(manual).search.pages[0].results[0].ementa??'',/Atraso/);const projected=schema.parse(agent).search.pages[0].results;assert.equal(projected.length,3);const redacted=projected.filter(result=>result.availability);assert.equal(redacted.length,2);assert.ok(redacted.every(result=>result.title==='Julgado indisponível'&&result.ementa===null&&result.sourceJudgmentId===''));assert.match(projected.find(result=>!result.availability)?.ementa??'',/Atraso/);
});
test('versão indisponível conserva posição e cursor, sem substituir conteúdo por versão nova',async()=>{
  const owner=await actor(),fixture=await corpus();await typesafe(owner,'off');const created=await start(owner,fixture.criteria),review=await reach(owner,created.view.id,'review');await confirmResearchDocumentQueries(owner,confirmation(review,fixture.criteria));const ready=await reach(owner,review.id,'ready'),first=ready.pages[0].results[0];
  await testDb.prepare("UPDATE research_material SET status='restricted' WHERE current_version_id=?").run(first.snapshot?.materialVersionId);
  const reopened=await getResearchSearch(owner,ready.id);assert.equal(reopened.pages[0].results.length,ready.pages[0].results.length);assert.equal(reopened.pages[0].results[0].id,first.id);assert.equal(reopened.pages[0].results[0].availability?.kind,'unavailable');assert.equal(reopened.pages[0].results[0].snapshot,undefined);await assert.rejects(getResearchJudgment(owner,first.id,{searchId:ready.id}));
});
test('revisão histórica conserva estado parcial e motivos da conclusão',async()=>{
  const owner=await actor(),fixture=await corpus('nao_esclarecido',1);await typesafe(owner,'enabled');const created=await start(owner,fixture.criteria),review=await reach(owner,created.view.id,'review');await confirmResearchDocumentQueries(owner,confirmation(review,fixture.criteria));const partial=await reach(owner,review.id,'partial'),plan=partial.document?.plan;assert.ok(plan);
  await confirmResearchDocumentQueries(owner,{searchId:partial.id,expectedRevision:plan.revision,questions:plan.questions,criteria:fixture.criteria,sources:{kind:'corpus'},idempotencyKey:randomUUID()});const historical=await getResearchSearch(owner,partial.id,{revision:plan.revision});assert.equal(historical.document?.state.kind,'partial');assert.deepEqual(historical.document?.state,partial.document?.state);assert.equal(historical.document?.historical,true);
  await cancelResearchDocument(owner,{searchId:partial.id,idempotencyKey:randomUUID()});
});
test('confirmar período relativo sem mudança mantém datas e âncora da revisão exibida',async()=>{
  const owner=await actor(),created=await start(owner,{...defaultResearchCriteria,period:{kind:'relative',amount:1,unit:'year'}}),review=await reach(owner,created.view.id,'review'),plan=review.document?.plan;assert.ok(plan);
  const confirmationInput=confirmation(review,{...defaultResearchCriteria,period:{kind:'relative',amount:1,unit:'year'}}),confirmed=await confirmResearchDocumentQueries(owner,confirmationInput);assert.equal(confirmed.document?.plan?.criteria.anchorDate,plan.criteria.anchorDate);assert.equal(confirmed.document?.plan?.criteria.fromDate,plan.criteria.fromDate);await cancelResearchDocument(owner,{searchId:confirmed.id,idempotencyKey:randomUUID()});
});
test('trecho repetido exige localização verificada e não assume primeira ocorrência',async()=>{
  const owner=await actor(),created=await start(owner,defaultResearchCriteria,'Atraso repetido. Atraso repetido.');
  await processNextResearchDocumentRun({model,planSend:async input=>{const result=await planSend(input);const raw=z.object({questions:z.array(z.object({quotes:z.array(z.object({sectionId:z.string(),quote:z.string()}))}).passthrough())}).parse(result.object);raw.questions[0].quotes[0].quote='Atraso repetido.';return {...result,object:raw};}});
  assert.equal((await getResearchSearch(owner,created.view.id)).document?.state.kind,'failed');
});

test('contratos rejeitam fontes, seleções, questões e consultas com identidades repetidas',()=>{
  assert.equal(researchCriteriaSchema.safeParse({...defaultResearchCriteria,tribunals:{kind:'selected',values:['STJ','STJ']}}).success,false);
  assert.equal(sourceIntentSchema.safeParse({kind:'official',installations:['fonte','fonte']}).success,false);
  const question={id:'questao',wording:'Questão verificável?',thesis:null,queries:[{id:'consulta',text:'atraso voo',purpose:'main' as const}]};
  const input={searchId:'pesquisa',expectedRevision:1,questions:[question,question],criteria:defaultResearchCriteria,sources:{kind:'corpus' as const},idempotencyKey:'chave-idempotente'};
  assert.equal(confirmResearchDocumentSchema.safeParse(input).success,false);
  assert.equal(confirmResearchDocumentSchema.safeParse({...input,questions:[{...question,queries:[...question.queries,...question.queries]}]}).success,false);
});

test('permissão de IA pública retirada antes do dispatch preserva pool parcial sem chamada ou reserva consumida',async t=>{
  const owner=await actor(),fixture=await corpus('permitido',1);await typesafe(owner,'enabled');const created=await start(owner,fixture.criteria),review=await reach(owner,created.view.id,'review');await confirmResearchDocumentQueries(owner,confirmation(review,fixture.criteria));await processNextResearchDocumentRun({model,planSend,assessmentSend});
  assert.equal((await getResearchSearch(owner,review.id)).document?.state.kind,'assessing');
  const prepare=testDb.prepare.bind(testDb);let revoked=false,calls=0;
  t.mock.method(testDb,'prepare',(sql:string)=>{
    const statement=prepare(sql);if(sql!=='SELECT * FROM judicial_source_installation WHERE id=?')return statement;
    return {...statement,async get<T>(...params:unknown[]){const result=await statement.get<T>(...params);if(!revoked&&params[0]===fixture.source.id){revoked=true;await prepare("UPDATE judicial_source_installation SET permission_ai='nao_esclarecido' WHERE id=?").run(fixture.source.id);}return result;}};
  });
  await processNextResearchDocumentRun({model,planSend,assessmentSend:async(...args)=>{calls++;return assessmentSend(...args);}});
  const view=await getResearchSearch(owner,review.id);assert.equal(view.document?.state.kind,'partial');assert.equal(view.pages[0].results.length,1);assert.equal(view.pages[0].results[0].fit?.kind,'failed');assert.equal(calls,0);assert.equal(revoked,true);
  const reservations=await testDb.prepare('SELECT reserved_tokens,status FROM typesafe_evaluation WHERE office_id=?').all<{reserved_tokens:number;status:string}>(owner.officeId);assert.equal(reservations.length,1);assert.equal(reservations[0].status,'unavailable');assert.equal(Number(reservations[0].reserved_tokens),0);
});

test('versão de página de outro caso não é revelada por erro de versão esperada',async()=>{
  const owner=await actor(),peer=await actor(),caseId=randomUUID();
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId,owner.officeId,'Caso privado da peça',owner.userId);
  const {page}=await createPage(owner,{caseId,title:'Peça privada do caso',content:'O passageiro relata atraso do voo.'});
  const input={kind:'document' as const,source:{kind:'editor' as const,ref:{kind:'case-page' as const,id:page.id,caseId},expectedVersion:page.version,scope:{kind:'whole' as const}},hint:'',criteria:defaultResearchCriteria,idempotencyKey:randomUUID()};
  for(const expectedVersion of [page.version,page.version+1])await assert.rejects(startResearchDocument(peer,{...input,source:{...input.source,expectedVersion},idempotencyKey:randomUUID()}),{code:'NOT_FOUND'});
  const captured=await startResearchDocument(owner,input);assert.equal(captured.document?.sourceTitle,'Peça privada do caso');
  await assert.rejects(startResearchDocument(owner,{...input,source:{...input.source,expectedVersion:page.version+1},idempotencyKey:randomUUID()}),{code:'CONFLICT'});
  await cancelResearchDocument(owner,{searchId:captured.id,idempotencyKey:randomUUID()});
});
