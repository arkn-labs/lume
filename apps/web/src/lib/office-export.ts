import 'server-only';
import { database } from './database';
import { objectStorage, StorageError } from './storage';
import { readMemory } from './agent-memory';
import { readSignEnvelopeFile } from './sign/downloads';
import { envelopeColumns, type Envelope } from './sign/records';

/**
 * The office's own data as a ZIP the person can keep: one JSON Lines file per kind of record and
 * the current original of every document in the Cofre. Columns are listed one by one, so tokens,
 * hashes, leases and other internals never leave, and a new column is not exported by accident.
 * Shared cases owned by another office are that office's data and stay out, and so does what a
 * participant keeps private in this office's cases: `visible` is the app's own visibility rule, bound
 * to the person exporting, so the ZIP holds exactly what they see in the Cofre.
 */
type Export = { file: string; table: string; columns: string[]; where?: string; visible?: string; byId?: boolean; byEnvelope?: boolean };

const EXPORTS: Export[] = [
  { file: 'clientes', table: 'crm_client', columns: ['id', 'name', 'email', 'phone', 'document', 'notes', 'stage', 'created_at', 'updated_at'] },
  { file: 'clientes-casos', table: 'crm_client_case', columns: ['client_id', 'case_id'], byId: false },
  { file: 'casos', table: 'vault_case', columns: ['id', 'name', 'description', 'client_name', 'client_document', 'client_email', 'client_phone', 'client_notes', 'created_at', 'updated_at'], where: 'deleted_at IS NULL' },
  { file: 'pastas', table: 'vault_folder', columns: ['id', 'case_id', 'parent_id', 'name', 'created_at', 'updated_at'], where: 'deleted_at IS NULL', visible: 'vault_folder_visible(id, ?)' },
  { file: 'documentos', table: 'vault_document', columns: ['id', 'case_id', 'folder_id', 'scope', 'original_name', 'mime_type', 'byte_size', 'status', 'created_at', 'updated_at'], where: 'deleted_at IS NULL', visible: 'lume_vault_visible(id, ?)' },
  { file: 'documentos-versoes', table: 'vault_document_version', columns: ['id', 'document_id', 'version', 'original_name', 'mime_type', 'byte_size', 'is_active', 'created_at'], visible: 'lume_vault_visible(document_id, ?, version)' },
  { file: 'agenda', table: 'agenda_activity', where: "visibility='personal'", columns: ['id', 'kind', 'title', 'notes', 'status', 'due_on', 'starts_at', 'ends_at', 'location', 'client_id', 'case_id', 'created_at', 'updated_at'] },
  { file: 'honorarios', table: 'honorario_agreement', columns: ['id', 'client_id', 'case_id', 'title', 'notes', 'pricing', 'origin', 'category_id', 'created_at', 'cancelled_at', 'cancel_reason'] },
  { file: 'calculos', table: 'legal_calculation', columns: ['id', 'title', 'kind', 'version', 'total_cents', 'updated_at'], visible: 'created_by = ?' },
  { file: 'calculos-versoes', table: 'legal_calculation_version', columns: ['calculation_id', 'version', 'title', 'client_id', 'case_id', 'notes', 'input', 'result', 'provenance', 'created_at'], byId: false, visible: 'EXISTS (SELECT 1 FROM legal_calculation c WHERE c.office_id=legal_calculation_version.office_id AND c.id=legal_calculation_version.calculation_id AND c.created_by=?)' },
  { file: 'calculos-rascunhos', table: 'legal_calculation_draft', columns: ['id', 'title', 'kind', 'revision', 'snapshot', 'updated_at'], visible: 'user_id = ?' },
  { file: 'calculos-origens', table: 'legal_calculation_import', columns: ['id', 'kind', 'filename', 'sha256', 'extraction', 'created_at'], visible: 'user_id = ?' },
  { file: 'calculos-revisoes-de-origem', table: 'legal_calculation_review', columns: ['id', 'import_id', 'accepted', 'created_at'], visible: 'user_id = ?' },
  { file: 'calculos-documentos', table: 'legal_calculation_document', columns: ['id', 'calculation_id', 'calculation_version', 'destination', 'created_at'], visible: 'user_id = ?' },
  { file: 'propostas-honorarios', table: 'fee_quote', columns: ['id', 'title', 'client_id', 'case_id', 'version', 'pricing', 'status', 'sent_version', 'sent_at', 'created_at', 'updated_at'] },
  { file: 'propostas-honorarios-versoes', table: 'fee_quote_version', columns: ['quote_id', 'version', 'snapshot', 'created_at'], byId: false },
  { file: 'propostas-honorarios-parcelas', table: 'fee_quote_billing', columns: ['quote_id', 'component', 'agreement_id', 'amount_cents', 'evidence'], byId: false },
  { file: 'propostas-honorarios-envios', table: 'fee_quote_publication', columns: ['quote_id', 'version', 'client_id', 'content', 'content_sha256', 'valid_until', 'published_at'], byId: false },
  { file: 'propostas-honorarios-negociacao', table: 'fee_quote_event', columns: ['id', 'quote_id', 'client_id', 'sequence', 'kind', 'version', 'author_kind', 'body', 'proposed_total_cents', 'proposed_payment_terms', 'created_at'] },
  { file: 'propostas-honorarios-aceites', table: 'fee_quote_acceptance', columns: ['quote_id', 'version', 'client_id', 'signer_name', 'signer_email', 'acceptance_text', 'content_sha256', 'signer_ip', 'signer_user_agent', 'accepted_at'], byId: false },
  { file: 'honorarios-parcelas', table: 'honorario_installment', columns: ['id', 'agreement_id', 'number', 'due_on', 'amount_cents'] },
  { file: 'honorarios-recebimentos', table: 'honorario_receipt', columns: ['id', 'installment_id', 'account_id', 'amount_cents', 'received_on', 'method', 'notes', 'created_at'] },
  { file: 'honorarios-estornos', table: 'honorario_receipt_reversal', columns: ['receipt_id', 'reason', 'created_at'], byId: false },
  { file: 'honorarios-cobrancas-asaas', table: 'asaas_payment', columns: ['id', 'installment_id', 'environment', 'state', 'provider_payment_id', 'provider_status', 'amount_cents', 'due_on', 'invoice_url', 'created_at', 'updated_at'] },
  { file: 'financeiro-contas', table: 'finance_account', columns: ['id', 'name', 'kind', 'institution', 'initial_balance_cents', 'initial_balance_on', 'is_default', 'archived_at', 'created_at', 'updated_at'] },
  { file: 'financeiro-categorias', table: 'finance_category', columns: ['id', 'name', 'kind', 'dre_group', 'sort_order', 'archived_at', 'created_at'] },
  { file: 'financeiro-recorrencias', table: 'finance_recurrence', columns: ['id', 'kind', 'description', 'counterparty', 'category_id', 'account_id', 'client_id', 'case_id', 'amount_cents', 'frequency', 'anchor_day', 'starts_on', 'ends_on', 'total_occurrences', 'generated_count', 'next_due_on', 'reimbursable', 'notes', 'active', 'created_at', 'updated_at'] },
  { file: 'financeiro-lancamentos', table: 'finance_entry', columns: ['id', 'kind', 'description', 'counterparty', 'category_id', 'account_id', 'client_id', 'case_id', 'recurrence_id', 'occurrence_number', 'due_on', 'competence_on', 'amount_cents', 'reimbursable', 'reimbursement_status', 'reimbursement_agreement_id', 'written_off_at', 'write_off_reason', 'receipt_document_id', 'asaas_payment_id', 'notes', 'created_at', 'updated_at', 'cancelled_at', 'cancel_reason'] },
  { file: 'financeiro-baixas', table: 'finance_settlement', columns: ['id', 'entry_id', 'account_id', 'amount_cents', 'settled_on', 'method', 'notes', 'created_at'] },
  { file: 'financeiro-estornos', table: 'finance_settlement_reversal', columns: ['settlement_id', 'reason', 'created_at'], byId: false },
  { file: 'financeiro-transferencias', table: 'finance_transfer', columns: ['id', 'from_account_id', 'to_account_id', 'amount_cents', 'transferred_on', 'notes', 'created_at', 'cancelled_at', 'cancel_reason'] },
  { file: 'conversas-justisia', table: 'ai_conversation', columns: ['id', 'title', 'messages', 'created_at', 'updated_at'] },
  { file: 'documentos-justisia', table: 'ai_artifact', columns: ['id', 'title', 'content', 'status', 'version', 'created_at', 'updated_at'] },
  { file: 'instrucoes-justisia', table: 'agent_instruction', columns: ['id', 'title', 'content', 'applies_to', 'enabled', 'created_at', 'updated_at'] },
  { file: 'pesquisas', table: 'research_search', columns: ['id', 'theme', 'filters_json', 'created_at'] },
  { file: 'pesquisas-web', table: 'research_web_search', columns: ['id', 'query', 'mode', 'results_json', 'created_at'] },
  { file: 'pesquisa-perfis-de-caso', table: 'research_case_profile', columns: ['case_id', 'version', 'legal_question', 'objective', 'thesis', 'documented_facts_json', 'alleged_facts_json', 'gaps_json', 'updated_at'], byId: false },
  { file: 'pesquisa-referencias', table: 'research_case_reference', columns: ['id', 'case_id', 'material_version_id', 'purpose', 'notes', 'created_at', 'updated_at'], where: 'deleted_at IS NULL' },
  { file: 'pesquisa-avaliacoes', table: 'research_case_assessment', columns: ['id', 'case_id', 'material_version_id', 'status', 'result_json', 'reason', 'created_at'] },
  { file: 'processos', table: 'judicial_case_link', columns: ['id', 'case_id', 'cnj_number', 'native_number', 'degree', 'confirmation', 'status', 'created_at'] },
  { file: 'publicacoes', table: 'judicial_publication', columns: ['id', 'link_id', 'cnj_number', 'edition', 'page', 'body', 'made_available_on', 'published_on', 'created_at'] },
  { file: 'whatsapp-conversas', table: 'whatsapp_thread', columns: ['id', 'participant_name', 'last_message_at'] },
  { file: 'whatsapp-mensagens', table: 'whatsapp_message', columns: ['id', 'thread_id', 'direction', 'text', 'status', 'created_at'] },
  { file: 'portal-cliente-acessos', table: 'client_portal_access', columns: ['id', 'client_id', 'email', 'accepted_at', 'revoked_at', 'last_access_at', 'invite_sent_at', 'invite_delivery', 'created_at', 'updated_at'] },
  { file: 'portal-cliente-arquivos', table: 'client_portal_file', columns: ['id', 'client_id', 'kind', 'installment_id', 'task_id', 'name', 'mime_type', 'byte_size', 'sha256', 'created_at', 'revoked_at'] },
  { file: 'portal-cliente-cobrancas', table: 'client_portal_charge', columns: ['client_id', 'installment_id', 'published_at'], byId: false },
  { file: 'portal-cliente-assinaturas', table: 'portal_signature_request', columns: ['id', 'client_id', 'file_id', 'title', 'message', 'state', 'document_sha256', 'requested_at', 'first_viewed_at', 'signed_at', 'signer_access_id', 'signer_name', 'signer_email', 'acceptance_text', 'signed_sha256', 'signer_ip', 'signer_user_agent', 'cancelled_at'] },
  { file: 'assinaturas-envelopes', table: 'sign_envelope', columns: ['id', 'client_id', 'case_id', 'portal_access_id', 'title', 'source_pdf_filename', 'source_pdf_sha256', 'source_pdf_pages', 'source_pdf_size', 'status', 'version', 'created_by', 'created_at', 'updated_at', 'expires_at', 'sent_at', 'completed_at', 'declined_at', 'voided_at', 'void_reason', 'expired_at', 'deleted_at', 'vault_signed_document_id', 'vault_certificate_document_id', 'vault_archived_at'] },
  { file: 'assinaturas-signatarios', table: 'sign_signer', byEnvelope: true, columns: ['id', 'envelope_id', 'name', 'email', 'role', 'sign_order', 'status', 'portal_access_id', 'signed_at', 'declined_at', 'decline_reason', 'signer_ip', 'signer_user_agent'] },
  { file: 'assinaturas-campos', table: 'sign_field', byEnvelope: true, columns: ['id', 'envelope_id', 'signer_id', 'page', 'type', 'x', 'y', 'width', 'height', 'required', 'value', 'checked', 'input_method', 'image_sha256', 'image_size', 'submitted_at'] },
  { file: 'assinaturas-copias', table: 'sign_copy_recipient', byEnvelope: true, columns: ['id', 'envelope_id', 'name', 'email'] },
  { file: 'assinaturas-auditoria', table: 'sign_audit_event', byEnvelope: true, columns: ['id', 'office_id', 'envelope_id', 'sequence', 'event', 'actor_type', 'actor_email', 'ip_address', 'user_agent', 'metadata', 'created_at', 'prev_hash', 'hash'] },
  { file: 'assinaturas-finalizacao', table: 'sign_finalization_job', columns: ['id', 'envelope_id', 'status', 'signing_time', 'finished_at', 'signed_pdf_sha256', 'signed_pdf_size', 'certificate_sha256', 'certificate_size', 'recipient_certificate_sha256', 'recipient_certificate_size'] },
  { file: 'portal-cliente-mensagens', table: 'portal_message', columns: ['id', 'client_id', 'sender_kind', 'sender_user_id', 'body', 'created_at', 'read_at'] },
  { file: 'portal-cliente-pendencias', table: 'portal_task', columns: ['id', 'client_id', 'title', 'description', 'due_on', 'wants_file', 'state', 'created_at', 'updated_at', 'done_at', 'cancelled_at'] },
  { file: 'creditos', table: 'credit_entry', columns: ['id', 'kind', 'amount', 'balance_after', 'description', 'created_at'] },
  // The office's own audit trail, with full addresses: it is the person's own record (frente 7).
  { file: 'auditoria', table: 'office_audit_event', columns: ['id', 'occurred_at', 'actor_kind', 'actor_user_id', 'action', 'category', 'sensitivity', 'resource_kind', 'resource_id', 'resource_label', 'case_id', 'outcome', 'ip_address', 'region', 'user_agent', 'device_id', 'details'] },
  { file: 'pagamentos', table: 'billing_checkout', columns: ['id', 'amount', 'status', 'receipt_url', 'created_at', 'paid_at', 'period_start', 'period_end'] },
];

const PAGE = 200;
const UNPAGED_LIMIT = 50_000;
const encoder = new TextEncoder();

/** One record per line, read a page at a time so a large history never sits whole in memory. */
function jsonLines(owner: { officeId: string; userId: string }, spec: Export): ReadableStream<Uint8Array> {
  const columns = spec.columns.map(column => `"${column}"`).join(',');
  const where = ['office_id = ?', spec.where, spec.visible].filter(Boolean).join(' AND ');
  const scope = spec.visible ? [owner.officeId, owner.userId] : [owner.officeId];
  const order = spec.byEnvelope ? 'envelope_id,id' : 'id';
  const cursor = spec.byEnvelope ? '(envelope_id,id) > (?,?)' : 'id > ?';
  let after: string[] = [];
  let done = false;
  return new ReadableStream({
    async pull(controller) {
      if (done) { controller.close(); return; }
      const rows = spec.byId === false
        ? await database.prepare(`SELECT ${columns} FROM ${spec.table} WHERE ${where} LIMIT ${UNPAGED_LIMIT}`).all<Record<string, unknown>>(...scope)
        : await database.prepare(`SELECT ${columns} FROM ${spec.table} WHERE ${where}${after.length ? ` AND ${cursor}` : ''} ORDER BY ${order} LIMIT ${PAGE}`)
          .all<Record<string, unknown>>(...scope, ...after);
      if (rows.length) controller.enqueue(encoder.encode(rows.map(row => JSON.stringify(row)).join('\n') + '\n'));
      if (spec.byId === false || rows.length < PAGE) done = true;
      else {
        const last = rows[rows.length - 1];
        after = spec.byEnvelope ? [String(last.envelope_id), String(last.id)] : [String(last.id)];
      }
      if (done) controller.close();
    },
  });
}

/** A path segment that every unzip tool accepts, in the person's own words where possible. */
export function safeSegment(name: string, fallback: string) {
  const clean = name.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim().slice(0, 120);
  return clean || fallback;
}

const README = (officeName: string, exportedAt: string) => `Exportação da Justisia — ${officeName}
Gerada em ${exportedAt}.

dados/   Um arquivo JSON Lines por tipo de registro (um registro por linha), com os
         identificadores que ligam clientes, casos, pastas, documentos, portal do
         cliente e honorários.
cofre/   O arquivo original atual de cada documento do Cofre, por caso. A Biblioteca
         fica em cofre/Biblioteca. Versões anteriores estão listadas em
         dados/documentos-versoes.jsonl. A trilha de auditoria do escritório (acessos,
         downloads, compartilhamentos, exclusões e ações da Justisia) está em
         dados/auditoria.jsonl, com os endereços IP completos.
portal/  Os arquivos ativos do Portal do cliente (publicados pelo escritório e enviados
         pelo cliente), por cliente. Arquivos retirados constam com revoked_at em
         dados/portal-cliente-arquivos.jsonl e não têm cópia em portal/.
assinaturas/  O PDF assinado e os certificados de cada envelope concluído.
memoria-justisia.md   A memória de trabalho da Justisia sobre você, quando existir.

Não fazem parte da exportação: senhas, tokens e credenciais de integrações, índices de
busca e textos extraídos (podem ser gerados de novo a partir dos originais), registros
técnicos e dados de casos de outros escritórios em que você participa.
`;

export type ExportEntry = { name: string; input: string | ReadableStream<Uint8Array>; lastModified?: Date };

export async function* officeExportEntries(owner: { officeId: string; userId: string }): AsyncGenerator<ExportEntry> {
  const office = await database.prepare('SELECT name FROM office WHERE id=?').get<{ name: string }>(owner.officeId);
  yield { name: 'LEIA-ME.txt', input: README(office?.name ?? 'Escritório', new Date().toISOString()) };
  for (const spec of EXPORTS) yield { name: `dados/${spec.file}.jsonl`, input: jsonLines(owner, spec) };
  const memory = await readMemory(owner).catch(() => ({ memory: '' }));
  if (memory.memory.trim()) yield { name: 'memoria-justisia.md', input: memory.memory };

  const cases = new Map((await database.prepare('SELECT id, name FROM vault_case WHERE office_id=? AND deleted_at IS NULL')
    .all<{ id: string; name: string }>(owner.officeId)).map(row => [row.id, safeSegment(row.name, row.id)]));
  const storage = await objectStorage();
  const used = new Set<string>();
  let after = '';
  while (true) {
    const documents = await database.prepare(`SELECT id, case_id AS "caseId", original_name AS name, stored_name AS "storedName", updated_at AS "updatedAt"
      FROM vault_document WHERE office_id=? AND deleted_at IS NULL AND lume_vault_visible(id, ?) AND id > ? ORDER BY id LIMIT ?`)
      .all<{ id: string; caseId: string | null; name: string; storedName: string; updatedAt: string | Date }>(owner.officeId, owner.userId, after, PAGE);
    for (const document of documents) {
      const folder = document.caseId ? cases.get(document.caseId) ?? document.caseId : 'Biblioteca';
      let path = `cofre/${folder}/${safeSegment(document.name, document.id)}`;
      // Two documents may share a name; the second keeps both by naming itself after its id.
      if (used.has(path.toLowerCase())) path = `cofre/${folder}/${document.id.slice(0, 8)}-${safeSegment(document.name, document.id)}`;
      used.add(path.toLowerCase());
      try {
        const input = storage.getStream ? await storage.getStream(document.storedName) : new Blob([new Uint8Array(await storage.get(document.storedName))]).stream();
        yield { name: path, input, lastModified: new Date(document.updatedAt) };
      } catch (error) {
        // One unreadable original must not cost the person the rest of the export; it says which.
        if (!(error instanceof StorageError)) throw error;
        yield { name: `${path}.indisponivel.txt`, input: `O original de "${document.name}" (${document.id}) não pôde ser lido nesta exportação. Tente exportar de novo ou baixe o documento pelo Cofre.\n` };
      }
    }
    if (documents.length < PAGE) break;
    after = documents.at(-1)!.id;
  }

  const clients = new Map((await database.prepare('SELECT id, name FROM crm_client WHERE office_id=?')
    .all<{ id: string; name: string }>(owner.officeId)).map(row => [row.id, safeSegment(row.name, row.id)]));
  let portalAfter = '';
  while (true) {
    const files = await database.prepare(`SELECT id, client_id AS "clientId", name, storage_key AS "storageKey", created_at AS "createdAt"
      FROM client_portal_file WHERE office_id=? AND revoked_at IS NULL AND id > ? ORDER BY id LIMIT ?`)
      .all<{ id: string; clientId: string; name: string; storageKey: string; createdAt: string | Date }>(owner.officeId, portalAfter, PAGE);
    for (const file of files) {
      const folder = clients.get(file.clientId) ?? file.clientId;
      let path = `portal/${folder}/${safeSegment(file.name, file.id)}`;
      if (used.has(path.toLowerCase())) path = `portal/${folder}/${file.id.slice(0, 8)}-${safeSegment(file.name, file.id)}`;
      used.add(path.toLowerCase());
      try {
        const input = storage.getStream ? await storage.getStream(file.storageKey) : new Blob([new Uint8Array(await storage.get(file.storageKey))]).stream();
        yield { name: path, input, lastModified: new Date(file.createdAt) };
      } catch (error) {
        if (!(error instanceof StorageError)) throw error;
        yield { name: `${path}.indisponivel.txt`, input: `O arquivo "${file.name}" (${file.id}) do Portal do cliente não pôde ser lido nesta exportação. Tente exportar de novo ou baixe pelo portal.\n` };
      }
    }
    if (files.length < PAGE) break;
    portalAfter = files.at(-1)!.id;
  }

  let envelopeAfter = '';
  while (true) {
    const envelopes = await database.prepare(`SELECT ${envelopeColumns} FROM sign_envelope
      WHERE office_id=? AND status='completed' AND id>? ORDER BY id LIMIT ?`).all<Envelope>(owner.officeId, envelopeAfter, PAGE);
    for (const envelope of envelopes) {
      const folder = `assinaturas/${envelope.id}`;
      for (const [kind, filename] of [
        ['signed', 'documento-assinado.pdf'], ['certificate', 'certificado-interno.pdf'], ['recipient-certificate', 'certificado.pdf'],
      ] as const) {
        try {
          const file = await readSignEnvelopeFile(database, envelope, kind);
          yield { name: `${folder}/${filename}`, input: new Blob([new Uint8Array(file.bytes)]).stream(),
            lastModified: new Date(envelope.completed_at ?? envelope.updated_at) };
        } catch (error) {
          if (!(error instanceof StorageError) && !(error instanceof Error && 'code' in error && typeof error.code === 'string' && error.code.startsWith('SIGN_'))) throw error;
          yield { name: `${folder}/${filename}.indisponivel.txt`, input: `Não foi possível conferir ou ler o arquivo ${filename} nesta exportação.\n` };
        }
      }
      envelopeAfter = envelope.id;
    }
    if (envelopes.length < PAGE) break;
  }
}
