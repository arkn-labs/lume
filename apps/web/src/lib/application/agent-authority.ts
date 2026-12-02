import type { CapabilityName } from '@/lib/capabilities/contracts';
import type { WorkspaceContext } from './context';

const criticalEffects = {
  k5_whatsapp_send: 'delivery',
  k5_messages_send: 'delivery',
  k5_gmail_send: 'delivery',
  k5_calendar_respond: 'delivery',
  k5_collaboration_change: 'access',
  k5_portal_invite: 'access',
  k5_portal_revoke: 'access',
  k5_portal_publish_artifact: 'disclosure',
  k5_portal_publish_attachment: 'disclosure',
  k5_portal_publish_charge: 'disclosure',
  k5_portal_withdraw_charge: 'disclosure',
  k5_portal_remove_file: 'deletion',
  k5_messages_share: 'disclosure',
  k5_messages_revoke_share: 'access',
  k5_vault_update_folder_access: 'access',
  k5_gmail_import_attachment: 'disclosure',
  k5_vault_add_document_version: 'disclosure',
  k5_case_tasks_create: 'disclosure',
  k5_case_tasks_update: 'disclosure',
  k5_case_pages_create: 'disclosure',
  k5_case_pages_update: 'disclosure',
  k5_case_pages_publish: 'disclosure',
  k5_case_pages_restore: 'disclosure',
  k5_calendar_share_event: 'disclosure',
  k5_calendar_unshare_event: 'access',
  k5_calendar_cancel_event: 'deletion',
  k5_drive_share_file: 'access',
  k5_drive_revoke_permission: 'access',
  // Drive and Docs files may already have readers Justisia cannot enumerate.
  k5_drive_rename_file: 'disclosure',
  k5_drive_upload_version: 'disclosure',
  k5_docs_edit: 'disclosure',
  k5_artifacts_delete: 'deletion',
  k5_vault_delete_case: 'deletion',
  k5_vault_delete_folder: 'deletion',
  k5_vault_delete_document: 'deletion',
  k5_conversations_delete: 'deletion',
  k5_notifications_delete_all: 'deletion',
  k5_calendar_discard_pending: 'deletion',
  k5_gmail_delete_draft: 'deletion',
  k5_memory_clear: 'deletion',
  k5_honorarios_create: 'financial',
  k5_honorarios_receive: 'financial',
  k5_honorarios_reverse: 'financial',
  k5_honorarios_cancel: 'financial',
  k5_honorarios_quote_bill: 'financial',
  k5_honorarios_charge_sent: 'financial',
  k5_finance_create_entry: 'financial',
  k5_finance_settle_entry: 'financial',
  k5_finance_reverse_settlement: 'financial',
  k5_finance_cancel_entry: 'financial',
  k5_finance_bill_reimbursement: 'financial',
  k5_finance_write_off_reimbursement: 'financial',
  k5_finance_transfer: 'financial',
} as const satisfies Partial<Record<CapabilityName, string>>;

type Effect = (typeof criticalEffects)[keyof typeof criticalEffects];

/** Inputs are parsed capability arguments. A Google Calendar owner role does not
 * prove a calendar is private: our OAuth scopes cannot list its ACL. */
export function criticalAgentEffect(name: string, input: Record<string, unknown>): Effect | undefined {
  switch (name) {
    case 'k5_calendar_create_event':
      return Array.isArray(input.attendees) && input.attendees.length ? 'delivery' : 'disclosure';
    case 'k5_calendar_update_event': {
      const changes = input.changes as { attendees?: unknown[] } | undefined;
      return changes?.attendees !== undefined ? 'delivery' : 'disclosure';
    }
    case 'k5_vault_create_folder':
      return input.visibility === 'restricted' && Array.isArray(input.memberIds) && input.memberIds.length ? 'access' : undefined;
    case 'k5_vault_update_document':
      return typeof input.caseId === 'string' || input.folderId !== undefined ? 'disclosure' : undefined;
    case 'k5_vault_ingest_upload':
    case 'k5_vault_import_chat_attachment':
    case 'k5_vault_save_artifact':
    case 'k5_docx_save':
    case 'k5_docx_transform':
    case 'k5_docx_ensure_part':
    case 'k5_drive_import_file':
      return input.scope === 'case' ? 'disclosure' : undefined;
    case 'k5_honorarios_charge_prepare':
      // The same form can prepare a draft or change payment instructions already live in the Portal.
      return typeof input.version === 'number' && input.version > 0 ? 'financial' : undefined;
    case 'k5_agent_settings_change': {
      const action = (input.change as { action?: unknown } | undefined)?.action;
      if (input.scope === 'office') return 'access';
      return action === 'delete_instruction' ? 'deletion' : undefined;
    }
    default:
      return Object.hasOwn(criticalEffects, name) ? criticalEffects[name as keyof typeof criticalEffects] : undefined;
  }
}

export function agentNeedsApproval(context: WorkspaceContext, name: string, input: Record<string, unknown>) {
  return context.invocation === 'agent' && Boolean(criticalAgentEffect(name, input));
}

/** These effects have no specialized confirmation protocol. The executor binds their exact
 * input. Everything else is bound by the service that resolves the recipient/content/target. */
export const executorApprovedEffects: ReadonlySet<string> = new Set<CapabilityName>([
  'k5_vault_update_folder_access', 'k5_vault_create_folder', 'k5_vault_update_document',
  'k5_vault_ingest_upload', 'k5_vault_import_chat_attachment', 'k5_vault_save_artifact', 'k5_vault_add_document_version',
  'k5_docx_save', 'k5_docx_transform', 'k5_docx_ensure_part', 'k5_drive_import_file', 'k5_gmail_import_attachment',
  'k5_memory_clear', 'k5_honorarios_create', 'k5_honorarios_receive', 'k5_honorarios_quote_bill',
  'k5_honorarios_charge_prepare', 'k5_honorarios_charge_sent',
  'k5_finance_create_entry', 'k5_finance_settle_entry', 'k5_finance_bill_reimbursement',
  'k5_finance_write_off_reimbursement', 'k5_finance_transfer',
]);
