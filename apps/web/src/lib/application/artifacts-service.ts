import 'server-only';
import { artifactPolicy, assertPolicyAccess, exposeContent, personPolicy, type ContentPolicy } from '@/lib/content-policy';
import { consumedArtifactResult, createPrivateDocument, updatePrivateDocument, updatePrivateDocumentExportOptions, deletePrivateDocument } from '@/lib/documents/service';
import { database } from '@/lib/database';
import { applyEdits, editFailureMessage } from '@/lib/artifact-edits';
import { reviewArtifactCitations } from '@/lib/citations/artifact-review';
import { DRAFTING_FAILED, ownedArtifact, publicArtifact, type ArtifactRow } from '@/lib/ai-store';
import { runInBackground } from '@/lib/background-work';
import { CapabilityError } from '@/lib/capabilities/errors';
import { caseArtifacts } from '@/lib/case-artifacts';
import type { CapabilityInput, CapabilityOutput } from '@/lib/capabilities/contracts';
import type { WorkspaceContext } from './context';
import { reviewIssue } from '@/lib/document-human-review-contract';
import { settleSentReplies } from '@/lib/document-human-review';
import { draftDocument, reviseDocument } from '@/lib/documents/conversation-drafting';
import { captureOperationalError } from '@/lib/observability/report';
import { z } from 'zod';

const owner = (context: WorkspaceContext) => ({ officeId: context.officeId, userId: context.userId });


async function requireArtifact(context: WorkspaceContext, artifactId: string): Promise<ArtifactRow> {
  const artifact = await ownedArtifact(database, owner(context), artifactId);
  if (!artifact) throw new CapabilityError('NOT_FOUND', 'Documento não encontrado.');
  // ownedArtifact already checked the policy for context.officeId; a case scope reads from its home office.
  const home = context.caseScope?.homeOfficeId;
  if (home && home !== context.officeId) await assertPolicyAccess(context.userId, await artifactPolicy(context, artifactId));
  return artifact;
}

/** Pages are HTML: the drafting model and the Word and PDF exports read Markdown. */
export function requireText(artifact: ArtifactRow, action: string) {
  if (artifact.kind === 'page') throw new CapabilityError('INVALID', `Esta é uma página HTML; não dá para ${action}. Altere com k5_artifacts_edit.`);
  return artifact;
}

/** The stored references keep source ids and quotes; the agent gets the text and the open issues. */
function view(row: ArtifactRow): CapabilityOutput<'k5_artifacts_get'>['artifact'] {
  const artifact = publicArtifact(row);
  const issues = z.array(reviewIssue).parse(artifact.validationIssues);
  return { id: artifact.id, title: artifact.title, content: artifact.content, version: artifact.version, status: artifact.status, validationIssues: issues,
    drafting: artifact.drafting, draftingError: artifact.draftingError, kind: row.kind,
    includeOfficeHeader: artifact.includeOfficeHeader, includeOfficeTemplate: artifact.includeOfficeTemplate };
}

export async function getArtifact(context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_get'>): Promise<CapabilityOutput<'k5_artifacts_get'>> {
  return { artifact: view(await requireArtifact(context, input.artifactId)) };
}

export const deleteArtifact = (context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_delete'>) => deletePrivateDocument(context, input);

export async function saveArtifact(context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_update'>): Promise<CapabilityOutput<'k5_artifacts_update'>> {
  const replay = await consumedArtifactResult(context, input.approvalId, 'k5_artifacts_update', { artifactId: input.artifactId, title: input.title, content: input.content, version: input.version, validationIssues: input.validationIssues });
  if (replay) return exposeContent({ artifact: view(replay) }, [await artifactPolicy(context, replay.id, database, replay.version)]);
  const updated = await updatePrivateDocument(context, { id: input.artifactId, title: input.title, content: input.content, version: input.version,
    issues: input.validationIssues,
    approval: { id: input.approvalId, name: 'k5_artifacts_update', input: { artifactId: input.artifactId, title: input.title, content: input.content, version: input.version, validationIssues: input.validationIssues } } });
  if (!updated) throw new CapabilityError('CONFLICT', 'O documento mudou desde a leitura. Leia a versão atual antes de salvar.');
  if (context.invocation) await settleSentReplies(context, updated.id, updated.version);
  return { artifact: view(updated), ...await checkAgentWrite(context, updated) };
}

/**
 * The agent writes freely; the lawyer reviews what it delivers. After each write by the agent, its
 * citations are checked against what the conversation consulted, and the result rides back to the
 * agent so it can tell the person what to review.
 */
async function checkAgentWrite(context: WorkspaceContext, row: ArtifactRow) {
  if (!context.invocation || row.kind === 'page') return {};
  return { citations: await reviewArtifactCitations(context, row, { conversationId: context.conversationId, signal: context.signal }) };
}

type SummaryRow = { id: string; title: string; version: number; kind: 'draft' | 'chronology' | 'document' | 'page'; updatedAt: string; conversationId: string | null };
const summaryColumns = 'id, title, version, kind, updated_at AS "updatedAt", conversation_id AS "conversationId"';

/**
 * A document written in the conversation. It starts as the agent's, so the agent may keep refining it.
 * A blank one is the person's "Novo documento"; with a case, it belongs to that case of the session's
 * office the same way the agent's documents do, through a case guard on its content policy.
 */
export async function createArtifact(context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_create'>): Promise<CapabilityOutput<'k5_artifacts_create'>> {
  if (input.blank && context.invocation) throw new CapabilityError('INVALID', 'Um documento em branco só é criado pela pessoa, no Cofre.');
  const sources = input.caseId ? [await caseSource(context, input.caseId)] : undefined;
  const created = await createPrivateDocument(context, { title: input.title, content: input.content ?? '', sources, issues: input.validationIssues,
    includeOfficeHeader: input.includeOfficeHeader, includeOfficeTemplate: input.includeOfficeTemplate });
  return { artifact: view(created), ...await checkAgentWrite(context, created) };
}

async function caseSource(context: WorkspaceContext, caseId: string): Promise<ContentPolicy> {
  const found = await database.prepare('SELECT 1 FROM vault_case WHERE id=? AND office_id=? AND deleted_at IS NULL')
    .get(caseId, context.caseScope?.homeOfficeId ?? context.officeId);
  if (!found) throw new CapabilityError('NOT_FOUND', 'Caso não encontrado.');
  // The guard keeps the document out of reach once the person loses the case; createPrivateDocument checks it now.
  return { ...personPolicy('', ''), guards: [{ kind: 'case', id: caseId }] };
}

/** A page the agent wrote whole: HTML shown in an isolated frame, so its citations are not checked. */
export async function createPage(context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_page'>): Promise<CapabilityOutput<'k5_artifacts_page'>> {
  return { artifact: view(await createPrivateDocument(context, { title: input.title, content: input.html, kind: 'page' })) };
}

/**
 * The agent's document: it says what to write, and the drafting model writes it. Writing a whole
 * petition takes minutes, longer than a chat turn may run, so the document is created empty and
 * marked as drafting, and the drafting model fills it outside the turn as its next version.
 */
export async function draftArtifact(context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_draft'>): Promise<CapabilityOutput<'k5_artifacts_draft'>> {
  const created = await createPrivateDocument(context, {
    title: input.title, content: '', issues: input.validationIssues,
    includeOfficeHeader: input.includeOfficeHeader, includeOfficeTemplate: input.includeOfficeTemplate,
  });
  await database.prepare("UPDATE ai_artifact SET drafting='running', drafting_error=NULL, drafting_started_at=CURRENT_TIMESTAMP WHERE id=? AND office_id=? AND user_id=?")
    .run(created.id, created.office_id, context.userId);
  // The turn's signal and transaction end with the turn; the drafting outlives both.
  const job: WorkspaceContext = { ...context, signal: undefined, contentTransaction: undefined };
  runInBackground('artifacts.draft', () => fillDraft(job, created, input));
  return { artifact: { ...view(created), drafting: 'running', draftingError: null } };
}

async function fillDraft(context: WorkspaceContext, created: ArtifactRow, input: CapabilityInput<'k5_artifacts_draft'>) {
  const settle = (state: 'failed' | null, error: string | null = null) => database.prepare('UPDATE ai_artifact SET drafting=?, drafting_error=? WHERE id=? AND office_id=? AND user_id=?')
    .run(state, error, created.id, created.office_id, context.userId);
  try {
    const draft = await draftDocument(context, {
      title: input.title,
      instructions: input.instructions,
      material: input.material,
      referenceDocumentIds: input.referenceDocumentIds,
      modelRef: input.modelRef,
    });
    const updated = await updatePrivateDocument(context, { id: created.id, title: input.title, content: draft.content, version: created.version,
      issues: [...input.validationIssues ?? [], ...draft.issues] });
    // Someone changed or deleted the empty document meanwhile; their version stays.
    if (!updated) { await settle('failed', 'O documento mudou enquanto era redigido. Peça à Justisia para redigir de novo.'); return; }
    await settle(null);
    await checkAgentWrite(context, updated).catch(error => captureOperationalError(error, 'artifacts.draft.citations'));
  } catch (error) {
    captureOperationalError(error, 'artifacts.draft', { stage: 'background' });
    await settle('failed', error instanceof CapabilityError ? error.message : DRAFTING_FAILED);
  }
}

/**
 * The agent's change to a document: the drafting model turns the request into exact edits, which
 * then follow k5_artifacts_edit, including the confirmation for a document that is not the agent's.
 */
export async function reviseArtifact(context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_revise'>): Promise<CapabilityOutput<'k5_artifacts_revise'>> {
  const current = requireText(await requireArtifact(context, input.artifactId), 'pedir ao redator');
  if (current.version !== input.version) throw new CapabilityError('CONFLICT', 'O documento mudou desde a leitura. Leia a versão atual antes de alterar.');
  const revision = await reviseDocument(context, {
    title: current.title,
    instructions: input.instructions,
    material: input.material,
    content: current.content,
    referenceDocumentIds: input.referenceDocumentIds,
    modelRef: input.modelRef,
  });
  const issues = [...input.validationIssues ?? [], ...revision.issues];
  return editArtifact(context, { artifactId: input.artifactId, version: input.version, edits: revision.edits, title: revision.title,
    validationIssues: issues.length ? issues : undefined, idempotencyKey: input.idempotencyKey });
}

/**
 * Targeted edits. The agent refines its own document from this conversation without asking; any
 * other document is the person's work, and changing it goes through the Confirmar button.
 */
export async function editArtifact(context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_edit'>): Promise<CapabilityOutput<'k5_artifacts_edit'>> {
  const replay = await consumedArtifactResult(context, input.approvalId, 'k5_artifacts_edit', { artifactId: input.artifactId, version: input.version, edits: input.edits, title: input.title, validationIssues: input.validationIssues });
  if (replay) return exposeContent({ artifact: view(replay) }, [await artifactPolicy(context, replay.id, database, replay.version)]);
  const current = await requireArtifact(context, input.artifactId);
  const own = current.created_by_agent && !!current.conversation_id && current.conversation_id === context.conversationId;
  const applied = current.version === input.version ? applyEdits(current.content, input.edits) : { content: '' };
  if ('failure' in applied) throw new CapabilityError('INVALID', editFailureMessage(applied.failure));
  const updated = await updatePrivateDocument(context, { id: input.artifactId, title: input.title ?? current.title, content: applied.content, version: input.version,
    issues: input.validationIssues,
    ...(!own || input.approvalId ? { approval: { id: input.approvalId, name: 'k5_artifacts_edit' as const,
      input: { artifactId: input.artifactId, version: input.version, edits: input.edits, title: input.title, validationIssues: input.validationIssues } } } : {}) });
  if (!updated) throw new CapabilityError('CONFLICT', 'O documento mudou durante a edição. Leia a versão atual antes de editar.');
  if (context.invocation) await settleSentReplies(context, updated.id, updated.version);
  return { artifact: view(updated), ...await checkAgentWrite(context, updated) };
}

/** This conversation's documents first, then the person's most recent ones. */
type Relation = NonNullable<CapabilityOutput<'k5_artifacts_list'>['artifacts'][number]['relation']>;

/**
 * Within the turn's context (listingScope): the open document, this conversation's, then those tied
 * to the case or derived from the selected sources, through their content policy or a Cofre copy.
 * Never by title. Without a context, or with `everywhere`, the person's most recent ones follow.
 */
export async function listArtifacts(context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_list'>): Promise<CapabilityOutput<'k5_artifacts_list'>> {
  const scope = input.everywhere ? undefined : context.listingScope;
  const scoped = Boolean(scope && (scope.artifactId || scope.caseId || scope.documentIds.length));
  const caseIds = scope?.caseId ? (await caseArtifacts(owner(context), scope.caseId)).filter(item => item.place === 'private').map(item => item.id) : [];
  const scopeFilter = `id=? OR (conversation_id IS NOT NULL AND conversation_id=?) OR id=ANY(?::text[]) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(a.content_policy->'guards') g WHERE g->>'kind'='document' AND g->>'id'=ANY(?::text[]))`;
  const scopeParams = [scope?.artifactId ?? '', context.conversationId ?? '', caseIds, scope?.documentIds ?? []];
  const limit = input.limit ?? 10;
  let offset = input.offset ?? 0;
  let nextOffset: number | null = null;
  const visible: Array<SummaryRow & { relation: Relation }> = [];
  const policies: ContentPolicy[] = [];
  while (nextOffset === null) {
    const batch = await database.prepare(`SELECT ${summaryColumns} FROM ai_artifact a WHERE office_id=? AND user_id=?
      AND position(lower(?) in lower(title))>0 ${scoped ? `AND (${scopeFilter})` : ''}
      ORDER BY CASE WHEN id=? THEN 0 WHEN conversation_id=? THEN 1 WHEN id=ANY(?::text[]) THEN 2 ELSE 3 END,
      updated_at DESC,id DESC LIMIT 100 OFFSET ?`).all<SummaryRow>(
        context.officeId, context.userId, input.query ?? '', ...(scoped ? scopeParams : []),
        scope?.artifactId ?? '', context.conversationId ?? '', caseIds, offset);
    for (const row of batch) {
      offset++;
      try {
        const policy = await artifactPolicy(context, row.id, database, row.version);
        await assertPolicyAccess(context.userId, policy);
        if (visible.length === limit) { nextOffset = offset - 1; break; }
        const relation: Relation = row.id === scope?.artifactId ? 'open' : row.conversationId && row.conversationId === context.conversationId ? 'conversation' : caseIds.includes(row.id) ? 'case' : scoped ? 'source' : 'recent';
        visible.push({ ...row, relation }); policies.push(policy);
      } catch (error) { if (!(error instanceof CapabilityError && error.code === 'NOT_FOUND')) throw error; }
    }
    if (batch.length < 100) break;
  }
  const outside = scoped ? Number((await database.prepare(`SELECT count(*) AS n FROM ai_artifact a WHERE office_id=? AND user_id=? AND NOT (${scopeFilter})`)
    .get<{ n: string }>(context.officeId, context.userId, ...scopeParams))?.n ?? 0) : 0;
  return exposeContent({
    artifacts: visible.map(({ conversationId, ...row }) => ({ ...row, inThisConversation: !!conversationId && conversationId === context.conversationId })),
    nextOffset,
    ...(context.listingScope ? { context: scoped ? 'context' as const : 'all' as const } : {}),
    ...(scoped ? { outsideContext: outside } : {}),
  }, policies);
}

export async function listArtifactVersions(context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_list_versions'>): Promise<CapabilityOutput<'k5_artifacts_list_versions'>> {
  if (!await database.prepare('SELECT 1 FROM ai_artifact WHERE id=? AND office_id=? AND user_id=?')
    .get(input.artifactId, context.caseScope?.homeOfficeId ?? context.officeId, context.userId))
    throw new CapabilityError('NOT_FOUND', 'Documento não encontrado.');
  const rows = await database.prepare(
    'SELECT version, title, created_at AS createdAt FROM ai_artifact_version WHERE artifact_id=? AND user_id=? ORDER BY version DESC'
  ).all(input.artifactId, context.userId) as Array<{ version: number; title: string; createdAt: string }>;

  const visible = [];
  const policies: ContentPolicy[] = [];
  for (const row of rows) {
    try { const policy = await artifactPolicy(context, input.artifactId, database, row.version); await assertPolicyAccess(context.userId, policy); visible.push(row); policies.push(policy); }
    catch (error) { if (!(error instanceof CapabilityError && error.code === 'NOT_FOUND')) throw error; }
  }
  return exposeContent({ versions: visible }, policies);
}

export async function restoreArtifactVersion(context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_restore_version'>): Promise<CapabilityOutput<'k5_artifacts_restore_version'>> {
  const current = await requireArtifact(context, input.artifactId);

  const historical = await database.prepare(
    'SELECT title, content FROM ai_artifact_version WHERE artifact_id=? AND version=? AND user_id=?'
  ).get(input.artifactId, input.version, context.userId) as { title: string; content: string } | undefined;

  if (!historical) throw new CapabilityError('NOT_FOUND', 'Versão histórica não encontrada.');

  const updated = await updatePrivateDocument(context, { id: input.artifactId, title: historical.title, content: historical.content, version: current.version, restoreVersion: input.version });
  if (!updated) throw new CapabilityError('CONFLICT', 'Conflito de versão ao restaurar.');

  return { artifact: view(updated) };
}

export async function setArtifactExportOptions(context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_set_export_options'>): Promise<CapabilityOutput<'k5_artifacts_set_export_options'>> {
  const updated = await updatePrivateDocumentExportOptions(context, {
    artifactId: input.artifactId,
    includeOfficeHeader: input.includeOfficeHeader,
    includeOfficeTemplate: input.includeOfficeTemplate,
  });
  return { artifact: view(updated) };
}

export async function exportArtifactDocx(context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_export_docx'>): Promise<CapabilityOutput<'k5_artifacts_export_docx'>> {
  const artifact = requireText(await requireArtifact(context, input.artifactId), 'exportar em Word');
  const includeOfficeTemplate = input.includeOfficeTemplate ?? (artifact.include_office_template ?? true);
  return {
    downloadUrl: `/api/artifacts/${encodeURIComponent(artifact.id)}/export${includeOfficeTemplate ? '' : '?officeTemplate=false'}`,
    fileName: `${artifact.title || 'documento'}.docx`,
  };
}

export async function exportArtifactPdf(context: WorkspaceContext, input: CapabilityInput<'k5_artifacts_export_pdf'>): Promise<CapabilityOutput<'k5_artifacts_export_pdf'>> {
  const artifact = requireText(await requireArtifact(context, input.artifactId), 'exportar em PDF');
  if (artifact.version !== input.version) throw new CapabilityError('CONFLICT', 'O documento mudou. Leia a versão atual antes de exportar.');
  const includeOfficeHeader = input.includeOfficeHeader ?? Boolean(artifact.include_office_header);
  return {
    downloadUrl: `/api/artifacts/${encodeURIComponent(artifact.id)}/export?format=pdf&engine=pdfcn&version=${artifact.version}&officeHeader=${includeOfficeHeader}`,
    fileName: `${artifact.title || 'documento'}.pdf`,
    version: artifact.version,
  };
}
