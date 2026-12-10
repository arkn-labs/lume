import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { fixtureSession } from './session-fixture';
import type { WorkspaceContext } from '../src/lib/application/context';
import { oabRequestSchema, type OabIdentity } from '../src/lib/judicial/oab-contracts';
import { createOabWatch, changeOabWatch, getOabSearch, getOabState, getOabWatchPublications,
  startOabSearch, commitOabCollection } from '../src/lib/judicial/oab-service';
import { scheduleDueSubscriptions } from '../src/lib/judicial/jobs/scheduler';
import { processNextJudicialJob } from '../src/lib/judicial/jobs/collector';
import { claimJob, findJob } from '../src/lib/judicial/jobs/queue';
import { findInstallation } from '../src/lib/judicial/repositories/installations';
import { setFixtureTransport, resetTransport, fixtureKey } from '../src/lib/judicial/connectors';
import type { ConnectorResult, NormalizedPublication } from '../src/lib/judicial/contracts';
import { projectNextNotification } from '../src/lib/notifications/worker';
import { listNotifications, resolveNotificationDestination } from '../src/lib/notifications/repository';
import { listJudicialPublications, getJudicialPublication } from '../src/lib/application/judicial-service';
import { ingestPublications } from '../src/lib/judicial/repositories/evidence';
import { createCaseLink } from '../src/lib/judicial/repositories/links';
import { linkOabPublicationToCase } from '../src/lib/judicial/oab-case-link';

const sourceId='djen-public-oab-v1';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const identity={oabNumber:'12345A',uf:'SP'} satisfies OabIdentity;

async function seed():Promise<WorkspaceContext> {
  const userId=randomUUID(),officeId=randomUUID();
  await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId,`${userId}@oab.test`,'Advogada');
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId,'Escritório DJEN');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(),officeId,userId);
  return {officeId,userId,sessionId:await fixtureSession(userId)};
}

test.beforeEach(async()=>{
  resetTransport();
  await testDb.exec("UPDATE judicial_sync_job SET status='cancelled',lease_owner=NULL,lease_until=0 WHERE status IN ('queued','running')");
  await testDb.exec("UPDATE judicial_subscription SET status='cancelled' WHERE status='active'");
  await testDb.exec('DELETE FROM judicial_rate_budget');
  await testDb.prepare("UPDATE judicial_source_installation SET enabled=1,live_transport_enabled=1,permission_query='permitido',permission_cache='permitido',rate_limit_per_minute=60000 WHERE id=?")
    .run(sourceId);
});
test.after(()=>resetTransport());

function stub(from:string,to:string,publications:Array<{id:string;texto:string}>,onRequest?:()=>Promise<void>) {
  const map=new Map([[fixtureKey(sourceId,'GET','api/v1/comunicacao',{
    numeroOab:identity.oabNumber,ufOab:identity.uf,dataDisponibilizacaoInicio:from,dataDisponibilizacaoFim:to,itensPorPagina:100,pagina:1,
  }),{body:JSON.stringify({count:publications.length,items:publications.map(item=>({...item,numeroProcesso:'00000010520258260100',dataDisponibilizacao:today(),siglaTribunal:'TJSP',nomeOrgao:'1ª Vara Cível',tipoDocumento:'Despacho'}))})}]]);
  setFixtureTransport(map,onRequest);
}

async function search(context:WorkspaceContext,key=randomUUID()) {
  return startOabSearch(context,{...identity,from:today(),to:today(),idempotencyKey:key});
}

async function watchJob(context:WorkspaceContext,watchId:string) {
  await testDb.prepare('UPDATE judicial_subscription SET next_run_at=0 WHERE id=(SELECT subscription_id FROM judicial_oab_watch WHERE id=?)').run(watchId);
  await scheduleDueSubscriptions();
  const row=await testDb.prepare('SELECT j.id,j.window_from,j.window_to FROM judicial_sync_job j JOIN judicial_oab_watch w ON w.subscription_id=j.subscription_id WHERE w.id=? ORDER BY j.sequence_no DESC LIMIT 1')
    .get<{id:string;window_from:string;window_to:string}>(watchId);
  assert.ok(row);
  assert.ok(await findJob(context.officeId,row.id));
  return row;
}

test('OAB search sends both official filters, stores silent receipts and isolates offices',async()=>{
  const context=await seed(),other=await seed();
  const queued=await search(context);
  stub(today(),today(),[{id:'search-match',texto:'Publicação para a advogada.'}]);
  assert.equal((await processNextJudicialJob())?.status,'completed');
  const page=await getOabSearch(context,queued.job.id);
  assert.equal(page.publications.length,1);
  assert.equal(page.coverage.complete,true);
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM judicial_alert WHERE office_id=?').get<{n:number}>(context.officeId))?.n,0);
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM notification_event WHERE office_id=?').get<{n:number}>(context.officeId))?.n,0);
  await assert.rejects(getOabSearch(other,queued.job.id),{code:'NOT_FOUND'});
  const again=await search(context);
  await testDb.exec('DELETE FROM judicial_rate_budget');
  await processNextJudicialJob();
  assert.equal((await getOabSearch(context,again.job.id)).publications[0]?.id,page.publications[0]?.id);
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM judicial_publication WHERE office_id=?').get<{n:number}>(context.officeId))?.n,1);
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM judicial_oab_match WHERE office_id=?').get<{n:number}>(context.officeId))?.n,2);
  // Migration 0119 lets the Lume read what the office collected from DJEN, and only that office.
  const agent={...context,invocation:'agent'} satisfies WorkspaceContext;
  const publicationId=page.publications[0].id;
  assert.deepEqual((await listJudicialPublications(agent,{})).publications.map(item=>item.id),[publicationId]);
  const [listed]=(await listJudicialPublications(agent,{from:today(),to:today()})).publications;
  assert.deepEqual([listed?.id,listed?.courtAcronym,listed?.organName,listed?.documentKind],[publicationId,'TJSP','1ª Vara Cível','Despacho']);
  assert.equal((await listJudicialPublications(agent,{from:'2999-01-01'})).publications.length,0);
  assert.equal((await getJudicialPublication(agent,{publicationId})).body,'Publicação para a advogada.');
  assert.equal((await listJudicialPublications({...other,invocation:'agent'},{})).publications.length,0);
  await assert.rejects(getJudicialPublication({...other,invocation:'agent'},{publicationId}),{code:'NOT_FOUND'});
  await testDb.prepare("UPDATE judicial_source_installation SET permission_ai='nao_esclarecido' WHERE id=?").run(sourceId);
  try {
    assert.equal((await listJudicialPublications(agent,{})).publications.length,0);
    await assert.rejects(getJudicialPublication(agent,{publicationId}),{code:'FORBIDDEN'});
  } finally {
    await testDb.prepare("UPDATE judicial_source_installation SET permission_ai='permitido' WHERE id=?").run(sourceId);
  }
});

test('a silent OAB cache does not consume a later tracked-case notification',async()=>{
  const context=await seed(),caseId=randomUUID();
  await search(context);
  stub(today(),today(),[{id:'shared-publication',texto:'Publicação encontrada primeiro na busca avulsa.'}]);
  await processNextJudicialJob();
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId,context.officeId,'Caso acompanhado',context.userId);
  const {link}=await createCaseLink({officeId:context.officeId,userId:context.userId,caseId,installationId:sourceId,
    cnjNumber:'00000010520258260100',nativeNumber:null,degree:'first',confirmed:true});
  await testDb.prepare('INSERT INTO notification_follow(id,office_id,case_id,user_id,started_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP)').run(randomUUID(),context.officeId,caseId,context.userId);
  const installation=await findInstallation(sourceId);
  assert.ok(installation);
  const body=JSON.stringify({items:[{id:'shared-publication',numeroProcesso:'00000010520258260100',texto:'Publicação encontrada primeiro na busca avulsa.',dataDisponibilizacao:today()}]});
  const result:ConnectorResult<NormalizedPublication>={items:[{sourcePublicationId:'shared-publication',cnjNumber:'00000010520258260100',
    edition:null,page:null,officialHash:null,body:'Publicação encontrada primeiro na busca avulsa.',madeAvailableOn:today(),publishedOn:null,
    sourceUpdatedAt:null,revisionKind:'original'}],cursor:null,coverage:{truncated:false,pagesFetched:1,totalReported:1,
      windowFrom:today(),windowTo:today(),rejected:0},source:{installationId:sourceId,operation:'listChanges',parserVersion:'fixture',collectedAt:new Date().toISOString()},
    rawPayloads:[{contentType:'application/json',body}]};
  const outcome=await ingestPublications({officeId:context.officeId,installation,linkId:link.id,jobId:null,result,historical:false});
  assert.equal(outcome.duplicates,1);
  assert.equal(outcome.alerts,1);
  assert.equal((await listJudicialPublications(context,{caseId})).publications.length,1);
  assert.equal(await projectNextNotification(testDb),true);
  assert.equal((await listNotifications(context,{unreadOnly:false,limit:20},testDb)).notifications.length,1);
});

test('pause and resume during transport cannot authorize an old watch job',async()=>{
  const context=await seed();
  const {watch}=await createOabWatch(context,identity);
  const job=await watchJob(context,watch.id);
  stub(job.window_from,job.window_to,[{id:'stale',texto:'Uma resposta que chegou após a pausa.'}],async()=>{
    const paused=await changeOabWatch(context,watch.id,{status:'paused',version:watch.version});
    await changeOabWatch(context,watch.id,{status:'active',version:paused.watch.version});
  });
  assert.equal((await processNextJudicialJob())?.status,'skipped');
  assert.equal((await findJob(context.officeId,job.id))?.status,'cancelled');
  assert.equal((await getOabWatchPublications(context,watch.id)).publications.length,0);
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM judicial_publication WHERE office_id=?').get<{n:number}>(context.officeId))?.n,0);
});

test('terminal watch coverage failure keeps its watermark and projects an actionable notification',async()=>{
  const context=await seed();
  const {watch}=await createOabWatch(context,identity);
  await watchJob(context,watch.id);
  const claimed=await claimJob(),installation=await findInstallation(sourceId);
  assert.ok(claimed&&installation);
  await commitOabCollection(claimed.job,claimed.leaseOwner,oabRequestSchema.parse(claimed.job.request),installation,{
    items:[],cursor:null,coverage:{truncated:true,pagesFetched:100,totalReported:10001,windowFrom:today(),windowTo:today(),rejected:0},
    source:{installationId:sourceId,operation:'listChanges',parserVersion:'fixture',collectedAt:new Date().toISOString()},
    rawPayloads:[{contentType:'application/json',body:'{"items":[]}'}],
  });
  const state=await getOabState(context);
  assert.equal(state.watches[0].status,'suspended');
  assert.equal(state.watches[0].lastSuccessAt,null);
  assert.equal(state.watches[0].latestJob?.coverage.complete,false);
  assert.equal(await projectNextNotification(testDb),true);
  const notifications=await listNotifications(context,{unreadOnly:false,limit:20},testDb);
  assert.equal(notifications.notifications[0]?.eventType,'judicial.collection.failed');
  assert.equal(await resolveNotificationDestination(context,notifications.notifications[0].id,testDb),'/app/publications');
});

async function searchedPublication(context:WorkspaceContext) {
  const queued=await search(context);
  await testDb.exec('DELETE FROM judicial_rate_budget');
  stub(today(),today(),[{id:`case-link-${randomUUID()}`,texto:'Publicação a vincular.'}]);
  assert.equal((await processNextJudicialJob())?.status,'completed');
  const [publication]=(await getOabSearch(context,queued.job.id)).publications;
  assert.ok(publication);
  return {jobId:queued.job.id,publication};
}
async function vaultCase(officeId:string,userId:string,name:string,deleted=false) {
  const id=randomUUID();
  await testDb.prepare(`INSERT INTO vault_case(id,office_id,name,created_by,deleted_at) VALUES(?,?,?,?,${deleted?'CURRENT_TIMESTAMP':'NULL'})`).run(id,officeId,name,userId);
  return id;
}
const officeLinks=async(officeId:string)=>(await testDb.prepare('SELECT count(*) AS n FROM judicial_case_link WHERE office_id=?').get<{n:number}>(officeId))?.n;
const officeCases=async(officeId:string)=>(await testDb.prepare('SELECT count(*) AS n FROM vault_case WHERE office_id=?').get<{n:number}>(officeId))?.n;

test('a publication links to a case of the office only, confirmed, and the list names that case',async()=>{
  const context=await seed(),other=await seed();
  const {jobId,publication}=await searchedPublication(context);
  assert.equal(publication.caseId,null);
  const caseId=await vaultCase(context.officeId,context.userId,'Caso Silva');
  const foreign=await vaultCase(other.officeId,other.userId,'Caso de outro escritório');
  const deleted=await vaultCase(context.officeId,context.userId,'Caso excluído',true);
  await assert.rejects(linkOabPublicationToCase(context,publication.id,{kind:'existing',caseId:foreign}),{code:'NOT_FOUND'});
  await assert.rejects(linkOabPublicationToCase(context,publication.id,{kind:'existing',caseId:deleted}),{code:'NOT_FOUND'});
  await assert.rejects(linkOabPublicationToCase(other,publication.id,{kind:'existing',caseId:foreign}),{code:'NOT_FOUND'});
  await assert.rejects(linkOabPublicationToCase(other,publication.id,{kind:'new',name:'Caso intruso'}),{code:'NOT_FOUND'});
  assert.equal(await officeLinks(context.officeId),0);
  assert.equal(await officeLinks(other.officeId),0);
  assert.equal(await officeCases(other.officeId),1);

  assert.deepEqual(await linkOabPublicationToCase(context,publication.id,{kind:'existing',caseId}),{caseId,caseName:'Caso Silva',createdCase:false,createdLink:true});
  const link=await testDb.prepare('SELECT id,case_id,installation_id,cnj_number,confirmation,status,confirmed_by FROM judicial_case_link WHERE office_id=?')
    .get<{id:string;case_id:string;installation_id:string;cnj_number:string;confirmation:string;status:string;confirmed_by:string}>(context.officeId);
  assert.ok(link);
  const {id:linkId,...row}=link;
  assert.deepEqual(row,{case_id:caseId,installation_id:sourceId,cnj_number:'00000010520258260100',confirmation:'confirmed',status:'active',confirmed_by:context.userId});
  assert.equal((await testDb.prepare('SELECT link_id FROM judicial_publication WHERE id=?').get<{link_id:string}>(publication.id))?.link_id,linkId);
  const [listed]=(await getOabSearch(context,jobId)).publications;
  assert.deepEqual([listed?.caseId,listed?.caseName],[caseId,'Caso Silva']);
  assert.equal((await listJudicialPublications(context,{caseId})).publications.length,1);
  // No standing collection comes with the link.
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM judicial_subscription WHERE office_id=?').get<{n:number}>(context.officeId))?.n,0);

  // Linking again is the same link; another case, existing or new, is refused without leaving a case behind.
  assert.deepEqual(await linkOabPublicationToCase(context,publication.id,{kind:'existing',caseId}),{caseId,caseName:'Caso Silva',createdCase:false,createdLink:false});
  const second=await vaultCase(context.officeId,context.userId,'Outro caso');
  await assert.rejects(linkOabPublicationToCase(context,publication.id,{kind:'existing',caseId:second}),{code:'CONFLICT'});
  const cases=await officeCases(context.officeId);
  await assert.rejects(linkOabPublicationToCase(context,publication.id,{kind:'new',name:'Caso novo recusado'}),{code:'CONFLICT'});
  assert.equal(await officeCases(context.officeId),cases);
  assert.equal(await officeLinks(context.officeId),1);
});

test('creating a case from a publication names it as asked and settles an earlier proposal',async()=>{
  const context=await seed();
  const {jobId,publication}=await searchedPublication(context);
  const created=await linkOabPublicationToCase(context,publication.id,{kind:'new',name:'  Maria da Silva x Banco do Brasil S/A '});
  assert.equal(created.caseName,'Maria da Silva x Banco do Brasil S/A');
  assert.deepEqual([created.createdCase,created.createdLink],[true,true]);
  assert.equal((await testDb.prepare('SELECT office_id FROM vault_case WHERE id=? AND deleted_at IS NULL').get<{office_id:string}>(created.caseId))?.office_id,context.officeId);
  assert.equal((await getOabSearch(context,jobId)).publications[0]?.caseId,created.caseId);

  // A proposal from the case screen is not a link yet, so the card offers the action; choosing that case confirms it.
  const fresh=await seed();
  const found=await searchedPublication(fresh);
  const caseId=await vaultCase(fresh.officeId,fresh.userId,'Caso proposto');
  await createCaseLink({officeId:fresh.officeId,userId:fresh.userId,caseId,installationId:sourceId,cnjNumber:'00000010520258260100',nativeNumber:null,degree:'first',confirmed:false});
  assert.equal((await getOabSearch(fresh,found.jobId)).publications[0]?.caseId,null);
  assert.deepEqual(await linkOabPublicationToCase(fresh,found.publication.id,{kind:'existing',caseId}),{caseId,caseName:'Caso proposto',createdCase:false,createdLink:false});
  assert.equal((await testDb.prepare('SELECT confirmation FROM judicial_case_link WHERE office_id=? AND case_id=?').get<{confirmation:string}>(fresh.officeId,caseId))?.confirmation,'confirmed');
  assert.equal(await officeLinks(fresh.officeId),1);
  assert.equal((await getOabSearch(fresh,found.jobId)).publications[0]?.caseName,'Caso proposto');
});
