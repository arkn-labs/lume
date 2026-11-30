import 'server-only';
import { database } from '@/lib/database';
import type { WorkspaceContext } from '@/lib/application/context';
import { capabilities, type CapabilityName } from '@/lib/capabilities/contracts';
import type { AuditAction, AuditActorKind } from './catalog';
import { recordAuditLater } from './record';

/*
 * The capabilities the trail records (frentes 3 e 4). Every interface and Lume action passes
 * through runCapability, so this one table covers downloads, links, the client portal, sharing,
 * deletions, settings and what the Lume wrote. Associates and case participants are left out:
 * collaboration_audit already records them, and the Atividade reads it beside this trail. The office is the authorized context's: for a
 * shared case it is the case owner's, and the person acting shows as an associate.
 */

type Input = Record<string, unknown>;
type Resource = { kind: ResourceKind; id: string };
type ResourceKind = 'document' | 'folder' | 'case' | 'artifact' | 'conversation' | 'client' | 'honorario' | 'drive_file' | 'finance_entry' | 'finance_settlement';
type Spec = { action: AuditAction; resource?: (input: Input, result: unknown) => Resource | null; details?: (input: Input, result: unknown) => Record<string, unknown>; oncePerSession?: boolean };

const text = (value: unknown) => typeof value === 'string' && value ? value : null;
const by = (kind: ResourceKind, key: string) => (input: Input) => text(input[key]) ? { kind, id: input[key] as string } : null;

const specs: Partial<Record<CapabilityName, Spec>> = {
  k5_vault_get_document: { action: 'vault.document_opened', resource: by('document', 'documentId'), oncePerSession: true },
  k5_vault_download_document: { action: 'vault.document_link', resource: by('document', 'documentId') },
  k5_vault_delete_document: { action: 'vault.document_deleted', resource: by('document', 'documentId') },
  k5_vault_delete_folder: { action: 'vault.folder_deleted', resource: by('folder', 'folderId') },
  k5_vault_delete_case: { action: 'vault.case_deleted', resource: by('case', 'caseId'), details: input => ({ movedDocuments: Boolean(input.targetCaseId) }) },
  k5_vault_update_folder_access: { action: 'vault.folder_access_changed', resource: by('folder', 'folderId'),
    details: input => ({ visibility: input.visibility, members: Array.isArray(input.memberIds) ? input.memberIds.length : undefined }) },
  k5_artifacts_delete: { action: 'artifact.deleted', resource: by('artifact', 'artifactId') },
  k5_conversations_delete: { action: 'conversation.deleted', resource: by('conversation', 'conversationId') },
  k5_honorarios_cancel: { action: 'honorario.cancelled', resource: by('honorario', 'agreementId') },
  k5_finance_create_entry: { action: 'finance.entry_created',
    details: input => ({ kind: input.kind, reimbursable: Boolean(input.reimbursable), recurring: Boolean(input.recurrence) }) },
  k5_finance_settle_entry: { action: 'finance.entry_settled', resource: by('finance_entry', 'entryId') },
  k5_finance_reverse_settlement: { action: 'finance.settlement_reversed', resource: by('finance_settlement', 'settlementId') },
  k5_finance_cancel_entry: { action: 'finance.entry_cancelled', resource: by('finance_entry', 'entryId') },
  k5_finance_bill_reimbursement: { action: 'finance.reimbursement_billed', resource: by('client', 'clientId'),
    details: input => ({ entries: Array.isArray(input.entryIds) ? input.entryIds.length : undefined }) },
  k5_finance_write_off_reimbursement: { action: 'finance.reimbursement_written_off', resource: by('finance_entry', 'entryId') },
  k5_finance_transfer: { action: 'finance.transfer_created' },
  k5_memory_clear: { action: 'memory.cleared' },
  k5_portal_invite: { action: 'portal.invited', resource: by('client', 'clientId') },
  k5_portal_revoke: { action: 'portal.revoked', resource: by('client', 'clientId') },
  k5_portal_publish_artifact: { action: 'portal.file_published', resource: by('client', 'clientId') },
  k5_portal_publish_attachment: { action: 'portal.file_published', resource: by('client', 'clientId') },
  k5_portal_remove_file: { action: 'portal.file_removed', resource: by('client', 'clientId') },
  k5_portal_publish_charge: { action: 'portal.charge_published', resource: by('client', 'clientId') },
  k5_portal_withdraw_charge: { action: 'portal.charge_withdrawn', resource: by('client', 'clientId') },
  k5_drive_share_file: { action: 'google.drive_shared', resource: by('drive_file', 'fileId') },
  k5_drive_revoke_permission: { action: 'google.drive_unshared', resource: by('drive_file', 'fileId') },
  k5_calendar_share_event: { action: 'google.calendar_shared' },
  k5_agent_settings_change: { action: 'lume.settings_changed',
    details: input => ({ change: (input.change as { action?: string } | undefined)?.action }) },
  k5_google_save_policy: { action: 'google.policy_changed' },
  k5_notifications_update_preferences: { action: 'notifications.preferences_changed' },
};

/** The name at the moment of the event, read before a deletion takes it away. */
const labels: Record<ResourceKind, string | null> = {
  document: 'SELECT original_name AS label, case_id AS "caseId" FROM vault_document WHERE office_id=? AND id=?',
  folder: 'SELECT name AS label, case_id AS "caseId" FROM vault_folder WHERE office_id=? AND id=?',
  case: 'SELECT name AS label, id AS "caseId" FROM vault_case WHERE office_id=? AND id=?',
  artifact: 'SELECT title AS label, NULL AS "caseId" FROM ai_artifact WHERE office_id=? AND id=?',
  conversation: 'SELECT title AS label, NULL AS "caseId" FROM ai_conversation WHERE office_id=? AND id=?',
  client: 'SELECT name AS label, NULL AS "caseId" FROM crm_client WHERE office_id=? AND id=?',
  honorario: 'SELECT title AS label, case_id AS "caseId" FROM honorario_agreement WHERE office_id=? AND id=?',
  drive_file: null,
  finance_entry: 'SELECT description AS label, case_id AS "caseId" FROM finance_entry WHERE office_id=? AND id=?',
  finance_settlement: `SELECT e.description AS label, e.case_id AS "caseId" FROM finance_settlement s
    JOIN finance_entry e ON e.office_id=s.office_id AND e.id=s.entry_id WHERE s.office_id=? AND s.id=?`,
};

export function auditActorKind(context: WorkspaceContext): AuditActorKind {
  if (context.invocation === 'agent') return 'agent';
  return context.caseScope ? 'associate' : 'owner';
}

/**
 * Prepares the event for a capability about to run: reads the resource's name now, and returns
 * what records the outcome. Writes the Lume made that have no line of their own are recorded as
 * "agent.action", so the office sees everything the Lume changed.
 */
export async function prepareCapabilityAudit(context: WorkspaceContext, name: CapabilityName, input: Input) {
  const spec: Spec | undefined = specs[name] ?? (context.invocation === 'agent' && capabilities[name].effect === 'write'
    ? { action: 'agent.action', details: () => ({ capability: name }) } : undefined);
  if (!spec) return null;
  const resource = spec.resource?.(input, undefined) ?? null;
  const sql = resource ? labels[resource.kind] : null;
  const found = sql && resource ? await database.prepare(sql).get<{ label: string | null; caseId: string | null }>(context.officeId, resource.id).catch(() => undefined) : undefined;
  const event = (outcome: 'ok' | 'denied', result?: unknown) => ({
    officeId: context.officeId, action: spec.action, actorKind: auditActorKind(context), actorUserId: context.userId, sessionId: context.sessionId ?? null,
    outcome, oncePerSession: spec.oncePerSession && outcome === 'ok',
    resource: resource ? { kind: resource.kind, id: resource.id, label: found?.label ?? null, caseId: found?.caseId ?? context.caseScope?.caseId ?? null } : null,
    details: spec.details?.(input, result),
  });
  return {
    done: (result: unknown) => recordAuditLater(database, event('ok', result)),
    denied: () => recordAuditLater(database, event('denied')),
  };
}

/** Whether a refusal of this capability is worth a line: the ones the trail records anyway. */
export const auditedCapability = (name: CapabilityName) => Object.hasOwn(specs, name);

/** Connecting or disconnecting an outside service; the module keeps its own detailed log. */
export function recordIntegration(context: WorkspaceContext, provider: 'google' | 'asaas' | 'whatsapp', connected: boolean) {
  return recordAuditLater(database, { officeId: context.officeId, action: connected ? 'integration.connected' : 'integration.disconnected',
    actorKind: auditActorKind(context), actorUserId: context.userId, sessionId: context.sessionId ?? null, details: { provider } });
}
