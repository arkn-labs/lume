import 'server-only';
import { captureOperationalError } from '@/lib/observability/report';
import {
  CASE_NOT_AVAILABLE_MESSAGE, ConnectorError, permits,
  type ConnectorResult, type InstallationRef, type NormalizedPublication,
} from '../contracts';
import { connectorFor, currentTransport, hasConnectorFor, DJEN_PARSER_VERSION, type Transport } from '../connectors';
import { findInstallation } from '../repositories/installations';
import { findCaseLink } from '../repositories/links';
import { ingestPublications, persistSnapshot, recordSyncFailureAlert } from '../repositories/evidence';
import { caseCollectedAt, caseCollectionSince, ingestCase } from '../repositories/movements';
import {
  findSubscriptionById, recordSubscriptionSuccess, resumeCaseSubscriptions, subscriptionStillAuthorized,
  setSubscriptionStatus, suspendCaseSubscriptions,
} from '../repositories/subscriptions';
import { recordAudit } from '../repositories/audit';
import { oabRequestSchema } from '../oab-contracts';
import { authorizeOabJob, commitOabCollection, OabAuthorityError } from '../oab-service';
import { database } from '@/lib/database';
import {
  checkpointJob,
  claimJob,
  completeJob,
  continueJob,
  failJob,
  renewLease,
  reserveRequestBudget,
  type SyncJob,
} from './queue';

/**
 * Executes one claimed collection job. This is the only place where a connector result becomes
 * durable evidence, and it is deliberately small: fetch, persist the originals with the normalized
 * rows in one transaction, then move the checkpoint.
 */

/** How recent a collection has to be for a recurring lookup of the same proceeding to be skipped. */
const RECENT_COLLECTION_MS = 30 * 60_000;

export type CollectOutcome = {
  jobId: string;
  status: 'completed' | 'retrying' | 'failed' | 'quarantined' | 'skipped';
  inserted: number;
  duplicates: number;
  alerts: number;
  detail: string;
};

function asConnectorError(error: unknown): ConnectorError {
  if (error instanceof ConnectorError) return error;
  // An unexpected exception is not a source problem; it is quarantined so the payload stays
  // available for diagnosis rather than being retried against the court.
  return new ConnectorError('schema_changed', error instanceof Error ? error.message : 'Falha inesperada na coleta.');
}

/**
 * Takes the next job and runs it. Returns undefined when the queue is empty, so the worker loop
 * can back off instead of spinning.
 */
export async function processNextJudicialJob(now = Date.now()): Promise<CollectOutcome | undefined> {
  const claimed = await claimJob(now);
  if (!claimed) return undefined;
  const { job, leaseOwner } = claimed;

  try {
    return await runJob(job, leaseOwner);
  } catch (error) {
    if (error instanceof OabAuthorityError) {
      await database.prepare(`UPDATE judicial_sync_job SET status='cancelled',lease_owner=NULL,lease_until=0,
        completed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,error_code='human_action_required',error_message=?
        WHERE id=? AND lease_owner=?`).run(error.message,job.id,leaseOwner);
      return {jobId:job.id,status:'skipped',inserted:0,duplicates:0,alerts:0,detail:error.message};
    }
    // A proceeding the court does not release to the query — under seal, or a number it does not
    // have — is an answer, not an incident. It is recorded on the job, never retried, and kept
    // out of the operational error stream and of the failure inbox.
    const caseNotAvailable = job.operation === 'lookupCase'
      && error instanceof ConnectorError && error.code === 'not_found_in_source';
    if (!caseNotAvailable) captureOperationalError(error, 'judicial.collect');
    const connectorError = asConnectorError(error);
    const { owned, retrying, terminalStatus } = await failJob(job.id, leaseOwner, {
      code: connectorError.code,
      message: connectorError.message,
      retryAfterSeconds: connectorError.retryAfterSeconds,
    }, now);

    if (!owned) {
      return {
        jobId: job.id,
        status: 'skipped',
        inserted: 0, duplicates: 0, alerts: 0,
        detail: 'A coleta perdeu a posse da tarefa; o novo worker continuará o processamento.',
      };
    }

    const installation = await findInstallation(job.installationId);
    const rawPayloadsToPersist = connectorError.rawPayloads ?? (connectorError.rawPayload ? [connectorError.rawPayload] : []);
    const parserVersion = installation && hasConnectorFor(installation.kind)
      ? connectorFor(installation).parserVersion
      : DJEN_PARSER_VERSION;
    for (const raw of rawPayloadsToPersist) {
      try {
        await persistSnapshot({
          officeId: job.officeId,
          installationId: job.installationId,
          jobId: job.id,
          operation: job.operation,
          contentType: raw.contentType,
          body: raw.body,
          parserVersion,
          requestSummary: {
            windowFrom: job.windowFrom,
            windowTo: job.windowTo,
          },
          visibility: installation?.authKind === 'none' ? 'public' : 'restricted',
          usageConditions: installation?.permissions,
        });
      } catch {
        // Keep moving so job fails/quarantines even if secondary snapshot write fails
      }
    }

    if (caseNotAvailable) {
      // The job row now carries the code and the message the "Processos" panel shows for the
      // link. The recurring lookup stops with that same reason, so the court is not asked again
      // every few hours; a manual "Atualizar" still queues a fresh attempt.
      if (job.linkId) await suspendCaseSubscriptions(job.officeId, job.linkId, connectorError.message);
      await recordAudit({
        officeId: job.officeId,
        actor: 'worker',
        action: 'judicial.collect',
        subjectKind: 'job',
        subjectId: job.id,
        installationId: job.installationId,
        outcome: 'denied',
      });
      return {
        jobId: job.id,
        status: 'failed',
        inserted: 0, duplicates: 0, alerts: 0,
        detail: `${connectorError.code}: ${connectorError.message}`,
      };
    }

    // A gap only becomes visible if it is recorded. A silent failure looks exactly like a court
    // that published nothing.
    if (!retrying && job.request.kind !== 'oab_search')
      await recordSyncFailureAlert(job.officeId, job.linkId, job.id, `Coleta interrompida: ${connectorError.message}`);
    await recordAudit({
      officeId: job.officeId,
      actor: 'worker',
      action: 'judicial.collect',
      subjectKind: 'job',
      subjectId: job.id,
      installationId: job.installationId,
      outcome: 'error',
    });

    return {
      jobId: job.id,
      status: retrying ? 'retrying' : terminalStatus === 'quarantined' ? 'quarantined' : 'failed',
      inserted: 0, duplicates: 0, alerts: 0,
      detail: `${connectorError.code}: ${connectorError.message}`,
    };
  }
}

async function runJob(job: SyncJob, leaseOwner: string): Promise<CollectOutcome> {
  const parsedOab=oabRequestSchema.safeParse(job.request);
  const oabRequest=parsedOab.success?parsedOab.data:undefined;
  if ((job.request.kind==='oab_search'||job.request.kind==='oab_watch')&&!oabRequest)
    throw new ConnectorError('unsupported','Identidade OAB inválida na coleta.');
  const retainAuthority=async()=>{if(oabRequest) await authorizeOabJob(job,oabRequest);};
  const retainLease = async () => {
    if (!await renewLease(job.id, leaseOwner, Date.now())) {
      throw new ConnectorError('partial', 'A coleta perdeu a posse da tarefa antes de concluir.');
    }
  };

  const installation = await findInstallation(job.installationId);
  if (!installation) throw new ConnectorError('unsupported', 'A instalação desta coleta não existe mais.');
  if (!installation.enabled) throw new ConnectorError('human_action_required', 'A fonte foi desabilitada.');

  // Section 4.3: consulting the source is its own permission. A source whose terms were never
  // clarified is not collected from, however technically reachable it is.
  if (!permits(installation.permissions, 'query')) {
    throw new ConnectorError('human_action_required', 'A condição de uso desta fonte para consulta não está esclarecida.');
  }
  // Storing what comes back is a second permission, and without it there is nothing to collect.
  if (!permits(installation.permissions, 'cache')) {
    throw new ConnectorError('human_action_required', 'Esta fonte não autoriza armazenar as respostas coletadas.');
  }

  await retainLease();
  await retainAuthority();

  // The authorization is re-read here as well as in the scheduler: a job may sit in the queue
  // long enough for a membership or a link to be withdrawn after it was scheduled.
  if (job.subscriptionId) {
    const subscription = await findSubscriptionById(job.subscriptionId);
    if (subscription?.targetKind==='publications_by_oab'&&!oabRequest)
      throw new ConnectorError('unsupported','Identidade OAB ausente na assinatura.');
    if (!subscription || subscription.status !== 'active') {
      if (!await completeJob(job.id, leaseOwner)) {
        throw new ConnectorError('partial', 'A coleta perdeu a posse da tarefa antes de concluir.');
      }
      return { jobId: job.id, status: 'skipped', inserted: 0, duplicates: 0, alerts: 0, detail: 'Assinatura inativa.' };
    }
    const authorized = await subscriptionStillAuthorized(subscription);
    if (!authorized.ok) {
      // Same distinction the scheduler makes: waiting on a confirmation is not a revocation.
      if (!authorized.waiting) await setSubscriptionStatus(subscription.officeId, subscription.id, 'suspended', authorized.reason);
      if (!await completeJob(job.id, leaseOwner)) {
        throw new ConnectorError('partial', 'A coleta perdeu a posse da tarefa antes de concluir.');
      }
      return { jobId: job.id, status: 'skipped', inserted: 0, duplicates: 0, alerts: 0, detail: authorized.reason };
    }
  }

  if (job.operation !== 'listChanges' && job.operation !== 'lookupCase') {
    throw new ConnectorError('unsupported', `Operação ainda não implementada no coletor: ${job.operation}`);
  }
  if (job.operation === 'listChanges' && (!job.windowFrom || !job.windowTo)) {
    throw new ConnectorError('unsupported', 'Coleta incremental exige uma janela.');
  }

  let requestCount = 0;
  const baseTransport = currentTransport();
  const budgetedTransport: Transport = {
    mode: baseTransport.mode,
    async request(inst, path, init) {
      while (true) {
        await retainLease();
        await retainAuthority();
        const budget = await reserveRequestBudget(job.officeId, inst, Date.now());
        if (budget.allowed) break;
        if (requestCount > 0 && budget.reason === 'rate_limit') {
          await new Promise((resolve) => setTimeout(resolve, budget.retryAfterMs + 20));
          await retainLease();
          continue;
        }
        throw new ConnectorError(
          'rate_limited',
          budget.reason === 'daily_budget' ? 'Orçamento diário desta fonte esgotado.' : 'Intervalo mínimo entre requisições não respeitado.',
          Math.ceil(budget.retryAfterMs / 1000),
        );
      }
      requestCount += 1;
      try {
        const response=await baseTransport.request(inst,path,init);
        await retainAuthority();
        return response;
      } catch (error) {
        if (inst.kind==='djen'&&error instanceof ConnectorError&&error.code==='rate_limited')
          throw new ConnectorError(error.code,error.message,Math.max(60,error.retryAfterSeconds??60));
        throw error;
      }
    },
  };

  if (job.operation === 'lookupCase') {
    return runCaseLookup(job, leaseOwner, installation, budgetedTransport, retainLease);
  }
  if (!job.windowFrom || !job.windowTo) {
    throw new ConnectorError('unsupported', 'Coleta incremental exige uma janela.');
  }

  const connector = connectorFor(installation, budgetedTransport);
  if (!connector.listChanges) throw new ConnectorError('unsupported', 'Este conector não oferece consulta incremental.');

  const cnjNumbers = Array.isArray(job.request.cnjNumbers)
    ? (job.request.cnjNumbers as unknown[]).filter((value): value is string => typeof value === 'string')
    : undefined;

  const result: ConnectorResult<NormalizedPublication> = await connector.listChanges(installation, {
    windowFrom: job.windowFrom,
    windowTo: job.windowTo,
    cursor: job.cursor,
    cnjNumbers,
    oab:oabRequest?{oabNumber:oabRequest.oabNumber,uf:oabRequest.uf}:undefined,
    onRawPayload: async (raw) => {
      await retainLease();
      await persistSnapshot({
        officeId: job.officeId,
        installationId: installation.id,
        jobId: job.id,
        operation: job.operation,
        contentType: raw.contentType,
        body: raw.body,
        parserVersion: connector.parserVersion,
        requestSummary: {
          windowFrom: job.windowFrom,
          windowTo: job.windowTo,
        },
        visibility: installation.authKind === 'none' ? 'public' : 'restricted',
        usageConditions: installation.permissions,
      });
    },
  });

  await retainLease();

  if (oabRequest) {
    const outcome=await commitOabCollection(job,leaseOwner,oabRequest,installation,result);
    return {jobId:job.id,status:result.cursor?'retrying':job.recordsRejected+result.coverage.rejected?'quarantined':result.coverage.truncated?'failed':'completed',
      inserted:outcome.inserted,duplicates:outcome.duplicates,alerts:outcome.alerts,
      detail:result.cursor?'Coleta parcial; a próxima página continua no próximo ciclo.':result.coverage.truncated?'Reduza o período da consulta.':'Consulta ao DJEN concluída.'};
  }

  // The originals and the normalized rows commit together; the checkpoint moves only afterwards.
  const outcome = await ingestPublications({
    officeId: job.officeId,
    installation,
    linkId: job.linkId,
    jobId: job.id,
    result,
    historical: job.kind === 'backfill',
    fromCaseMonitoring: job.kind === 'refresh' && Boolean(job.subscriptionId),
  });

  await retainLease();
  if (!await checkpointJob(job.id, leaseOwner, {
    cursor: result.cursor,
    pagesFetched: result.coverage.pagesFetched,
    recordsAccepted: outcome.inserted,
    recordsRejected: result.coverage.rejected,
  })) {
    throw new ConnectorError('partial', 'A coleta perdeu a posse da tarefa antes de salvar o progresso.');
  }

  // A truncated sweep is not finished. Leaving the job queued with its cursor is what makes the
  // next pass resume instead of restarting the window.
  if (result.cursor) {
    if (!await continueJob(job.id, leaseOwner)) {
      throw new ConnectorError('partial', 'A coleta perdeu a posse da tarefa antes de reagendar a continuação.');
    }
    await recordAudit({
      officeId: job.officeId,
      actor: 'worker',
      action: 'judicial.collect',
      subjectKind: 'job',
      subjectId: job.id,
      installationId: installation.id,
      outcome: 'ok',
    });
    return {
      jobId: job.id, status: 'retrying',
      inserted: outcome.inserted, duplicates: outcome.duplicates, alerts: outcome.alerts,
      detail: 'Coleta parcial; a varredura continua a partir do cursor.',
    };
  }

  if (!await completeJob(job.id, leaseOwner)) {
    throw new ConnectorError('partial', 'A coleta perdeu a posse da tarefa antes de concluir.');
  }
  if (job.subscriptionId) {
    // The watermark only advances on a complete, committed window.
    await recordSubscriptionSuccess(job.subscriptionId, job.windowTo, Date.now());
  }

  await recordAudit({
    officeId: job.officeId,
    actor: 'worker',
    action: 'judicial.collect',
    subjectKind: 'job',
    subjectId: job.id,
    installationId: installation.id,
    outcome: 'ok',
  });

  return {
    jobId: job.id,
    status: 'completed',
    inserted: outcome.inserted,
    duplicates: outcome.duplicates,
    alerts: outcome.alerts,
    detail: `${outcome.inserted} nova(s), ${outcome.duplicates} já conhecida(s), ${result.coverage.rejected} rejeitada(s).`,
  };
}

/**
 * Looks one proceeding up and stores its cover and movements. Runs after every gate of `runJob`
 * (installation enabled, query and cache permissions, lease, subscription re-authorization) and
 * through the same budgeted transport.
 *
 * The number comes from the confirmed link the job points at, never from the job's free-form
 * request: a queued row cannot aim the query at a proceeding the office did not confirm.
 */
async function runCaseLookup(
  job: SyncJob,
  leaseOwner: string,
  installation: InstallationRef,
  transport: Transport,
  retainLease: () => Promise<void>,
): Promise<CollectOutcome> {
  if (!job.linkId) throw new ConnectorError('unsupported', 'A consulta de andamentos exige um processo vinculado.');
  const link = await findCaseLink(job.officeId, job.linkId);
  if (!link || link.status !== 'active' || link.confirmation !== 'confirmed') {
    throw new ConnectorError('human_action_required', 'O processo vinculado não está confirmado para consulta.');
  }
  if (link.installationId !== installation.id) {
    throw new ConnectorError('unsupported', 'O processo vinculado pertence a outra fonte.');
  }
  if (!link.cnjNumber) {
    throw new ConnectorError('unsupported', 'Esta fonte consulta por número CNJ; o vínculo tem apenas identidade nativa.');
  }

  const connector = connectorFor(installation, transport);
  if (!connector.lookupCase) throw new ConnectorError('unsupported', 'Este conector não oferece consulta de processo.');

  // A recurring lookup that comes due right after another collection of the same proceeding (a
  // manual "Atualizar", or the first tick after the link was confirmed) would ask the court twice
  // within minutes for the same answer. It ends here without a request; a manual one always runs.
  if (job.subscriptionId) {
    const collectedAt = await caseCollectedAt(job.officeId, installation.id, link.cnjNumber);
    if (collectedAt !== null && Date.now() - collectedAt < RECENT_COLLECTION_MS) {
      if (!await completeJob(job.id, leaseOwner)) {
        throw new ConnectorError('partial', 'A coleta perdeu a posse da tarefa antes de concluir.');
      }
      await recordSubscriptionSuccess(job.subscriptionId, null, Date.now());
      return { jobId: job.id, status: 'skipped', inserted: 0, duplicates: 0, alerts: 0, detail: 'Processo consultado há pouco; nova consulta dispensada.' };
    }
  }

  // Absent on the first collection, which reads the whole history. Later ones ask only from the
  // newest stored movement on, moved back by a deliberate overlap that deduplication makes inert.
  const since = await caseCollectionSince(job.officeId, installation, link.cnjNumber);
  const result = await connector.lookupCase(installation, {
    identity: { cnjNumber: link.cnjNumber, nativeNumber: null, degree: link.degree },
    ...(since ? { since } : {}),
  });

  await retainLease();

  // The originals and the normalized rows commit together; the checkpoint moves only afterwards.
  const outcome = await ingestCase({
    officeId: job.officeId,
    installation,
    linkId: link.id,
    jobId: job.id,
    result,
    since,
  });

  await retainLease();
  if (!await checkpointJob(job.id, leaseOwner, {
    cursor: null,
    pagesFetched: result.coverage.pagesFetched,
    recordsAccepted: outcome.inserted,
    recordsRejected: result.coverage.rejected,
  })) {
    throw new ConnectorError('partial', 'A coleta perdeu a posse da tarefa antes de salvar o progresso.');
  }

  if (!await completeJob(job.id, leaseOwner)) {
    throw new ConnectorError('partial', 'A coleta perdeu a posse da tarefa antes de concluir.');
  }
  if (job.subscriptionId) {
    // The watermark is the newest movement seen, and only advances on a committed collection.
    await recordSubscriptionSuccess(job.subscriptionId, outcome.newestEventAt, Date.now());
  }
  // The court answered for a proceeding it had refused before (a seal lifted, a number that now
  // exists): the recurring lookup that refusal stopped comes back.
  await resumeCaseSubscriptions(job.officeId, link.id, CASE_NOT_AVAILABLE_MESSAGE);

  await recordAudit({
    officeId: job.officeId,
    actor: 'worker',
    action: 'judicial.collect',
    subjectKind: 'job',
    subjectId: job.id,
    installationId: installation.id,
    outcome: 'ok',
  });

  return {
    jobId: job.id,
    status: 'completed',
    inserted: outcome.inserted,
    duplicates: outcome.duplicates,
    alerts: outcome.alerts,
    detail: outcome.historical
      ? `Histórico do processo: ${outcome.inserted} andamento(s) gravado(s), ${result.coverage.rejected} rejeitado(s).`
      : `${outcome.inserted} andamento(s) novo(s), ${outcome.duplicates} já conhecido(s), ${result.coverage.rejected} rejeitado(s).`,
  };
}
