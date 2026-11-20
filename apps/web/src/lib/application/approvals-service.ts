import 'server-only';
import { randomUUID } from 'node:crypto';
import { database, type Transaction } from '@/lib/database';
import { CapabilityError } from '@/lib/capabilities/errors';
import { recordAuditLater } from '@/lib/office-audit/record';
import type { WorkspaceContext } from './context';
import { agentNeedsApproval, executorApprovedEffects } from './agent-authority';

export type ApprovalRow = {
  id: string;
  office_id: string;
  user_id: string;
  capability_name: string;
  normalized_input: string;
  target_resource_id: string | null;
  target_version: number | null;
  status: 'pending' | 'approved' | 'rejected' | 'consumed';
  expires_at: number;
  created_at: string;
  consumed_at: string | null;
  origin_context?: Partial<WorkspaceContext> | null;
  content_result?: unknown;
  content_policy?: unknown;
  chat_result?: string | null;
  calendar_share_payload?: { title: string; notes: string; location: string; connectionId: string; generation: number; event: import("@/lib/google/calendar/model").EventRow } | null;
};

export type ApprovalDto = {
  id: string; capabilityName: string; targetResourceId: string | null;
  status: ApprovalRow['status']; expiresAt: string; createdAt: string;
  /** The person's own conversation that proposed it, so Início can open it in the panel. */
  conversationId: string | null;
};

/** Public shape for HTTP responses: no tenant ids, no stored input. */
export function publicApproval(row: ApprovalRow): ApprovalDto {
  return {
    id: row.id, capabilityName: row.capability_name, targetResourceId: row.target_resource_id,
    status: row.status, expiresAt: new Date(row.expires_at).toISOString(), createdAt: row.created_at,
    conversationId: typeof row.origin_context?.conversationId === 'string' ? row.origin_context.conversationId : null,
  };
}

const statusLabel = { approved: 'aprovada', rejected: 'rejeitada', consumed: 'utilizada', pending: 'pendente' } as const;

function canonicalizeApprovalValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(canonicalizeApprovalValue);
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(entries.map(([key, item]) => [key, canonicalizeApprovalValue(item)]));
}

export function canonicalInput(input: Record<string, unknown>): string {
  return JSON.stringify(canonicalizeApprovalValue(input));
}

export async function createApprovalProposal(
  context: WorkspaceContext,
  capabilityName: string,
  input: Record<string, unknown>,
  targetResourceId?: string | null,
  targetVersion?: number | null,
  ttlMs = 600_000,
  db: Transaction = database,
): Promise<ApprovalRow> {
  const id = randomUUID();
  const inferredResourceId = targetResourceId ?? (input.caseId as string | undefined) ?? (input.documentId as string | undefined) ?? (input.artifactId as string | undefined) ?? null;
  const inferredVersion = targetVersion ?? (typeof input.version === 'number' ? input.version : null);
  const normalizedInput = canonicalInput(input);
  const expiresAt = Date.now() + ttlMs;

  await db.prepare(`
    INSERT INTO capability_approval (id, office_id, user_id, capability_name, normalized_input, target_resource_id, target_version, status, expires_at,origin_context)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?,?::jsonb)
  `).run(id, (context.caseScope?.homeOfficeId ?? context.officeId), context.userId, capabilityName, normalizedInput, inferredResourceId, inferredVersion, expiresAt,
    JSON.stringify({ invocation: context.invocation, conversationId: context.conversationId, submissionId: context.submissionId, generationId: context.generationId, caseScope: context.caseScope, officeId: context.officeId, permissionMode: context.permissionMode }));

  return await db.prepare('SELECT * FROM capability_approval WHERE id=?').get(id) as ApprovalRow;
}

export async function approveProposal(context: WorkspaceContext, approvalId: string): Promise<ApprovalRow> {
  const now = Date.now();
  const row = await database.prepare('SELECT * FROM capability_approval WHERE id=? AND office_id=? AND user_id=?')
    .get(approvalId, (context.caseScope?.homeOfficeId ?? context.officeId), context.userId) as ApprovalRow | undefined;
  if (!row) throw new CapabilityError('NOT_FOUND', 'Proposta de aprovação não encontrada.');
  if (row.status === 'approved' || row.status === 'consumed') return row;
  if (row.expires_at < now) throw new CapabilityError('CONFLICT', 'A solicitação de aprovação expirou.');
  if (row.status !== 'pending') throw new CapabilityError('CONFLICT', `A solicitação já foi ${statusLabel[row.status]}.`);

  const transitioned = await database.prepare(
    "UPDATE capability_approval SET status='approved' WHERE id=? AND office_id=? AND user_id=? AND status='pending' AND expires_at>=? RETURNING *",
  ).get(approvalId, (context.caseScope?.homeOfficeId ?? context.officeId), context.userId, now) as ApprovalRow | undefined;
  if (!transitioned) {
    const latest = await getApprovalProposal(context, approvalId);
    if (latest.status === 'approved' || latest.status === 'consumed') return latest;
    throw new CapabilityError('CONFLICT', 'A solicitação já foi decidida.');
  }
  await recordApprovalDecision(context, transitioned, 'agent.approval_granted');
  return transitioned;
}

/** The person's decision on what the Lume proposed, in the office's trail (frente 4). */
async function recordApprovalDecision(context: WorkspaceContext, row: ApprovalRow, action: 'agent.approval_granted' | 'agent.approval_declined') {
  if (!/^k5_[a-z_]+$/.test(row.capability_name)) return;
  await recordAuditLater(database, { officeId: context.officeId, action, actorKind: context.caseScope ? 'associate' : 'owner', actorUserId: context.userId,
    sessionId: context.sessionId ?? null, resource: { kind: 'approval', id: row.id }, details: { capability: row.capability_name } });
}

export async function rejectProposal(context: WorkspaceContext, approvalId: string): Promise<ApprovalRow> {
  const now = Date.now();
  const row = await database.prepare('SELECT * FROM capability_approval WHERE id=? AND office_id=? AND user_id=?')
    .get(approvalId, (context.caseScope?.homeOfficeId ?? context.officeId), context.userId) as ApprovalRow | undefined;
  if (!row) throw new CapabilityError('NOT_FOUND', 'Proposta de aprovação não encontrada.');
  if (row.expires_at < now) throw new CapabilityError('CONFLICT', 'A solicitação de aprovação expirou.');
  if (row.status !== 'pending') throw new CapabilityError('CONFLICT', `A solicitação já foi ${statusLabel[row.status]}.`);
  const transitioned = await database.prepare(
    "UPDATE capability_approval SET status='rejected' WHERE id=? AND office_id=? AND user_id=? AND status='pending' AND expires_at>=? RETURNING *",
  ).get(approvalId, (context.caseScope?.homeOfficeId ?? context.officeId), context.userId, now) as ApprovalRow | undefined;
  if (!transitioned) throw new CapabilityError('CONFLICT', 'A solicitação já foi decidida.');
  await recordApprovalDecision(context, transitioned, 'agent.approval_declined');
  return transitioned;
}

export async function getApprovalProposal(context: WorkspaceContext, approvalId: string): Promise<ApprovalRow> {
  const row = await database.prepare('SELECT * FROM capability_approval WHERE id=? AND office_id=? AND user_id=?')
    .get(approvalId, (context.caseScope?.homeOfficeId ?? context.officeId), context.userId) as ApprovalRow | undefined;
  if (!row) throw new CapabilityError('NOT_FOUND', 'Proposta de aprovação não encontrada.');
  return row;
}

export async function requireAndConsumeApproval(
  context: WorkspaceContext,
  capabilityName: string,
  approvalId: string | undefined,
  inputForProposal: Record<string, unknown>,
  targetResourceId?: string | null,
  targetVersion?: number | null,
  description = 'Esta operação requer confirmação explícita antes de ser executada.',
  options: { allowConsumedRetry?: boolean; force?: boolean } = {},
) {
  // The manual gate already checked and consumed this proposal for the same call.
  if (approvalId && context.confirmedApprovalId === approvalId) return;
  if (context.invocation === 'agent' && !approvalId && !options.force) return;
  if (!approvalId) {
    const proposal = await createApprovalProposal(context, capabilityName, inputForProposal, targetResourceId, targetVersion);
    throw new CapabilityError('APPROVAL_REQUIRED', `${description} Proposta registrada [id: ${proposal.id}].`);
  }

  const row = await database.prepare('SELECT * FROM capability_approval WHERE id=? AND office_id=? AND user_id=?')
    .get(approvalId, (context.caseScope?.homeOfficeId ?? context.officeId), context.userId) as ApprovalRow | undefined;
  if (!row) throw new CapabilityError('NOT_FOUND', 'Código de aprovação não encontrado.');
  if (row.expires_at < Date.now()) throw new CapabilityError('CONFLICT', 'Esta aprovação expirou. Solicite uma nova confirmação.');
  if (row.capability_name !== capabilityName) throw new CapabilityError('FORBIDDEN', 'Aprovação inválida para esta operação.');
  if (row.status === 'consumed') {
    const sameResource = !targetResourceId || !row.target_resource_id || row.target_resource_id === targetResourceId;
    const sameVersion = targetVersion === undefined || targetVersion === null || row.target_version === null || row.target_version === targetVersion;
    const sameInput = row.normalized_input === canonicalInput(inputForProposal);
    if (options.allowConsumedRetry && sameResource && sameVersion && sameInput) return;
    throw new CapabilityError('CONFLICT', 'Esta aprovação já foi utilizada.');
  }
  if (targetResourceId && row.target_resource_id && row.target_resource_id !== targetResourceId) {
    throw new CapabilityError('FORBIDDEN', 'A aprovação não corresponde ao recurso alvo indicado.');
  }
  if (targetVersion !== undefined && targetVersion !== null && row.target_version !== null && row.target_version !== targetVersion) {
    throw new CapabilityError('FORBIDDEN', 'A versão do recurso mudou desde a solicitação de aprovação.');
  }
  const expectedNormalized = canonicalInput(inputForProposal);
  if (row.normalized_input !== expectedNormalized) {
    throw new CapabilityError('FORBIDDEN', 'Os argumentos da operação foram alterados desde a proposta de aprovação.');
  }
  if (row.status !== 'approved') throw new CapabilityError('APPROVAL_REQUIRED', 'A operação ainda não foi aprovada pelo usuário.');

  const consumed = await database.prepare(
    "UPDATE capability_approval SET status='consumed', consumed_at=CURRENT_TIMESTAMP WHERE id=? AND status='approved'",
  ).run(approvalId);
  if (!consumed.changes) {
    if (options.allowConsumedRetry) {
      const latest = await database.prepare('SELECT status FROM capability_approval WHERE id=? AND office_id=? AND user_id=?')
        .get(approvalId, (context.caseScope?.homeOfficeId ?? context.officeId), context.userId) as Pick<ApprovalRow, 'status'> | undefined;
      if (latest?.status === 'consumed') return;
    }
    throw new CapabilityError('CONFLICT', 'Esta aprovação já foi utilizada.');
  }
}

/**
 * Operations that retain the explicit approval protocol for WebMCP and existing proposals.
 * The Sig applies its own authority policy in addition to this protocol.
 */
export const centralApprovalCapabilities = [
  'k5_calendar_discard_pending', 'k5_calendar_unshare_event',
  'k5_research_save_profile', 'k5_research_add_reference', 'k5_research_update_reference', 'k5_research_remove_reference',
  'k5_research_start_search', 'k5_research_request_page', 'k5_research_request_material',
  'k5_research_confirm_document_queries','k5_research_cancel_document','k5_research_retry_document',
  'k5_collaboration_change', 'k5_messages_share', 'k5_messages_revoke_share',
] as const;
export function centrallyConfirmed(name: string): name is (typeof centralApprovalCapabilities)[number] {
  return centralApprovalCapabilities.some(capability => capability === name);
}

export const agentConfirmedCapabilities = [
  'k5_artifacts_delete', 'k5_notifications_delete_all', 'k5_agenda_delegate_task',
  'k5_portal_invite', 'k5_portal_revoke', 'k5_portal_publish_artifact', 'k5_portal_publish_attachment', 'k5_portal_publish_charge', 'k5_portal_withdraw_charge', 'k5_portal_remove_file',
  'k5_case_tasks_create', 'k5_case_tasks_update',
  'k5_case_pages_create', 'k5_case_pages_update', 'k5_case_pages_publish', 'k5_case_pages_restore',
  ...centralApprovalCapabilities, 'k5_calendar_share_event', 'k5_agent_settings_change', 'k5_messages_send',
  'k5_honorarios_reverse', 'k5_honorarios_cancel',
  'k5_whatsapp_send',
  'k5_vault_delete_case', 'k5_vault_delete_document', 'k5_vault_delete_folder', 'k5_conversations_delete',
  'k5_judicial_confirm_link', 'k5_judicial_unlink_case', 'k5_judicial_request_refresh', 'k5_artifacts_update',
  'k5_artifacts_edit',

  'k5_calendar_create_event', 'k5_calendar_update_event', 'k5_calendar_cancel_event', 'k5_calendar_respond',
  'k5_gmail_modify_thread', 'k5_gmail_save_draft', 'k5_gmail_delete_draft', 'k5_gmail_send', 'k5_docs_edit', 'k5_drive_rename_file', 'k5_drive_upload_version',
  'k5_drive_share_file', 'k5_drive_revoke_permission',
] as const;

/** Writes to Google; in manual mode they ask through the Google operation's own proposal and review. */
export const googleOperationCapabilities: ReadonlySet<string> = new Set([
  'k5_calendar_create_event', 'k5_calendar_update_event', 'k5_calendar_cancel_event', 'k5_calendar_respond',
  'k5_gmail_modify_thread', 'k5_gmail_save_draft', 'k5_gmail_delete_draft', 'k5_gmail_send',
  'k5_drive_rename_file', 'k5_drive_upload_version', 'k5_drive_share_file', 'k5_drive_revoke_permission', 'k5_docs_edit',
]);

/** Bookkeeping the manual mode leaves alone: marking something read changes nothing the person would review. */
const manualExempt: ReadonlySet<string> = new Set([
  'k5_notifications_read', 'k5_notifications_read_all', 'k5_notifications_archive', 'k5_messages_mark_read',
  'k5_judicial_mark_alert_read', 'k5_artifacts_verify', 'k5_conversations_create',
]);

/**
 * Whether the manual mode stops this agent call for Confirmar at the tool gate. Reads always run,
 * since the model needs their answer to continue; Google writes, shared notes and case tasks are asked by
 * their own services, which record what the confirmed run checks.
 */
export function executorApprovalGate(context: WorkspaceContext, name: string, effect: 'read' | 'write', input: Record<string, unknown>) {
  if (context.invocation !== 'agent') return false;
  if (executorApprovedEffects.has(name) && agentNeedsApproval(context, name, input)) return true;
  // Case tasks propose in their own service, which records the policy a confirmed task needs.
  return context.permissionMode === 'manual' && effect === 'write'
    && !manualExempt.has(name) && !googleOperationCapabilities.has(name)
    && !name.startsWith('k5_case_pages_') && !name.startsWith('k5_case_tasks_')
    && !['k5_artifacts_delete', 'k5_calendar_share_event', 'k5_agent_settings_change', 'k5_whatsapp_send'].includes(name);
}

/** The manual mode's question before an agent write runs, or its confirmed run. Returns the context the call continues with. */
export async function requireExecutorApproval(context: WorkspaceContext, name: string, input: Record<string, unknown>, description: string): Promise<WorkspaceContext> {
  const { approvalId: given, ...proposal } = input;
  const approvalId = typeof given === 'string' ? given : context.manualApprovalId;
  await requireAndConsumeApproval(context, name, approvalId, proposal, null, null, description, { force: true });
  return { ...context, confirmedApprovalId: approvalId };
}

export async function requireAgentApproval(
  context: WorkspaceContext,
  capabilityName: (typeof agentConfirmedCapabilities)[number],
  approvalId: string | undefined,
  input: Record<string, unknown>,
  targetResourceId: string | null,
  description: string,
) {
  if (!context.invocation) return;
  await requireAndConsumeApproval(context, capabilityName, approvalId, input, targetResourceId, null, description,
    { allowConsumedRetry: true, force: agentNeedsApproval(context, capabilityName, input) });
}

/** The id the gate put in its refusal, so the chat can offer the confirmation. */
export function approvalIdFromMessage(message: string) {
  return /Proposta registrada \[id: ([0-9a-f-]{36})\]/i.exec(message)?.[1] ?? null;
}
