import { testDb } from './test-setup';
import { fixtureSession } from './session-fixture';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID,createHash } from 'node:crypto';
import { z } from 'zod';
import { createPrivateDocument } from '../src/lib/documents/service';
import type { WorkspaceContext } from '../src/lib/application/context';
import { upsertInstallation } from '../src/lib/judicial/repositories/installations';
import { upsertSourceJudgment } from '../src/lib/research/catalog';
import { defaultResearchCriteria, researchCriteriaSchema, sourceIntentSchema, confirmResearchDocumentSchema, type ResearchSearchView } from '../src/lib/research/contracts';
import { copyResearchEmenta } from '../src/lib/research/citation';
import { startResearchSearch,getResearchSearch,getResearchJudgment,requestResearchPage,listResearchHistory } from '../src/lib/application/research-service';
import { startResearchDocument,confirmResearchDocumentQueries,cancelResearchDocument,retryResearchDocument,processNextResearchDocumentRun,listResearchDocumentOptions,type ResearchDocumentWorkerOptions } from '../src/lib/application/research-document-service';
import { saveConnection } from '../src/lib/typesafe/config';
import type { DecisionTransport } from '../src/lib/typesafe/client';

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
test('trecho falso e ausência de configuração produzem falha honesta sem recomendações',async()=>{
  const owner=await actor(),created=await start(owner);
  await processNextResearchDocumentRun({model,planSend:async input=>{const result=await planSend(input);const output=z.object({questions:z.array(z.object({quotes:z.array(z.object({quote:z.string(),sectionId:z.string()}))}).passthrough())}).parse(result.object);output.questions[0].quotes[0].quote='Fato inventado que não está na peça';return {...result,object:output};}});
  const invalid=await getResearchSearch(owner,created.view.id);assert.notEqual(invalid.document?.state.kind,'review');assert.equal(invalid.pages.length,0);
  const unconfigured=await start(owner);await reach(owner,unconfigured.view.id,'failed',{});assert.equal((await getResearchSearch(owner,unconfigured.view.id)).document?.state.kind,'failed');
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
test('mesmo candidato guarda comparações e contrapontos separados por questão',async()=>{
  const owner=await actor(),fixture=await corpus();await typesafe(owner,'enabled');const created=await start(owner,fixture.criteria);
  const multi:NonNullable<ResearchDocumentWorkerOptions['planSend']>=async input=>{const result=await planSend(input);const raw=z.object({questions:z.array(z.object({wording:z.string(),thesis:z.string()}).passthrough())}).parse(result.object);const first=raw.questions[0];return {...result,object:{questions:[first,{...first,wording:'O contrato afasta o dever de reparar?',thesis:'O contrato afasta a indenização.'}]}};};
  const review=await reach(owner,created.view.id,'review',{model,planSend:multi});await confirmResearchDocumentQueries(owner,confirmation(review,fixture.criteria));const ready=await reach(owner,review.id,'ready');
  for(const result of ready.pages[0].results){assert.equal(result.questionIds?.length,2);assert.equal(result.comparisons?.length,2);assert.equal(new Set(result.comparisons?.map(comparison=>comparison.questionId)).size,2);}
});
test('sessão encerrada antes do despacho exige nova ação, sem reaproveitar sua autoridade',async()=>{
  const owner=await actor(),created=await start(owner);await testDb.prepare('DELETE FROM session WHERE id=?').run(owner.sessionId);let sends=0;
  await processNextResearchDocumentRun({model,planSend:async input=>{sends++;return planSend(input);}});
  const next={...owner,sessionId:await fixtureSession(owner.userId)},view=await getResearchSearch(next,created.view.id);assert.equal(view.document?.state.kind,'interrupted');assert.equal(sends,0);
  await retryResearchDocument(next,{searchId:view.id,expectedRevision:0,idempotencyKey:randomUUID()});await reach(next,view.id,'review');await cancelResearchDocument(next,{searchId:view.id,idempotencyKey:randomUUID()});
});
test('versão indisponível conserva posição e cursor, sem substituir conteúdo por versão nova',async()=>{
  const owner=await actor(),fixture=await corpus();await typesafe(owner,'off');const created=await start(owner,fixture.criteria),review=await reach(owner,created.view.id,'review');await confirmResearchDocumentQueries(owner,confirmation(review,fixture.criteria));const ready=await reach(owner,review.id,'ready'),first=ready.pages[0].results[0];
  await testDb.prepare("UPDATE research_material SET status='restricted' WHERE current_version_id=?").run(first.snapshot?.materialVersionId);
  const reopened=await getResearchSearch(owner,ready.id);assert.equal(reopened.pages[0].results.length,ready.pages[0].results.length);assert.equal(reopened.pages[0].results[0].id,first.id);assert.equal(reopened.pages[0].results[0].availability?.kind,'unavailable');assert.equal(reopened.pages[0].results[0].snapshot,undefined);await assert.rejects(getResearchJudgment(owner,first.id,{searchId:ready.id}));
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
