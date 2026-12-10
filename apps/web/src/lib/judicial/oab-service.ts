import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { database, withTransaction, type Transaction } from '@/lib/database';
import { assertCapabilityAllowed, type WorkspaceContext } from '@/lib/application/context';
import { CapabilityError } from '@/lib/capabilities/errors';
import { ConnectorError, permits, type ConnectorResult, type InstallationRef, type NormalizedPublication } from './contracts';
import { listInstallations, findInstallation } from './repositories/installations';
import { enqueueJob, findJob, type SyncJob } from './jobs/queue';
import { ingestPublications, type IngestOutcome } from './repositories/evidence';
import { enqueuePublicationTriage } from './repositories/triage';
import { publicationFingerprint, alertDedupeKey } from './normalization/fingerprint';
import { overlappingWindow } from './normalization/dates';
import { oabAlertSummary } from './publication-display';
import { oabIdentitySchema, oabRequestSchema, oabSearchInputSchema, oabWatchChangeSchema, oabWatchInputSchema, publicationPartySchema,
  type PublicationParty, type OabRequest, type OabSearchInput, type OabWatchInput, type OabWatchChange, type OabWatch,
  type OabJob, type OabState, type OabPublicationPage, type OabPublication, type OabSourceAvailability } from './oab-contracts';

type WatchRow = { id: string; office_id: string; installation_id: string; subscription_id: string; oab_number: string; oab_uf: string;
  version: number; status: OabWatch['status']; suspended_reason: string | null; last_success_at: string | null;
  next_run_at: number; authorized_by: string };
const watchSelect = `SELECT w.*,s.status,s.suspended_reason,s.last_success_at,s.next_run_at,s.authorized_by
  FROM judicial_oab_watch w JOIN judicial_subscription s ON s.id=w.subscription_id AND s.office_id=w.office_id`;

export async function checkContext(context: WorkspaceContext, db: Transaction = database) {
  if (context.caseScope) throw new CapabilityError('FORBIDDEN', 'Esta consulta exige acesso ao escritório.');
  await assertCapabilityAllowed(context, 'k5_judicial_list_sources', db);
}

async function lockOffice(db: Transaction, officeId: string) {
  await db.prepare("SELECT pg_advisory_xact_lock(hashtextextended('judicial-oab:' || ?,0))").get(officeId);
}

async function officialInstallation(): Promise<InstallationRef | undefined> {
  return (await listInstallations({ purpose: 'publications' }))
    .filter(item => item.kind === 'djen' && item.authKind === 'none' &&
      (item.courtCode === 'DJEN' || item.baseUrl === 'https://comunicaapi.pje.jus.br/' || item.baseUrl === 'https://comunicaapi.pje.jus.br'))
    .sort((a,b) => Number(a.id === 'djen-public-oab-v1') - Number(b.id === 'djen-public-oab-v1') || a.id.localeCompare(b.id))[0];
}

function availability(source: InstallationRef | undefined): OabSourceAvailability {
  if (!source) return { kind: 'unavailable', reason: 'missing', installationId: null };
  if (!source.enabled) return { kind: 'unavailable', reason: 'disabled', installationId: source.id };
  if (!source.liveTransportEnabled) return { kind: 'unavailable', reason: 'live_disabled', installationId: source.id };
  if (!permits(source.permissions,'query') || !permits(source.permissions,'cache'))
    return { kind: 'unavailable', reason: 'permission_required', installationId: source.id };
  return { kind: 'available', installationId: source.id, courtName: source.courtName };
}

async function requireSource() {
  const source = await officialInstallation();
  if (availability(source).kind !== 'available' || !source)
    throw new CapabilityError('NOT_READY', 'A consulta ao DJEN está indisponível. A habilitação depende do operador da plataforma.');
  return source;
}

export function toOabJob(job: SyncJob): OabJob {
  return { id: job.id, status: job.status, errorCode: job.errorCode, errorMessage: job.errorMessage,
    createdAt: job.createdAt, completedAt: job.completedAt,
    coverage: { from: job.windowFrom ?? '', to: job.windowTo ?? '', complete: job.status === 'completed',
      pagesFetched: job.pagesFetched, rejected: job.recordsRejected, totalReported: job.totalReported } };
}

async function watchView(row: WatchRow): Promise<OabWatch> {
  const latest = await database.prepare('SELECT id FROM judicial_sync_job WHERE office_id=? AND subscription_id=? ORDER BY sequence_no DESC LIMIT 1')
    .get<{ id: string }>(row.office_id,row.subscription_id);
  const job = latest ? await findJob(row.office_id,latest.id) : undefined;
  return { ...oabIdentitySchema.parse({oabNumber:row.oab_number,uf:row.oab_uf}), id:row.id,version:row.version,
    status:row.status,suspendedReason:row.suspended_reason,lastSuccessAt:row.last_success_at,nextRunAt:row.next_run_at,
    latestJob:job ? toOabJob(job) : null };
}

async function requireWatch(officeId: string, id: string, db: Transaction = database) {
  const row = await db.prepare(`${watchSelect} WHERE w.office_id=? AND w.id=?`).get<WatchRow>(officeId,id);
  if (!row) throw new CapabilityError('NOT_FOUND','Monitoramento não encontrado neste escritório.');
  return row;
}

export async function getOabState(context: WorkspaceContext): Promise<OabState> {
  await checkContext(context);
  const rows = await database.prepare(`${watchSelect} WHERE w.office_id=? ORDER BY w.created_at DESC,w.id LIMIT 100`).all<WatchRow>(context.officeId);
  return {source:availability(await officialInstallation()),watches:await Promise.all(rows.map(watchView))};
}

export async function startOabSearch(context: WorkspaceContext, raw: OabSearchInput) {
  await checkContext(context);
  const input = oabSearchInputSchema.parse(raw);
  if (!context.sessionId) throw new CapabilityError('UNAUTHENTICATED','Entre novamente para consultar o DJEN.');
  const source = await requireSource();
  const key = `oab-search:${context.userId}:${input.idempotencyKey}`;
  const prior = await database.prepare('SELECT id,window_from,window_to,request FROM judicial_sync_job WHERE office_id=? AND idempotency_key=?')
    .get<{id:string;window_from:string;window_to:string;request:string}>(context.officeId,key);
  if (prior) {
    const request = oabRequestSchema.parse(JSON.parse(prior.request));
    if (request.oabNumber !== input.oabNumber || request.uf !== input.uf || prior.window_from !== input.from || prior.window_to !== input.to)
      throw new CapabilityError('CONFLICT','Esta solicitação já foi usada para outra consulta.');
    const job = await findJob(context.officeId,prior.id);
    if (job) return {job:toOabJob(job),created:false};
  }
  const request: OabRequest = {kind:'oab_search',oabNumber:input.oabNumber,uf:input.uf,requestedBy:context.userId,sessionId:context.sessionId};
  const queued = await enqueueJob({officeId:context.officeId,installationId:source.id,kind:'manual',operation:'listChanges',
    request,windowFrom:input.from,windowTo:input.to,idempotencyKey:key});
  const frozen=oabRequestSchema.parse(queued.job.request);
  if (frozen.oabNumber!==input.oabNumber||frozen.uf!==input.uf||queued.job.windowFrom!==input.from||queued.job.windowTo!==input.to)
    throw new CapabilityError('CONFLICT','Esta solicitação já foi usada para outra consulta.');
  return {job:toOabJob(queued.job),created:queued.created};
}

export async function createOabWatch(context: WorkspaceContext, raw: OabWatchInput) {
  await checkContext(context);
  const input = oabWatchInputSchema.parse(raw);
  const source = await requireSource();
  const result = await withTransaction(async db => {
    await lockOffice(db,context.officeId);
    await checkContext(context,db);
    const existing = await db.prepare(`${watchSelect} WHERE w.office_id=? AND w.installation_id=? AND w.oab_number=? AND w.oab_uf=?`)
      .get<WatchRow>(context.officeId,source.id,input.oabNumber,input.uf);
    if (existing) {
      if (existing.status !== 'active') {
        await db.prepare('UPDATE judicial_oab_watch SET version=version+1 WHERE id=?').run(existing.id);
        await db.prepare("UPDATE judicial_subscription SET status='active',authorized_by=?,suspended_reason=NULL,next_run_at=0,updated_at=CURRENT_TIMESTAMP WHERE id=?")
          .run(context.userId,existing.subscription_id);
      }
      return {id:existing.id,created:false};
    }
    const id=randomUUID(),subscriptionId=randomUUID();
    await db.prepare(`INSERT INTO judicial_subscription(id,office_id,installation_id,target_kind,filters,authorized_by)
      VALUES(?,?,?,'publications_by_oab',?,?)`).run(subscriptionId,context.officeId,source.id,JSON.stringify(input),context.userId);
    await db.prepare('INSERT INTO judicial_oab_watch(id,office_id,installation_id,subscription_id,oab_number,oab_uf) VALUES(?,?,?,?,?,?)')
      .run(id,context.officeId,source.id,subscriptionId,input.oabNumber,input.uf);
    return {id,created:true};
  });
  return {watch:await watchView(await requireWatch(context.officeId,result.id)),created:result.created};
}

export async function changeOabWatch(context: WorkspaceContext, id: string, raw: OabWatchChange) {
  const input=oabWatchChangeSchema.parse(raw);
  await withTransaction(async db => {
    await lockOffice(db,context.officeId);
    await checkContext(context,db);
    const watch=await requireWatch(context.officeId,id,db);
    if (watch.version !== input.version) throw new CapabilityError('CONFLICT','O monitoramento mudou. Atualize a página.');
    if (input.status === 'active') await requireSource();
    await db.prepare('UPDATE judicial_oab_watch SET version=version+1 WHERE id=?').run(id);
    await db.prepare(`UPDATE judicial_subscription SET status=?,authorized_by=?,suspended_reason=NULL,next_run_at=0,updated_at=CURRENT_TIMESTAMP WHERE id=?`)
      .run(input.status,context.userId,watch.subscription_id);
    await db.prepare(`UPDATE judicial_sync_job SET status='cancelled',lease_owner=NULL,lease_until=0,completed_at=CURRENT_TIMESTAMP,
      updated_at=CURRENT_TIMESTAMP WHERE office_id=? AND subscription_id=? AND status IN ('queued','running')`).run(context.officeId,watch.subscription_id);
  });
  return {watch:await watchView(await requireWatch(context.officeId,id))};
}

export class OabAuthorityError extends ConnectorError {
  constructor() { super('human_action_required','A autorização desta consulta foi encerrada ou alterada.'); }
}

export async function authorizeOabJob(job: SyncJob, request: OabRequest, db: Transaction = database, locked=false): Promise<string> {
  if (request.kind === 'oab_search') {
    const member = await db.prepare(`SELECT 1 FROM office_member WHERE office_id=? AND user_id=?${locked?' FOR SHARE':''}`)
      .get(job.officeId,request.requestedBy);
    const session = await db.prepare(`SELECT 1 FROM session WHERE id=? AND userId=? AND expiresAt>clock_timestamp()${locked?' FOR SHARE':''}`)
      .get(request.sessionId,request.requestedBy);
    if (!member || !session) throw new OabAuthorityError();
    return request.requestedBy;
  }
  const watch = await db.prepare(`${watchSelect} WHERE w.id=? AND w.office_id=? AND w.subscription_id=?${locked?' FOR SHARE OF w,s':''}`)
    .get<WatchRow>(request.watchId,job.officeId,job.subscriptionId);
  if (!watch || watch.status !== 'active' || watch.version !== request.version || watch.installation_id!==job.installationId || watch.oab_number !== request.oabNumber || watch.oab_uf !== request.uf)
    throw new OabAuthorityError();
  const member = await db.prepare(`SELECT 1 FROM office_member WHERE office_id=? AND user_id=?${locked?' FOR SHARE':''}`)
    .get(job.officeId,watch.authorized_by);
  if (!member) throw new OabAuthorityError();
  return watch.authorized_by;
}

export async function scheduleOabSubscription(subscription: {id:string;officeId:string;installationId:string;watermark:string|null}, now:number) {
  return withTransaction(async db => {
    await lockOffice(db,subscription.officeId);
    const watch=await db.prepare(`${watchSelect} WHERE w.office_id=? AND w.subscription_id=? FOR SHARE OF w,s`)
      .get<WatchRow>(subscription.officeId,subscription.id);
    if (!watch || watch.status !== 'active') return false;
    const pending=await db.prepare("SELECT 1 FROM judicial_sync_job WHERE office_id=? AND subscription_id=? AND status IN ('queued','running')")
      .get(subscription.officeId,subscription.id);
    if (pending) return false;
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
    const window=overlappingWindow(subscription.watermark,`${today}T12:00:00Z`,2);
    const to=new Date(Math.min(Date.parse(`${window.from}T00:00:00Z`)+30*86_400_000,Date.parse(`${window.to}T00:00:00Z`))).toISOString().slice(0,10);
    const request:OabRequest={kind:'oab_watch',...oabIdentitySchema.parse({oabNumber:watch.oab_number,uf:watch.oab_uf}),watchId:watch.id,version:watch.version};
    const id=randomUUID();
    const inserted=await db.prepare(`INSERT INTO judicial_sync_job(id,office_id,subscription_id,installation_id,kind,operation,request,window_from,window_to,idempotency_key)
      VALUES(?,?,?,?,?,'listChanges',?,?,?,?) ON CONFLICT DO NOTHING`)
      .run(id,subscription.officeId,subscription.id,subscription.installationId,subscription.watermark?'refresh':'backfill',JSON.stringify(request),window.from,to,
        `oab-watch:${watch.id}:${watch.version}:${window.from}:${to}:${Math.floor(now/21_600_000)}`);
    return inserted.changes>0;
  });
}

export async function commitOabCollection(job: SyncJob, leaseOwner:string, request:OabRequest, installation:InstallationRef,
  result:ConnectorResult<NormalizedPublication>):Promise<IngestOutcome> {
  return withTransaction(async db => {
    await lockOffice(db,job.officeId);
    const lease=await db.prepare("SELECT 1 FROM judicial_sync_job WHERE id=? AND office_id=? AND status='running' AND lease_owner=? AND lease_until>EXTRACT(EPOCH FROM clock_timestamp())*1000 FOR UPDATE")
      .get(job.id,job.officeId,leaseOwner);
    if (!lease) throw new OabAuthorityError();
    const recipient=await authorizeOabJob(job,request,db,true);
    const current=await findInstallation(installation.id,db,true);
    if (!current?.enabled || !current.liveTransportEnabled || !permits(current.permissions,'query') || !permits(current.permissions,'cache'))
      throw new OabAuthorityError();
    const outcome=await ingestPublications({officeId:job.officeId,installation:current,linkId:null,jobId:job.id,result,historical:false,silent:true},db);
    for (const publication of result.items) {
      const row=await db.prepare('SELECT id FROM judicial_publication WHERE office_id=? AND installation_id=? AND fingerprint=?')
        .get<{id:string}>(job.officeId,installation.id,publicationFingerprint(publication).value);
      if (!row) throw new Error('Publicação coletada sem registro persistido.');
      const seen=request.kind==='oab_watch' ? await db.prepare('SELECT 1 FROM judicial_oab_match WHERE office_id=? AND watch_id=? AND publication_id=? LIMIT 1')
        .get(job.officeId,request.watchId,row.id) : undefined;
      await db.prepare('INSERT INTO judicial_oab_match(office_id,job_id,publication_id,watch_id) VALUES(?,?,?,?) ON CONFLICT DO NOTHING')
        .run(job.officeId,job.id,row.id,request.kind==='oab_watch'?request.watchId:null);
      if (request.kind==='oab_watch'&&!seen&&job.kind!=='backfill') {
        // The watch recipient and the case's opt-in must agree. No push/read dependency.
        await enqueuePublicationTriage(db,job.officeId,row.id,recipient);
        const dedupe=alertDedupeKey('oab-publication',request.watchId,row.id);
        const alert=await db.prepare(`INSERT INTO judicial_alert(id,office_id,event_kind,subject_kind,subject_id,summary,dedupe_key)
          VALUES(?,? ,?,'publication',?,?,?) ON CONFLICT(office_id,dedupe_key) DO NOTHING RETURNING id`)
          .get<{id:string}>(randomUUID(),job.officeId,publication.revisionKind==='original'?'new_publication':'correction',row.id,
            oabAlertSummary({cnjNumber:publication.cnjNumber,courtAcronym:publication.courtAcronym??null,organName:publication.organName??null,
              className:publication.className??null,communicationKind:publication.communicationKind??null,documentKind:publication.documentKind??null},request),dedupe);
        if (alert) {
          outcome.alerts+=1;
          const now=new Date().toISOString();
          await db.prepare(`INSERT INTO notification_event(id,office_id,event_type,payload_version,source_kind,source_id,source_version,
            intended_recipients_json,data_json,dedupe_key,historical,push_eligible,created_at,expires_at)
            VALUES(?,?,?,1,'judicial_alert',?,1,?,?,?,0,1,?,?) ON CONFLICT(office_id,dedupe_key) DO NOTHING`)
            .run(randomUUID(),job.officeId,publication.revisionKind==='original'?'judicial.publication.new':'judicial.publication.corrected',
              alert.id,JSON.stringify([recipient]),JSON.stringify({watchId:request.watchId}),`notification:${dedupe}`,now,
              new Date(Date.parse(now)+86_400_000).toISOString());
        }
      }
    }
    const rejected=job.recordsRejected+result.coverage.rejected;
    const complete=!result.cursor&&!result.coverage.truncated&&rejected===0;
    const status=result.cursor?'queued':complete?'completed':rejected?'quarantined':'failed';
    const errorMessage=complete||result.cursor?null:rejected?'Há publicações que não puderam ser interpretadas.':'O DJEN limita a consulta por OAB a 10.000 resultados. Reduza o período.';
    await db.prepare(`UPDATE judicial_sync_job SET status=?,cursor=?,pages_fetched=pages_fetched+?,records_accepted=records_accepted+?,
      records_rejected=records_rejected+?,total_reported=COALESCE(?,total_reported),attempts=CASE WHEN ?='queued' THEN 0 ELSE attempts END,
      lease_owner=NULL,lease_until=0,run_after=0,error_code=?,error_message=?,completed_at=CASE WHEN ?='queued' THEN NULL ELSE CURRENT_TIMESTAMP END,
      updated_at=CURRENT_TIMESTAMP WHERE id=? AND lease_owner=?`)
      .run(status,result.cursor,result.coverage.pagesFetched,outcome.inserted,result.coverage.rejected,result.coverage.totalReported,status,
        complete||result.cursor?null:rejected?'schema_changed':'partial',
        errorMessage,
        status,job.id,leaseOwner);
    if (complete&&request.kind==='oab_watch') await db.prepare(`UPDATE judicial_subscription SET watermark=?,last_success_at=CURRENT_TIMESTAMP,
      next_run_at=EXTRACT(EPOCH FROM clock_timestamp())*1000+interval_minutes*60000,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='active'`)
      .run(job.windowTo,job.subscriptionId);
    if (!complete&&!result.cursor&&request.kind==='oab_watch') {
      const alertId=randomUUID(),dedupe=alertDedupeKey('oab-sync-failed','job',job.id),now=new Date().toISOString();
      const alert=await db.prepare(`INSERT INTO judicial_alert(id,office_id,event_kind,subject_kind,subject_id,summary,dedupe_key)
        VALUES(?,?,'sync_failed','job',?,?,?) ON CONFLICT(office_id,dedupe_key) DO NOTHING RETURNING id`)
        .get<{id:string}>(alertId,job.officeId,job.id,errorMessage,dedupe);
      if(alert) {
        outcome.alerts+=1;
        await db.prepare(`INSERT INTO notification_event(id,office_id,event_type,payload_version,source_kind,source_id,source_version,
          intended_recipients_json,data_json,dedupe_key,historical,push_eligible,created_at,expires_at)
          VALUES(?,?,'judicial.collection.failed',1,'judicial_alert',?,1,?,?,?,0,1,?,?) ON CONFLICT(office_id,dedupe_key) DO NOTHING`)
          .run(randomUUID(),job.officeId,alert.id,JSON.stringify([recipient]),JSON.stringify({watchId:request.watchId}),
            `notification:${dedupe}`,now,new Date(Date.parse(now)+86_400_000).toISOString());
      }
      await db.prepare("UPDATE judicial_subscription SET status='suspended',suspended_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='active'")
        .run(errorMessage,job.subscriptionId);
    }
    return outcome;
  });
}

/** The parties column as stored; anything unreadable reads as no parties, so the title falls back to the class. */
function storedParties(value:string|null):PublicationParty[]|null {
  if (!value) return null;
  try {
    const parsed=z.array(publicationPartySchema).safeParse(JSON.parse(value));
    return parsed.success&&parsed.data.length?parsed.data:null;
  } catch { return null; }
}

/** The case of a proceeding: the office's newest confirmed, active link that `match`es, to a case not deleted. */
export const linkedCase=(office:string,match:string,order='')=>`SELECT l.id AS link_id,l.case_id,c.name AS case_name FROM judicial_case_link l
  JOIN vault_case c ON c.id=l.case_id AND c.office_id=l.office_id AND c.deleted_at IS NULL
  WHERE l.office_id=${office} AND l.status='active' AND l.confirmation='confirmed' AND ${match}
  ORDER BY ${order}l.created_at DESC,l.id LIMIT 1`;

const cursorSchema=z.object({date:z.string().max(32),id:z.string().max(128)});
async function publicationPage(officeId:string,target:{kind:'job'|'watch';id:string},cursor:string|undefined,limit=20):Promise<OabPublicationPage> {
  const size=Math.max(1,Math.min(limit,50));
  let after:z.infer<typeof cursorSchema>|undefined;
  if (cursor) {
    try { after=cursorSchema.parse(JSON.parse(Buffer.from(cursor,'base64url').toString('utf8'))); }
    catch { throw new CapabilityError('INVALID','Página de publicações inválida.'); }
  }
  const rows=await database.prepare(`SELECT DISTINCT p.id,p.cnj_number,i.court_name,p.body,p.made_available_on,p.published_on,s.collected_at,p.revision_kind,
    p.court_acronym,p.organ_name,p.class_name,p.communication_kind,p.document_kind,p.parties,k.case_id,k.case_name,
    COALESCE(p.made_available_on,p.published_on,'') AS sort_date FROM judicial_oab_match m
    JOIN judicial_publication p ON p.id=m.publication_id AND p.office_id=m.office_id
    JOIN judicial_source_installation i ON i.id=p.installation_id JOIN judicial_snapshot s ON s.id=p.snapshot_id
    LEFT JOIN LATERAL (${linkedCase('p.office_id','(l.id=p.link_id OR l.cnj_number=p.cnj_number)','(l.id=p.link_id) IS TRUE DESC,')}) k ON TRUE
    WHERE m.office_id=? AND ${target.kind==='job'?'m.job_id':'m.watch_id'}=?
    ${after?"AND (COALESCE(p.made_available_on,p.published_on,''),p.id)<(?,?)":''}
    ORDER BY sort_date DESC,p.id DESC LIMIT ?`).all<{id:string;cnj_number:string|null;court_name:string;body:string;made_available_on:string|null;
      published_on:string|null;collected_at:string;revision_kind:OabPublication['revisionKind'];sort_date:string;
      court_acronym:string|null;organ_name:string|null;class_name:string|null;communication_kind:string|null;document_kind:string|null;
      parties:string|null;case_id:string|null;case_name:string|null}>(
        officeId,target.id,...(after?[after.date,after.id]:[]),size+1);
  const selected=rows.slice(0,size),last=selected.at(-1);
  return {publications:selected.map(row=>({id:row.id,cnjNumber:row.cnj_number,courtName:row.court_name,body:row.body,
    madeAvailableOn:row.made_available_on,publishedOn:row.published_on,collectedAt:row.collected_at,revisionKind:row.revision_kind,
    courtAcronym:row.court_acronym,organName:row.organ_name,className:row.class_name,communicationKind:row.communication_kind,documentKind:row.document_kind,
    parties:storedParties(row.parties),caseId:row.case_id,caseName:row.case_name})),
    nextCursor:rows.length>size&&last?Buffer.from(JSON.stringify({date:last.sort_date,id:last.id})).toString('base64url'):null};
}

export async function getOabSearch(context:WorkspaceContext,id:string,cursor?:string,limit?:number) {
  await checkContext(context);
  const job=await findJob(context.officeId,id);
  if (!job||!oabRequestSchema.safeParse(job.request).success) throw new CapabilityError('NOT_FOUND','Consulta não encontrada neste escritório.');
  return {...await publicationPage(context.officeId,{kind:'job',id},cursor,limit),job:toOabJob(job),coverage:toOabJob(job).coverage};
}

export async function getOabWatchPublications(context:WorkspaceContext,id:string,cursor?:string,limit?:number) {
  await checkContext(context);
  await requireWatch(context.officeId,id);
  return publicationPage(context.officeId,{kind:'watch',id},cursor,limit);
}
