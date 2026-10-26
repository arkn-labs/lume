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
