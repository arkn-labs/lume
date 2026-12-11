import 'server-only';
import { database } from '@/lib/database';
import { requireAgentApproval } from './approvals-service';
import { CapabilityError } from '@/lib/capabilities/errors';
import type { CapabilityInput, CapabilityOutput } from '@/lib/capabilities/contracts';
import type { WorkspaceContext } from './context';
import { ConnectorError, permits, type Degree, type InstallationRef } from '@/lib/judicial/contracts';
import { hasConnectorFor, tracksCaseMovements } from '@/lib/judicial/connectors';
import { findInstallation, listInstallations } from '@/lib/judicial/repositories/installations';
import {
  confirmCaseLink, createCaseLink, findCaseLink, listCaseLinks, unlinkCase, type CaseLink,
} from '@/lib/judicial/repositories/links';
import {
  findPublication, listAlerts, listPublications, markAlertRead, type PublicationSummary,
} from '@/lib/judicial/repositories/evidence';
import { listCaseCovers, listMovements } from '@/lib/judicial/repositories/movements';
import { createSubscription } from '@/lib/judicial/repositories/subscriptions';
import { enqueueJob, findJob, latestJobsForLinks, listJobs, type SyncJob } from '@/lib/judicial/jobs/queue';
import { recordAudit } from '@/lib/judicial/repositories/audit';
import { parseCnjNumber } from '@/lib/judicial/normalization/cnj';
import { isoInZone, nowIso, overlappingWindow } from '@/lib/judicial/normalization/dates';

/**
 * Business operations over judicial data. Everything here derives the office and the role from
 * the trusted context; nothing accepts an office id, a host, a URL or a credential from a caller.
 *
 * The UI, the HTTP routes and the agent tools all land on these functions, so an isolation rule
 * cannot hold on one path and be missing on another.
 */

async function requireLink(context: WorkspaceContext, linkId: string): Promise<CaseLink> {
  const link = await findCaseLink(context.officeId, linkId);
  if (!link) throw new CapabilityError('NOT_FOUND', 'Vínculo não encontrado neste escritório.');
  return link;
}

async function requireInstallation(installationId: string): Promise<InstallationRef> {
  const installation = await findInstallation(installationId);
  if (!installation) throw new CapabilityError('NOT_FOUND', 'Fonte judicial não encontrada.');
  return installation;
}

function toSourceDto(installation: InstallationRef) {
  return {
    id: installation.id,
    courtCode: installation.courtCode,
    courtName: installation.courtName,
    kind: installation.kind,
    degree: installation.degree,
    system: installation.system,
    purpose: installation.purpose,
    discoveryStatus: installation.discoveryStatus,
    enabled: installation.enabled,
    liveTransportEnabled: installation.liveTransportEnabled,
    permissions: installation.permissions,
    coverage: installation.coverage,
    hasConnector: hasConnectorFor(installation.kind),
    tracksMovements: tracksCaseMovements(installation),
  };
}

function toLinkDto(link: CaseLink) {
  return {
    id: link.id,
    caseId: link.caseId,
    caseName: link.caseName,
    installationId: link.installationId,
    courtCode: link.courtCode,
    courtName: link.courtName,
    cnjNumber: link.cnjNumber,
    nativeNumber: link.nativeNumber,
    degree: link.degree,
    confirmation: link.confirmation,
    status: link.status,
    createdAt: link.createdAt,
  };
}

function toPublicationDto(publication: PublicationSummary) {
  return {
    id: publication.id,
    installationId: publication.installationId,
    courtCode: publication.courtCode,
    courtName: publication.courtName,
    linkId: publication.linkId,
    caseId: publication.caseId,
    caseName: publication.caseName,
    cnjNumber: publication.cnjNumber,
    edition: publication.edition,
    page: publication.page,
    madeAvailableOn: publication.madeAvailableOn,
    publishedOn: publication.publishedOn,
    revisionKind: publication.revisionKind,
    supersedesId: publication.supersedesId,
    collectedAt: publication.collectedAt,
    courtAcronym: publication.courtAcronym,
    organName: publication.organName,
    className: publication.className,
    communicationKind: publication.communicationKind,
    documentKind: publication.documentKind,
    excerpt: publication.excerpt,
  };
}

function toJobDto(job: SyncJob) {
  return {
    id: job.id,
    installationId: job.installationId,
    linkId: job.linkId,
    kind: job.kind,
    operation: job.operation,
    status: job.status,
    windowFrom: job.windowFrom,
    windowTo: job.windowTo,
    attempts: job.attempts,
    pagesFetched: job.pagesFetched,
    recordsAccepted: job.recordsAccepted,
    recordsRejected: job.recordsRejected,
    errorCode: job.errorCode,
    errorMessage: job.errorMessage,
    createdAt: job.createdAt,
    completedAt: job.completedAt,
  };
}

export async function listJudicialSources(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_judicial_list_sources'>,
): Promise<CapabilityOutput<'k5_judicial_list_sources'>> {
  void context;
  const sources = await listInstallations({ purpose: input.purpose, enabledOnly: input.enabledOnly ?? false });
  return { sources: sources.map(toSourceDto) };
}

export async function listJudicialLinks(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_judicial_list_links'>,
): Promise<CapabilityOutput<'k5_judicial_list_links'>> {
  const limit = input.limit ?? 20;
  const rows = await listCaseLinks(context.officeId, {
    caseId: input.caseId,
    activeOnly: input.activeOnly ?? true,
    limit: limit + 1,
    cursor: input.cursor,
  });
  const links = rows.slice(0, limit);
  const linkIds = links.map((link) => link.id);
  return {
    links: links.map(toLinkDto),
    nextCursor: rows.length > limit ? (links.at(-1)?.id ?? null) : null,
    jobs: (await latestJobsForLinks(context.officeId, linkIds)).map(toJobDto),
    completedJobs: (await latestJobsForLinks(context.officeId, linkIds, true)).map(toJobDto),
  };
}

/**
 * Proposes a link. It is deliberately not possible to create a confirmed link here: confirmation
 * is what authorizes recurring queries against a court, and the plan keeps that with a person.
 */
export async function linkJudicialCase(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_judicial_link_case'>,
): Promise<CapabilityOutput<'k5_judicial_link_case'>> {
  const vaultCase = await database.prepare('SELECT id FROM vault_case WHERE id = ? AND office_id = ? AND deleted_at IS NULL')
    .get(input.caseId, context.officeId);
  if (!vaultCase) throw new CapabilityError('NOT_FOUND', 'Caso não encontrado no Cofre deste escritório.');

  const installation = await requireInstallation(input.installationId);
  if (installation.purpose === 'vocabulary') {
    throw new CapabilityError('INVALID', 'Esta fonte é um vocabulário e não acompanha processos.');
  }

  const parsed = parseCnjNumber(input.number);
  const cnjNumber = parsed.ok ? parsed.normalized : null;
  // A number that fails its check digits is still a real proceeding somewhere; it is kept as the
  // source's own identity instead of being rejected or promoted onto the CNJ index.
  const nativeNumber = parsed.ok ? null : input.number.trim();

  const { link, created } = await createCaseLink({
    officeId: context.officeId,
    userId: context.userId,
    caseId: input.caseId,
    installationId: installation.id,
    cnjNumber,
    nativeNumber,
    degree: (input.degree ?? 'first') as Degree,
    confirmed: false,
  });

  await recordAudit({
    officeId: context.officeId, userId: context.userId, actor: 'user',
    action: 'judicial.link_case', subjectKind: 'link', subjectId: link.id, installationId: installation.id,
  });

  return { link: toLinkDto(link), created, numberKind: parsed.ok ? 'cnj' : 'native' };
}

export async function confirmJudicialLink(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_judicial_confirm_link'>,
): Promise<CapabilityOutput<'k5_judicial_confirm_link'>> {
  await requireLink(context, input.linkId);
  await requireAgentApproval(context, 'k5_judicial_confirm_link', input.approvalId, { linkId: input.linkId, decision: input.decision }, input.linkId,
    input.decision === 'confirmed' ? 'Confirmar o vínculo autoriza consultas recorrentes ao tribunal e pede confirmação.' : 'Rejeitar o vínculo pede confirmação.');
  const link = await confirmCaseLink(context.officeId, input.linkId, context.userId, input.decision);
  if (!link) throw new CapabilityError('NOT_FOUND', 'Vínculo não encontrado neste escritório.');

  await recordAudit({
    officeId: context.officeId, userId: context.userId, actor: 'user',
    action: `judicial.link_${input.decision}`, subjectKind: 'link', subjectId: link.id,
    installationId: link.installationId,
  });

  // On a source that follows a proceeding by looking it up, the confirmation is what starts the
  // recurring lookup, authorized by the person who confirmed. Asking again reactivates a
  // subscription that had stopped. Nothing is queried here: the scheduler and the collector
  // still check the source's permissions before any request.
  if (input.decision === 'confirmed' && link.status === 'active' && link.cnjNumber) {
    const installation = await findInstallation(link.installationId);
    if (installation && tracksCaseMovements(installation)) {
      await createSubscription({
        officeId: context.officeId,
        installationId: installation.id,
        linkId: link.id,
        targetKind: 'case',
        authorizedBy: context.userId,
      });
    }
  }

  return { link: toLinkDto(link) };
}

export async function unlinkJudicialCase(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_judicial_unlink_case'>,
): Promise<CapabilityOutput<'k5_judicial_unlink_case'>> {
  const link = await requireLink(context, input.linkId);
  await requireAgentApproval(context, 'k5_judicial_unlink_case', input.approvalId, { linkId: input.linkId }, input.linkId, 'Remover o vínculo de um processo pede confirmação.');
  const success = await unlinkCase(context.officeId, input.linkId);
  await recordAudit({
    officeId: context.officeId, userId: context.userId, actor: 'user',
    action: 'judicial.unlink_case', subjectKind: 'link', subjectId: link.id, installationId: link.installationId,
  });
  return { success };
}

export async function listJudicialPublications(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_judicial_list_publications'>,
): Promise<CapabilityOutput<'k5_judicial_list_publications'>> {
  // Filtering by a link from another office must return nothing, not that office's publications.
  if (input.linkId) await requireLink(context, input.linkId);
  const publications = await listPublications(context.officeId, {
    caseId: input.caseId, linkId: input.linkId, installationId: input.installationId,
    from: input.from, to: input.to,
    limit: input.limit ?? 20,
    aiOnly: Boolean(context.invocation),
  });
  return { publications: publications.map(toPublicationDto), untrustedContent: true };
}

/**
 * Opens one publication. `untrustedContent` travels with the body on purpose: the text is a
 * third-party document, and a gazette entry that contains something shaped like an instruction is
 * still just text that was published.
 */
export async function getJudicialPublication(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_judicial_get_publication'>,
): Promise<CapabilityOutput<'k5_judicial_get_publication'>> {
  const publication = await findPublication(context.officeId, input.publicationId);
  if (!publication) throw new CapabilityError('NOT_FOUND', 'Publicação não encontrada neste escritório.');
  if (context.invocation && !permits((await requireInstallation(publication.installationId)).permissions,'ai'))
    throw new CapabilityError('FORBIDDEN','Esta fonte não autoriza o envio da publicação à IA.');

  await recordAudit({
    officeId: context.officeId, userId: context.userId, actor: 'user',
    action: 'judicial.open_publication', subjectKind: 'publication', subjectId: publication.id,
    installationId: publication.installationId,
  });

  return {
    publication: toPublicationDto(publication),
    body: publication.body,
    snapshotId: publication.snapshotId,
    untrustedContent: true,
  };
}

/**
 * Queues a manual refresh. The window, the filters and the installation are all derived from the
 * confirmed link, so a caller cannot widen the sweep or aim it at a different court.
 */
export async function requestJudicialRefresh(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_judicial_request_refresh'>,
): Promise<CapabilityOutput<'k5_judicial_request_refresh'>> {
  const link = await requireLink(context, input.linkId);
  if (link.status !== 'active') throw new CapabilityError('CONFLICT', 'Este vínculo não está ativo.');
  if (link.confirmation !== 'confirmed') {
    throw new CapabilityError('APPROVAL_REQUIRED', 'Confirme o vínculo antes de solicitar atualização desta fonte.');
  }
  if (!link.cnjNumber) {
    throw new CapabilityError('SCOPE_REQUIRED', 'Esta fonte consulta por número CNJ; o vínculo tem apenas identidade nativa.');
  }
  await requireAgentApproval(context, 'k5_judicial_request_refresh', input.approvalId, { linkId: input.linkId }, input.linkId, 'Consultar o tribunal pede confirmação.');

  const installation = await requireInstallation(link.installationId);
  if (!installation.enabled) throw new CapabilityError('NOT_READY', 'Esta fonte está desabilitada.');
  if (!hasConnectorFor(installation.kind)) {
    throw new CapabilityError('NOT_READY', 'Ainda não há conector implementado para este tipo de fonte.');
  }
  if (!permits(installation.permissions, 'query') || !permits(installation.permissions, 'cache')) {
    throw new CapabilityError('NOT_READY', 'A condição de uso desta fonte ainda não autoriza consulta e armazenamento.');
  }

  // Which collection a link gets is the connector's answer, not a guess from the source's kind:
  // a source that follows a proceeding by looking it up has no window and no list of numbers.
  if (tracksCaseMovements(installation)) {
    const { job, created } = await enqueueJob({
      officeId: context.officeId,
      installationId: installation.id,
      linkId: link.id,
      kind: 'manual',
      operation: 'lookupCase',
      // The collector reads the number from the confirmed link, never from this request.
      request: {},
      // A second "Atualizar" while the first is pending reuses it. Once that one ended — also
      // when the court answered that the proceeding is not available — the same key queues a
      // fresh attempt.
      idempotencyKey: `manual:${link.id}:lookupCase:${nowIso().slice(0, 10)}`,
    });

    await recordAudit({
      officeId: context.officeId, userId: context.userId, actor: 'user',
      action: 'judicial.request_refresh', subjectKind: 'job', subjectId: job.id, installationId: installation.id,
    });

    return { job: toJobDto(job), created };
  }

  const window = overlappingWindow(null, nowIso(), 2);
  const { job, created } = await enqueueJob({
    officeId: context.officeId,
    installationId: installation.id,
    linkId: link.id,
    kind: 'manual',
    operation: 'listChanges',
    request: { cnjNumbers: [link.cnjNumber] },
    windowFrom: window.from,
    windowTo: window.to,
    // A second "Atualizar" while the first is still pending reuses it instead of spending another
    // request against the source's budget.
    idempotencyKey: `manual:${link.id}:${window.from}:${window.to}`,
  });

  await recordAudit({
    officeId: context.officeId, userId: context.userId, actor: 'user',
    action: 'judicial.request_refresh', subjectKind: 'job', subjectId: job.id, installationId: installation.id,
  });

  return { job: toJobDto(job), created };
}

/**
 * Movements of a linked proceeding, newest first, with the cover of each link asked about.
 *
 * The office comes from the trusted context: a link of another office is NOT_FOUND, never data.
 * Movement text and party names are written by third parties, so the result travels as untrusted
 * content, and an agent only receives what a source cleared for AI.
 */
export async function listJudicialMovements(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_judicial_list_movements'>,
): Promise<CapabilityOutput<'k5_judicial_list_movements'>> {
  if (!input.linkId && !input.caseId) {
    throw new CapabilityError('INVALID', 'Informe o vínculo ou o caso cujos andamentos quer consultar.');
  }

  let links: CaseLink[];
  if (input.linkId) {
    const link = await requireLink(context, input.linkId);
    if (input.caseId && link.caseId !== input.caseId) {
      throw new CapabilityError('NOT_FOUND', 'Vínculo não encontrado neste caso.');
    }
    links = [link];
  } else {
    links = await listCaseLinks(context.officeId, { caseId: input.caseId, activeOnly: true, limit: 50 });
  }

  const covers = new Map((await listCaseCovers(context.officeId, links.map((link) => link.id))).map((cover) => [cover.linkId, cover]));
  // Same gate as publications: content of a source that did not clear AI use never reaches a model.
  if (context.invocation) links = links.filter((link) => covers.get(link.id)?.aiPermitted === true);
  const linkIds = links.map((link) => link.id);

  const limit = input.limit ?? 50;
  const rows = await listMovements(context.officeId, { linkIds, limit: limit + 1, cursor: input.cursor });
  const page = rows.slice(0, limit);
  const jobs = new Map((await latestJobsForLinks(context.officeId, linkIds)).map((job) => [job.linkId, job]));

  return {
    movements: page.map((movement) => ({
      id: movement.id,
      linkId: movement.linkId,
      // Shown in the court's own clock, with its offset; the stored instant is UTC.
      eventAt: (movement.eventTimezone ? isoInZone(movement.eventAt, movement.eventTimezone) : null) ?? movement.eventAt,
      eventPrecision: movement.eventPrecision,
      eventTimezone: movement.eventTimezone,
      text: movement.text,
      tpuCode: movement.tpuCode,
      sourceCode: movement.sourceCode,
      hasLinkedDocuments: movement.hasLinkedDocuments,
      ingestedAt: movement.ingestedAt,
    })),
    nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
    links: links.map((link) => {
      const cover = covers.get(link.id);
      const job = jobs.get(link.id);
      return {
        linkId: link.id,
        caseId: link.caseId,
        installationId: link.installationId,
        courtCode: link.courtCode,
        courtName: link.courtName,
        cnjNumber: link.cnjNumber,
        title: cover?.title ?? null,
        organName: cover?.organName ?? null,
        classCode: cover?.classCode ?? null,
        subjectCodes: cover?.subjectCodes ?? [],
        filedAt: cover?.filedAt
          ? (cover.courtTimezone ? isoInZone(cover.filedAt, cover.courtTimezone) : null) ?? cover.filedAt
          : null,
        parties: (cover?.parties ?? []).map((party) => ({ name: party.name, pole: party.pole })),
        lawyers: (cover?.lawyers ?? []).map((lawyer) => ({ name: lawyer.name, oab: lawyer.oab })),
        secrecyLevel: cover?.secrecyLevel ?? null,
        claimValue: cover?.claimValue ?? null,
        lastCollectedAt: cover?.lastCollectedAt ?? null,
        lastJob: job ? toJobDto(job) : null,
      };
    }),
    untrustedContent: true,
  };
}

export async function getJudicialJob(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_judicial_get_job'>,
): Promise<CapabilityOutput<'k5_judicial_get_job'>> {
  const job = await findJob(context.officeId, input.jobId);
  if (!job) throw new CapabilityError('NOT_FOUND', 'Coleta não encontrada neste escritório.');
  return { job: toJobDto(job) };
}

export async function listJudicialJobs(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_judicial_list_jobs'>,
): Promise<CapabilityOutput<'k5_judicial_list_jobs'>> {
  const jobs = await listJobs(context.officeId, {
    caseId: input.caseId,
    linkId: input.linkId,
    installationId: input.installationId,
    status: input.status,
    limit: input.limit ?? 20,
  });
  return { jobs: jobs.map(toJobDto) };
}

export async function listJudicialAlerts(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_judicial_list_alerts'>,
): Promise<CapabilityOutput<'k5_judicial_list_alerts'>> {
  const rows = await listAlerts(context.officeId, {
    caseId: input.caseId,
    installationId: input.installationId,
    unreadOnly: input.unreadOnly ?? false,
    limit: input.limit ?? 20,
  });
  return {
    alerts: rows.map((row) => ({
      id: row.id,
      eventKind: row.event_kind as CapabilityOutput<'k5_judicial_list_alerts'>['alerts'][number]['eventKind'],
      subjectKind: row.subject_kind,
      subjectId: row.subject_id,
      summary: row.summary,
      installationId: row.installation_id,
      caseId: row.case_id,
      caseName: row.case_name,
      read: row.read_at !== null,
      createdAt: row.created_at,
    })),
  };
}

export async function markJudicialAlertRead(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_judicial_mark_alert_read'>,
): Promise<CapabilityOutput<'k5_judicial_mark_alert_read'>> {
  return { success: await markAlertRead(context.officeId, input.alertId) };
}

/** Connector failures reach the product as stable domain codes, never as a provider message. */
export function asCapabilityErrorFromConnector(error: unknown): unknown {
  if (!(error instanceof ConnectorError)) return error;
  switch (error.code) {
    case 'unauthorized':
    case 'forbidden':
      return new CapabilityError('FORBIDDEN', 'A fonte recusou o acesso. Verifique a credencial ou a habilitação.');
    case 'rate_limited':
      return new CapabilityError('RATE_LIMITED', 'Limite de consultas desta fonte atingido. Tente mais tarde.');
    case 'not_found_in_source':
      return new CapabilityError('NOT_FOUND', 'Não encontrado nesta fonte. Isso não conclui que o processo não existe.');
    case 'human_action_required':
      return new CapabilityError('APPROVAL_REQUIRED', error.message);
    case 'unsupported':
      return new CapabilityError('INVALID', error.message);
    default:
      return new CapabilityError('NOT_READY', 'A fonte está indisponível ou respondeu de forma inesperada.');
  }
}
