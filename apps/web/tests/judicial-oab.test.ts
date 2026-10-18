import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { fixtureSession } from './session-fixture';
import type { WorkspaceContext } from '../src/lib/application/context';
import { oabIdentitySchema, oabRequestSchema, type OabIdentity } from '../src/lib/judicial/oab-contracts';
import { createOabWatch, changeOabWatch, getOabSearch, getOabState, getOabWatchPublications,
  startOabSearch, commitOabCollection } from '../src/lib/judicial/oab-service';
import { scheduleDueSubscriptions } from '../src/lib/judicial/jobs/scheduler';
import { processNextJudicialJob } from '../src/lib/judicial/jobs/collector';
import { claimJob, findJob } from '../src/lib/judicial/jobs/queue';
import { findInstallation } from '../src/lib/judicial/repositories/installations';
import { setFixtureTransport, resetTransport, fixtureKey } from '../src/lib/judicial/connectors';
import { createDjenConnector } from '../src/lib/judicial/connectors/djen';
import { fixtureTransport } from '../src/lib/judicial/connectors/transport';
import type { ConnectorResult, NormalizedPublication } from '../src/lib/judicial/contracts';
import { projectNextNotification } from '../src/lib/notifications/worker';
import { listNotifications, resolveNotificationDestination } from '../src/lib/notifications/repository';
import { dueProcessors } from '../src/lib/processor-schedule';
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
  }),{body:JSON.stringify({count:publications.length,items:publications.map(item=>({...item,numeroProcesso:'00000010520258260100',dataDisponibilizacao:today()}))})}]]);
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

test('OAB boundary preserves supplementary letters and rejects missing UF and broad periods',()=>{
  assert.deepEqual(oabIdentitySchema.parse({oabNumber:'12.345-a',uf:'sp'}),identity);
  assert.equal(oabIdentitySchema.safeParse({oabNumber:'12345',uf:'XX'}).success,false);
});

test('official source bootstrap is public-only and unavailable operator settings remain visible',async()=>{
  const context=await seed();
  const source=await findInstallation(sourceId);
  assert.equal(source?.authKind,'none');
  assert.equal(source?.permissions.ai,'nao_esclarecido');
  assert.equal(source?.permissions.documents,'nao_esclarecido');
  await testDb.prepare('UPDATE judicial_source_installation SET enabled=0 WHERE id=?').run(sourceId);
  assert.deepEqual((await getOabState(context)).source,{kind:'unavailable',reason:'disabled',installationId:sourceId});
  await assert.rejects(search(context),{code:'NOT_READY'});
});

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
  const agent={...context,invocation:'agent'} satisfies WorkspaceContext;
  assert.equal((await listJudicialPublications(agent,{})).publications.length,0);
  await assert.rejects(getJudicialPublication(agent,{publicationId:page.publications[0].id}),{code:'FORBIDDEN'});
});

test('concurrent reuse of a search key for different OAB identities conflicts',async()=>{
  const context=await seed(),idempotencyKey=randomUUID();
  const results=await Promise.allSettled([search(context,idempotencyKey),
    startOabSearch(context,{...identity,oabNumber:'54321',from:today(),to:today(),idempotencyKey})]);
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
  const failure=results.find(result=>result.status==='rejected');
  assert.ok(failure&&failure.status==='rejected');
  assert.equal(failure.reason.code,'CONFLICT');
});

test('a failed manual OAB query stays in its job without notifications',async()=>{
  const context=await seed();
  const queued=await search(context);
  setFixtureTransport(new Map());
  assert.equal((await processNextJudicialJob())?.status,'failed');
  assert.equal((await getOabSearch(context,queued.job.id)).coverage.complete,false);
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM notification_event WHERE office_id=?').get<{n:number}>(context.officeId))?.n,0);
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

test('watch creation is atomically unique and different OAB identities stay separate',async()=>{
  const context=await seed();
  const rows=await Promise.all([createOabWatch(context,identity),createOabWatch(context,identity)]);
  assert.equal(rows[0].watch.id,rows[1].watch.id);
  assert.equal(rows.filter(row=>row.created).length,1);
  const different=await createOabWatch(context,{...identity,oabNumber:'54321'});
  assert.notEqual(different.watch.id,rows[0].watch.id);
});

test('the existing processor dispatcher wakes an OAB watch and baseline is silent',async()=>{
  const context=await seed();
  const {watch}=await createOabWatch(context,identity);
  assert.equal((await dueProcessors(testDb,Date.now(),false)).judicial,true);
  const job=await watchJob(context,watch.id);
  stub(job.window_from,job.window_to,[{id:'baseline',texto:'Publicação anterior ao início do acompanhamento.'}]);
  await processNextJudicialJob();
  assert.equal((await getOabWatchPublications(context,watch.id)).publications.length,1);
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM notification_event WHERE office_id=?').get<{n:number}>(context.officeId))?.n,0);
  const next=await watchJob(context,watch.id);
  stub(next.window_from,next.window_to,[{id:'baseline',texto:'Publicação anterior ao início do acompanhamento.'},{id:'new-watch',texto:'Nova publicação.'}]);
  await testDb.exec('DELETE FROM judicial_rate_budget');
  await processNextJudicialJob();
  assert.equal((await getOabWatchPublications(context,watch.id)).publications.length,2);
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM notification_event WHERE office_id=?').get<{n:number}>(context.officeId))?.n,1);
  assert.equal(await projectNextNotification(testDb),true);
  const notifications=await listNotifications(context,{unreadOnly:false,limit:20},testDb);
  assert.equal(notifications.notifications.length,1);
  assert.match(notifications.notifications[0].summary,/OAB/);
  assert.equal(await resolveNotificationDestination(context,notifications.notifications[0].id,testDb),'/app/publications');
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

test('removing the authorizer or ending the search session during transport prevents publication',async()=>{
  for (const revoke of ['membership','session']) {
    const context=await seed();
    const queued=await search(context);
    stub(today(),today(),[{id:`revoked-${revoke}`,texto:'Resposta após revogação.'}],async()=>{
      await testDb.prepare(revoke==='membership'?'DELETE FROM office_member WHERE user_id=?':'DELETE FROM session WHERE userId=?').run(context.userId);
    });
    assert.equal((await processNextJudicialJob())?.status,'skipped');
    assert.equal((await findJob(context.officeId,queued.job.id))?.status,'cancelled');
    assert.equal((await testDb.prepare('SELECT count(*) AS n FROM judicial_publication WHERE office_id=?').get<{n:number}>(context.officeId))?.n,0);
  }
});

test('standing OAB authorization is revoked when its authorizer leaves during transport',async()=>{
  const context=await seed();
  const {watch}=await createOabWatch(context,identity);
  const job=await watchJob(context,watch.id);
  stub(job.window_from,job.window_to,[{id:'removed-watch-owner',texto:'Resposta após a remoção.'}],async()=>{
    await testDb.prepare('DELETE FROM office_member WHERE office_id=? AND user_id=?').run(context.officeId,context.userId);
  });
  assert.equal((await processNextJudicialJob())?.status,'skipped');
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM judicial_oab_match WHERE office_id=?').get<{n:number}>(context.officeId))?.n,0);
  await testDb.prepare('UPDATE judicial_subscription SET next_run_at=0 WHERE office_id=?').run(context.officeId);
  await scheduleDueSubscriptions();
  assert.equal((await testDb.prepare('SELECT status FROM judicial_subscription WHERE office_id=?').get<{status:string}>(context.officeId))?.status,'suspended');
});

test('OAB result pagination has stable cursors with no overlap',async()=>{
  const context=await seed(),queued=await search(context);
  stub(today(),today(),[{id:'paged-a',texto:'Primeira.'},{id:'paged-b',texto:'Segunda.'},{id:'paged-c',texto:'Terceira.'}]);
  await processNextJudicialJob();
  const first=await getOabSearch(context,queued.job.id,undefined,2);
  assert.ok(first.nextCursor);
  const second=await getOabSearch(context,queued.job.id,first.nextCursor,2);
  assert.equal(first.publications.length,2);
  assert.equal(second.publications.length,1);
  assert.equal(new Set([...first.publications,...second.publications].map(item=>item.id)).size,3);
  assert.equal(second.nextCursor,null);
});

test('DJEN 429 waits at least the official minute and a manual retry remains silent',async()=>{
  const context=await seed(),queued=await search(context);
  const key=fixtureKey(sourceId,'GET','api/v1/comunicacao',{numeroOab:identity.oabNumber,ufOab:identity.uf,
    dataDisponibilizacaoInicio:today(),dataDisponibilizacaoFim:today(),itensPorPagina:100,pagina:1});
  setFixtureTransport(new Map([[key,{status:429,body:'{}'}]]));
  const before=Date.now();
  assert.equal((await processNextJudicialJob())?.status,'retrying');
  const row=await testDb.prepare('SELECT run_after FROM judicial_sync_job WHERE id=?').get<{run_after:number}>(queued.job.id);
  assert.ok(row&&row.run_after>=before+60_000);
  assert.equal((await testDb.prepare('SELECT count(*) AS n FROM notification_event WHERE office_id=?').get<{n:number}>(context.officeId))?.n,0);
});

test('successful continuation can exceed five claims and cumulative rejects prevent completion',async()=>{
  const context=await seed();
  const queued=await search(context);
  const installation=await findInstallation(sourceId);
  assert.ok(installation);
  const result:ConnectorResult<NormalizedPublication>={items:[],cursor:'2',
    coverage:{truncated:true,pagesFetched:1,totalReported:7,windowFrom:today(),windowTo:today(),rejected:1},
    source:{installationId:sourceId,operation:'listChanges',parserVersion:'fixture',collectedAt:new Date().toISOString()},
    rawPayloads:[{contentType:'application/json',body:'{"items":[]}'}]};
  for(let page=0;page<7;page+=1) {
    const claimed=await claimJob();
    assert.ok(claimed);
    await commitOabCollection(claimed.job,claimed.leaseOwner,oabRequestSchema.parse(claimed.job.request),installation,
      {...result,cursor:page===6?null:String(page+2),coverage:{...result.coverage,rejected:page===0?1:0,truncated:page!==6}});
  }
  const final=await getOabSearch(context,queued.job.id);
  assert.equal(final.job.status,'quarantined');
  assert.equal(final.coverage.pagesFetched,7);
  assert.equal(final.coverage.complete,false);
  assert.equal(final.coverage.rejected,1);
});

test('OAB connector sums totals once and reports the official 10000 result limit',async()=>{
  const installation=await findInstallation(sourceId);
  assert.ok(installation);
  const fixtures=new Map<string,{body:string}>();
  const items=Array.from({length:100},(_,index)=>({id:String(index),texto:'Publicação.'}));
  for(const page of [99,100]) fixtures.set(fixtureKey(sourceId,'GET','api/v1/comunicacao',{
    numeroOab:identity.oabNumber,ufOab:identity.uf,dataDisponibilizacaoInicio:today(),dataDisponibilizacaoFim:today(),itensPorPagina:100,pagina:page,
  }),{body:JSON.stringify({count:10001,items})});
  const result=await createDjenConnector(fixtureTransport(fixtures)).listChanges?.(installation,{windowFrom:today(),windowTo:today(),oab:identity,cursor:'99'});
  assert.equal(result?.coverage.totalReported,10001);
  assert.equal(result?.coverage.pagesFetched,2);
  assert.equal(result?.coverage.truncated,true);
  assert.equal(result?.cursor,null);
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
