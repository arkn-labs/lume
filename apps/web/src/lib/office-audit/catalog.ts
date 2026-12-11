import { z } from 'zod';

/*
 * The office audit catalog (docs/plano-auditoria-escritorio.md, frente 0). Every event the trail
 * records is declared here with its category, sensitivity, retention class, the sentence the
 * screen shows after the actor's name, and the details it may carry. Nothing else is free text:
 * the screen, the filters, the export and the retention all read this file.
 *
 * Details never hold content (document text, messages, typed queries, passwords, tokens, codes or
 * keys); the schemas below list what may enter, and anything else is dropped before writing.
 */

export const auditCategories = ['acesso', 'conteudo', 'compartilhamento', 'exclusao', 'lume', 'integracoes', 'configuracoes'] as const;
export type AuditCategory = typeof auditCategories[number];
export type AuditSensitivity = 'normal' | 'sensivel';
/** acesso: 6 months with IP, then 12 without; conteudo: 12 months; governanca: 5 years (migration 0107). */
export type AuditRetention = 'acesso' | 'conteudo' | 'governanca';
export type AuditActorKind = 'owner' | 'associate' | 'client' | 'agent' | 'system';
export type AuditOutcome = 'ok' | 'denied' | 'error';

export const auditCategoryLabels: Record<AuditCategory, string> = {
  acesso: 'Acessos', conteudo: 'Documentos', compartilhamento: 'Compartilhamentos', exclusao: 'Exclusões',
  lume: 'Justisia', integracoes: 'Integrações', configuracoes: 'Configurações',
};

const short = z.string().trim().max(120);
const empty = z.object({});
const integration = z.object({ provider: z.enum(['google', 'asaas', 'whatsapp']) });

type Line = (label: string | null, details: Record<string, unknown>) => string;
type Entry = { category: AuditCategory; sensitivity: AuditSensitivity; retention: AuditRetention; line: Line; details: z.ZodType<Record<string, unknown>> };

const named = (label: string | null, fallback: string) => label ? `${fallback} ${label}` : fallback;
const quoted = (label: string | null, noun: string) => label ? `${noun} “${label}”` : noun;

function entry(category: AuditCategory, sensitivity: AuditSensitivity, line: Line, details: z.ZodType<Record<string, unknown>> = empty): Entry {
  const retention: AuditRetention = category === 'acesso' ? 'acesso' : category === 'conteudo' ? 'conteudo' : 'governanca';
  return { category, sensitivity, retention, line, details };
}

export const auditCatalog = {
  // Conta e sessões. Retention follows the Marco Civil's access records (art. 15).
  'auth.account_created': entry('acesso', 'normal', () => 'criou a conta e aceitou os termos', z.object({ legalVersion: short.optional() })),
  'auth.sign_in': entry('acesso', 'normal', (_, details) => details.newDevice ? 'entrou de um novo dispositivo' : 'entrou', z.object({ newDevice: z.boolean().optional() })),
  'auth.sign_in_failed': entry('acesso', 'sensivel', () => 'errou a senha ao entrar'),
  'auth.sign_out': entry('acesso', 'normal', () => 'saiu'),
  'auth.sign_out_all': entry('acesso', 'sensivel', () => 'saiu de todos os dispositivos'),
  'auth.session_revoked': entry('acesso', 'sensivel', label => named(label, 'encerrou a sessão de'), z.object({})),
  'auth.password_changed': entry('acesso', 'sensivel', (_, details) => details.revokedOthers ? 'trocou a senha e encerrou as outras sessões' : 'trocou a senha', z.object({ revokedOthers: z.boolean().optional() })),
  'auth.password_reset_requested': entry('acesso', 'sensivel', () => 'pediu um link para redefinir a senha'),
  'auth.password_reset': entry('acesso', 'sensivel', () => 'redefiniu a senha pelo link enviado por e-mail'),
  'auth.email_change_requested': entry('acesso', 'sensivel', () => 'pediu para trocar o e-mail da conta'),
  'auth.email_verified': entry('acesso', 'normal', () => 'confirmou o e-mail da conta'),

  // Documentos: what was opened, downloaded, linked or exported. Never the content.
  'vault.document_opened': entry('conteudo', 'normal', label => `abriu ${quoted(label, 'o documento')}`),
  'vault.document_downloaded': entry('conteudo', 'sensivel', label => `baixou ${quoted(label, 'o documento')}`),
  'vault.document_link': entry('conteudo', 'sensivel', label => `gerou um link de download para ${quoted(label, 'o documento')}`),
  'artifact.exported': entry('conteudo', 'sensivel', (label, details) => `exportou ${quoted(label, 'um documento da Justisia')}${details.format ? ` em ${String(details.format).toUpperCase()}` : ''}`, z.object({ format: z.enum(['pdf', 'docx']).optional() })),
  'office.exported': entry('conteudo', 'sensivel', () => 'exportou todos os dados do escritório'),
  'audit.exported': entry('conteudo', 'sensivel', (_, details) => `exportou a atividade${typeof details.days === 'number' ? ` de ${details.days} dias` : ''} em CSV`, z.object({ days: z.number().int().min(1).max(90).optional(), rows: z.number().int().min(0).optional() })),

  // Compartilhamentos: what left the office's hands.
  'portal.invited': entry('compartilhamento', 'sensivel', label => `convidou ${label ?? 'um cliente'} para o Portal do cliente`),
  'portal.revoked': entry('compartilhamento', 'sensivel', label => `revogou o acesso de ${label ?? 'um cliente'} ao Portal do cliente`),
  'portal.file_published': entry('compartilhamento', 'sensivel', label => named(label ? `para ${label}` : null, 'publicou um arquivo no Portal do cliente')),
  'portal.file_removed': entry('compartilhamento', 'normal', label => named(label ? `de ${label}` : null, 'retirou um arquivo do Portal do cliente')),
  'portal.file_saved_to_vault': entry('compartilhamento', 'normal', label => `salvou ${quoted(label, 'um arquivo do Portal do cliente')} no Cofre`,
    z.object({ clientId: z.string().max(64), fileId: z.uuid(), folderId: z.string().max(64).optional() })),
  'portal.charge_published': entry('compartilhamento', 'normal', label => named(label ? `para ${label}` : null, 'publicou uma cobrança no Portal do cliente')),
  'portal.charge_withdrawn': entry('compartilhamento', 'normal', label => named(label ? `de ${label}` : null, 'retirou uma cobrança do Portal do cliente')),
  'finance.entry_created': entry('conteudo', 'normal', (_, details) => `cadastrou ${details.reimbursable ? 'uma custa reembolsável' : details.kind === 'income' ? 'uma receita' : 'uma despesa'}${details.recurring ? ' recorrente' : ''} no Financeiro`,
    z.object({ kind: z.enum(['expense', 'income']).optional(), reimbursable: z.boolean().optional(), recurring: z.boolean().optional() })),
  'finance.entry_settled': entry('conteudo', 'normal', label => `deu baixa em ${quoted(label, 'um lançamento financeiro')}`),
  'finance.reimbursement_billed': entry('conteudo', 'normal', (label, details) => `cobrou ${typeof details.entries === 'number' && details.entries > 1 ? `${details.entries} custas reembolsáveis` : 'custas reembolsáveis'} de ${label ?? 'um cliente'}`,
    z.object({ entries: z.number().int().min(1).max(50).optional() })),
  'finance.transfer_created': entry('conteudo', 'normal', () => 'registrou uma transferência entre contas do escritório'),
  'sign.envelope_created': entry('conteudo', 'normal', label => `criou ${quoted(label, 'um envelope de assinatura')}`),
  'sign.envelope_edited': entry('conteudo', 'normal', label => `editou ${quoted(label, 'um envelope de assinatura')}`),
  'sign.envelope_deleted': entry('exclusao', 'normal', label => `excluiu ${quoted(label, 'um rascunho de assinatura')}`),
  'sign.envelope_sent': entry('compartilhamento', 'sensivel', label => `enviou ${quoted(label, 'um envelope de assinatura')}`),
  'sign.envelope_voided': entry('compartilhamento', 'normal', label => `cancelou ${quoted(label, 'um envelope de assinatura')}`),
  'sign.envelope_signed': entry('compartilhamento', 'sensivel', label => `assinou ${quoted(label, 'um envelope')}`),
  'sign.envelope_finalization_retried': entry('conteudo', 'normal', label => `solicitou nova finalização de ${quoted(label, 'um envelope de assinatura')}`),
  'sign.envelope_archived_to_vault': entry('conteudo', 'normal', label => `arquivou ${quoted(label, 'um envelope de assinatura')} no Cofre`,
    z.object({ signedDocumentId: z.uuid(), certificateDocumentId: z.uuid() })),
  'sign.envelope_vault_case_chosen': entry('conteudo', 'normal', label => `escolheu o caso onde arquivar ${quoted(label, 'um envelope de assinatura')} no Cofre`),
  'portal.signature_requested': entry('compartilhamento', 'normal', label => label ? `pediu a assinatura de ${quoted(label, 'um documento')} no Portal do cliente` : 'pediu a assinatura de um documento no Portal do cliente'),
  'portal.signature_cancelled': entry('compartilhamento', 'normal', label => label ? `cancelou o pedido de assinatura de ${quoted(label, 'um documento')}` : 'cancelou um pedido de assinatura no Portal do cliente'),
  'portal.document_signed': entry('compartilhamento', 'sensivel', label => label ? `assinou ${quoted(label, 'um documento')} no Portal do cliente` : 'assinou um documento no Portal do cliente'),
  'portal.task_created': entry('compartilhamento', 'normal', label => label ? `pediu ao cliente a pendência “${label}”` : 'criou uma pendência no Portal do cliente'),
  'portal.task_completed': entry('compartilhamento', 'normal', label => label ? `marcou como feita a pendência “${label}”` : 'marcou uma pendência como feita no Portal do cliente'),
  'portal.task_accepted': entry('compartilhamento', 'normal', label => `aceitou ${quoted(label, 'uma pendência do Portal do cliente')}`,
    z.object({ taskId: z.uuid(), itemId: z.uuid().optional() })),
  'portal.task_returned': entry('compartilhamento', 'normal', label => `devolveu ${quoted(label, 'uma pendência do Portal do cliente')}`,
    z.object({ taskId: z.uuid(), itemId: z.uuid().optional() })),
  'portal.task_cancelled': entry('compartilhamento', 'normal', label => label ? `cancelou a pendência “${label}”` : 'cancelou uma pendência no Portal do cliente'),
  'portal.task_reopened': entry('compartilhamento', 'normal', label => label ? `reabriu a pendência “${label}”` : 'reabriu uma pendência no Portal do cliente'),
  'portal.message_sent': entry('compartilhamento', 'normal', label => named(label ? `para ${label}` : null, 'enviou uma mensagem no Portal do cliente')),
  // Fee proposals negotiated in the portal; the label is the proposal's title.
  'portal.proposal_sent': entry('compartilhamento', 'sensivel', label => `enviou ${quoted(label, 'uma proposta de honorários')} ao Portal do cliente`),
  'portal.proposal_replied': entry('compartilhamento', 'normal', label => `respondeu ao cliente sobre ${quoted(label, 'uma proposta de honorários')}`),
  'portal.proposal_withdrawn': entry('compartilhamento', 'normal', label => `retirou ${quoted(label, 'uma proposta de honorários')} do Portal do cliente`),
  'portal.proposal_answered': entry('compartilhamento', 'normal', label => `respondeu ${quoted(label, 'a uma proposta de honorários')} no Portal do cliente`),
  'portal.proposal_accepted': entry('compartilhamento', 'sensivel', label => `aceitou ${quoted(label, 'uma proposta de honorários')} no Portal do cliente`),
  'portal.proposal_declined': entry('compartilhamento', 'normal', label => `recusou ${quoted(label, 'uma proposta de honorários')} no Portal do cliente`),
  'vault.folder_access_changed': entry('compartilhamento', 'sensivel', (label, details) => `mudou quem vê a pasta${label ? ` “${label}”` : ''}${details.visibility ? ` para ${visibilityLabels[details.visibility as string] ?? details.visibility}` : ''}`, z.object({ visibility: z.enum(['public', 'private', 'restricted']).optional(), members: z.number().int().min(0).max(50).optional() })),
  'google.drive_shared': entry('compartilhamento', 'sensivel', label => `compartilhou ${quoted(label, 'um arquivo')} do Google Drive`),
  'google.drive_unshared': entry('compartilhamento', 'normal', label => `retirou um acesso a ${quoted(label, 'um arquivo')} do Google Drive`),
  'google.calendar_shared': entry('compartilhamento', 'normal', () => 'compartilhou um evento da Agenda do Google'),

  // Exclusões: the label keeps the name, so the line still reads after the resource is gone.
  'vault.document_deleted': entry('exclusao', 'sensivel', label => `excluiu ${quoted(label, 'um documento')} do Cofre`),
  'vault.folder_deleted': entry('exclusao', 'sensivel', label => `excluiu a pasta${label ? ` “${label}”` : ''}`),
  'vault.case_deleted': entry('exclusao', 'sensivel', (label, details) => `excluiu o caso${label ? ` “${label}”` : ''}${details.movedDocuments ? ' e moveu os documentos para outro caso' : ''}`, z.object({ movedDocuments: z.boolean().optional() })),
  'artifact.deleted': entry('exclusao', 'sensivel', label => `excluiu ${quoted(label, 'um documento da Justisia')}`),
  'conversation.deleted': entry('exclusao', 'normal', label => `excluiu a conversa${label ? ` “${label}”` : ''}`),
  'honorario.cancelled': entry('exclusao', 'sensivel', label => `cancelou o honorário${label ? ` “${label}”` : ''}`),
  'memory.cleared': entry('exclusao', 'normal', () => 'apagou a memória da Justisia'),
  'finance.settlement_reversed': entry('exclusao', 'sensivel', label => `estornou uma baixa de ${quoted(label, 'um lançamento financeiro')}`),
  'finance.entry_cancelled': entry('exclusao', 'sensivel', label => `cancelou ${quoted(label, 'um lançamento financeiro')}`),
  'finance.reimbursement_written_off': entry('exclusao', 'sensivel', label => `absorveu pelo escritório ${quoted(label, 'uma custa reembolsável')}, sem cobrar do cliente`),
  'office.deletion_requested': entry('exclusao', 'sensivel', () => 'pediu a exclusão do escritório e da conta'),
  'office.deletion_cancelled': entry('exclusao', 'sensivel', () => 'cancelou a exclusão do escritório'),

  // O que o Lume fez, com a pessoa que conversava como responsável. Never the prompt or the reply.
  'agent.action': entry('lume', 'normal', (label, details) => `${agentActionLine(details.capability as string | undefined)}${label ? ` (${label})` : ''}`, z.object({ capability: z.string().regex(/^k5_[a-z_]+$/).max(80), approved: z.boolean().optional() })),
  'agent.approval_granted': entry('lume', 'normal', (_, details) => `aprovou uma ação da Justisia: ${agentActionLine(details.capability as string | undefined)}`, z.object({ capability: z.string().regex(/^k5_[a-z_]+$/).max(80) })),
  'agent.approval_declined': entry('lume', 'normal', (_, details) => `recusou uma ação da Justisia: ${agentActionLine(details.capability as string | undefined)}`, z.object({ capability: z.string().regex(/^k5_[a-z_]+$/).max(80) })),

  // Integrações e configurações.
  'integration.connected': entry('integracoes', 'sensivel', (_, details) => `conectou ${providerLabels[details.provider as string] ?? 'uma integração'}`, integration),
  'integration.disconnected': entry('integracoes', 'normal', (_, details) => `desconectou ${providerLabels[details.provider as string] ?? 'uma integração'}`, integration),
  'lume.settings_changed': entry('configuracoes', 'normal', (_, details) => settingsLines[details.change as string] ?? 'alterou as regras da Justisia', z.object({ change: z.string().max(40).optional() })),
  'google.policy_changed': entry('configuracoes', 'normal', () => 'alterou o que a Justisia pode fazer no Google'),
  'notifications.preferences_changed': entry('configuracoes', 'normal', () => 'alterou as preferências de notificação'),

  // Alertas de segurança que a plataforma enviou (frente 6).
  'security.alert_sent': entry('acesso', 'sensivel', (_, details) => alertLines[details.rule as string] ?? 'enviou um alerta de segurança', z.object({ rule: z.enum(['new_device', 'sign_in_failures', 'bulk_download', 'password_changed']), count: z.number().int().min(0).optional() })),
} as const satisfies Record<string, Entry>;

export type AuditAction = keyof typeof auditCatalog;
export const auditActions = Object.keys(auditCatalog) as AuditAction[];
export const isAuditAction = (value: string): value is AuditAction => Object.hasOwn(auditCatalog, value);

const visibilityLabels: Record<string, string> = { public: 'todos do caso', private: 'só quem criou', restricted: 'pessoas escolhidas' };
const providerLabels: Record<string, string> = { google: 'a conta Google', asaas: 'o Asaas', whatsapp: 'o WhatsApp' };
const settingsLines: Record<string, string> = {
  create_instruction: 'criou uma regra da Justisia', update_instruction: 'alterou uma regra da Justisia', delete_instruction: 'removeu uma regra da Justisia',
  add_knowledge: 'deu um documento como conhecimento à Justisia', update_knowledge: 'alterou um conhecimento da Justisia', remove_knowledge: 'removeu um conhecimento da Justisia',
  set_template: 'trocou o modelo de Word da Justisia',
};
const alertLines: Record<string, string> = {
  new_device: 'avisou sobre uma entrada de um novo dispositivo', sign_in_failures: 'avisou sobre várias senhas erradas seguidas',
  bulk_download: 'avisou sobre muitos downloads em pouco tempo', password_changed: 'avisou por e-mail sobre a troca de senha',
};

/**
 * What the Lume did, by capability. The modules give the fallback, so a new write capability
 * still reads as a sentence until it earns its own line.
 */
const agentActions: Record<string, string> = {
  k5_agenda_create_activity: 'criou uma tarefa ou reunião na Agenda', k5_agenda_update_activity: 'alterou uma tarefa ou reunião na Agenda',
  k5_agenda_apply_proposal: 'aplicou uma proposta na Agenda', k5_agenda_delegate_task: 'delegou uma tarefa',
  k5_artifacts_create: 'criou um documento', k5_artifacts_page: 'criou uma página', k5_artifacts_draft: 'redigiu um documento', k5_artifacts_edit: 'editou um documento',
  k5_artifacts_revise: 'revisou um documento', k5_artifacts_update: 'alterou um documento', k5_artifacts_delete: 'excluiu um documento',
  k5_case_pages_create: 'criou uma página de caso', k5_case_pages_update: 'alterou uma página de caso', k5_case_pages_publish: 'publicou uma página de caso',
  k5_case_tasks_create: 'criou uma tarefa no caso', k5_case_tasks_update: 'alterou uma tarefa do caso',
  k5_crm_create_client: 'cadastrou um cliente', k5_crm_update_client: 'alterou um cliente',
  k5_gmail_send: 'enviou um e-mail', k5_gmail_save_draft: 'salvou um rascunho de e-mail', k5_gmail_modify_thread: 'organizou e-mails',
  k5_calendar_create_event: 'criou um evento na Agenda do Google', k5_calendar_update_event: 'alterou um evento na Agenda do Google',
  k5_calendar_cancel_event: 'cancelou um evento na Agenda do Google',
  k5_drive_share_file: 'compartilhou um arquivo do Drive', k5_drive_upload_version: 'enviou uma nova versão ao Drive',
  k5_honorarios_create: 'criou um honorário', k5_honorarios_receive: 'registrou um recebimento', k5_honorarios_cancel: 'cancelou um honorário',
  k5_finance_create_entry: 'cadastrou um lançamento financeiro', k5_finance_settle_entry: 'deu baixa em um lançamento financeiro',
  k5_finance_reverse_settlement: 'estornou uma baixa financeira', k5_finance_cancel_entry: 'cancelou um lançamento financeiro',
  k5_finance_bill_reimbursement: 'cobrou custas reembolsáveis do cliente', k5_finance_write_off_reimbursement: 'absorveu uma custa reembolsável',
  k5_finance_transfer: 'registrou uma transferência entre contas',
  k5_portal_invite: 'convidou um cliente para o Portal', k5_portal_publish_artifact: 'publicou um documento no Portal do cliente',
  k5_portal_publish_attachment: 'publicou um anexo no Portal do cliente', k5_portal_publish_charge: 'publicou uma cobrança no Portal do cliente',
  k5_vault_create_case: 'criou um caso', k5_vault_update_case: 'alterou um caso', k5_vault_delete_case: 'excluiu um caso',
  k5_vault_create_folder: 'criou uma pasta', k5_vault_delete_folder: 'excluiu uma pasta', k5_vault_delete_document: 'excluiu um documento do Cofre',
  k5_vault_update_document: 'renomeou ou moveu um documento', k5_vault_save_artifact: 'salvou um documento no Cofre',
  k5_docx_save: 'salvou um Word revisado no Cofre', k5_docx_transform: 'aceitou ou rejeitou alterações de um Word', k5_docx_ensure_part: 'criou cabeçalho ou rodapé em um Word',
  k5_vault_import_chat_attachment: 'guardou um anexo no Cofre', k5_vault_ingest_upload: 'guardou um arquivo no Cofre',
  k5_whatsapp_send: 'enviou uma mensagem no WhatsApp', k5_messages_send: 'enviou uma mensagem',
  k5_memory_clear: 'apagou a própria memória', k5_agent_settings_change: 'alterou as próprias regras',
  k5_judicial_link_case: 'pediu o acompanhamento de um processo', k5_research_start_search: 'iniciou uma pesquisa',
};
const agentModules: [prefix: string, line: string][] = [
  ['k5_agenda_', 'alterou a Agenda'], ['k5_artifacts_', 'alterou um documento'], ['k5_case_', 'alterou um caso'],
  ['k5_calendar_', 'alterou a Agenda do Google'], ['k5_gmail_', 'alterou o Gmail'], ['k5_drive_', 'alterou o Google Drive'],
  ['k5_docs_', 'alterou um documento do Google Docs'], ['k5_honorarios_', 'alterou os honorários'], ['k5_finance_', 'alterou o Financeiro'], ['k5_portal_', 'alterou o Portal do cliente'],
  ['k5_vault_', 'alterou o Cofre'], ['k5_research_', 'alterou uma pesquisa'], ['k5_judicial_', 'alterou o acompanhamento de processos'],
  ['k5_documents_', 'começou a preparar um documento'], ['k5_crm_', 'alterou os clientes'], ['k5_calc_', 'salvou um cálculo'],
];
export function agentActionLine(capability: string | undefined) {
  if (!capability) return 'executou uma ação';
  return agentActions[capability] ?? agentModules.find(([prefix]) => capability.startsWith(prefix))?.[1] ?? 'executou uma ação';
}

/** The sentence after the actor's name, from the catalog. An unknown action reads as itself. */
export function auditLine(action: string, label: string | null, details: Record<string, unknown> = {}) {
  return isAuditAction(action) ? auditCatalog[action].line(label, details) : action;
}

/** The details the catalog allows for this action; anything else is dropped. */
export function auditDetails(action: AuditAction, details: unknown): Record<string, unknown> {
  const parsed = auditCatalog[action].details.safeParse(details ?? {});
  return parsed.success ? parsed.data : {};
}
