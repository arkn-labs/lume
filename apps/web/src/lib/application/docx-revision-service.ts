import 'server-only';
import { createHash } from 'node:crypto';
import { CapabilityError } from '@/lib/capabilities/errors';
import type { CapabilityInput, CapabilityOutput } from '@/lib/capabilities/contracts';
import { ownedChatAttachment } from '@/lib/chat-attachments';
import { exposeContent, observeVaultFile, personPolicy, type ContentPolicy } from '@/lib/content-policy';
import { callDxe, downloadFromDxe, dxeApiKey, DxeToolError, MAX_DOCX_BYTES, uploadToDxe } from '@/lib/docx-revision/dxe-client';
import { objectStorage } from '@/lib/storage';
import type { WorkspaceContext } from './context';
import { copyIntoVault, requireDocument } from './vault-service';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MAX_VIEW_CHARACTERS = 400_000;

type Source = { documentId?: string; attachmentId?: string };
type Resolved = { id: string; name: string; bytes: Uint8Array; policy: ContentPolicy };

function dependencies() {
  const apiKey = dxeApiKey();
  if (!apiKey) throw new CapabilityError('NOT_READY', 'A revisão de Word não está configurada neste ambiente.');
  return { apiKey };
}

/** Every call starts here: the office check runs before any byte leaves for the engine. */
async function resolveSource(context: WorkspaceContext, input: Source): Promise<Resolved> {
  if (Boolean(input.documentId) === Boolean(input.attachmentId)) throw new CapabilityError('INVALID', 'Informe documentId ou attachmentId.');
  let resolved: Resolved;
  if (input.documentId) {
    const document = await requireDocument(context, input.documentId);
    const { policy } = await observeVaultFile(context.userId, document.id);
    resolved = { id: document.id, name: document.name, policy, bytes: await (await objectStorage()).get(document.storedName) };
  } else {
    const sourceOffice = context.caseScope?.homeOfficeId ?? context.officeId;
    const attachment = await ownedChatAttachment({ officeId: sourceOffice, userId: context.userId }, input.attachmentId!);
    if (!context.conversationId || !attachment || attachment.conversation_id !== context.conversationId || !attachment.message_id)
      throw new CapabilityError('NOT_FOUND', 'Anexo indisponível nesta conversa.');
    resolved = { id: attachment.id, name: attachment.name, policy: personPolicy(attachment.name, attachment.extracted_text), bytes: await (await objectStorage()).get(attachment.storage_key) };
  }
  if (!resolved.name.toLowerCase().endsWith('.docx')) throw new CapabilityError('INVALID', 'A revisão com controle de alterações só aceita arquivo .docx.');
  if (resolved.bytes.length > MAX_DOCX_BYTES) throw new CapabilityError('INVALID', 'O arquivo excede 60 MB, o limite da revisão de Word.');
  return resolved;
}

const engineRefusal = (error: unknown) => {
  if (error instanceof DxeToolError) return new CapabilityError('INVALID', error.message);
  return error;
};

export async function readDocx(context: WorkspaceContext, input: CapabilityInput<'k5_docx_read'>): Promise<CapabilityOutput<'k5_docx_read'>> {
  const deps = dependencies();
  const source = await resolveSource(context, input);
  const part = input.part ?? 'document';
  try {
    const fileId = await uploadToDxe(source.bytes, deps);
    const { view, doc_hash: docHash } = await callDxe('dxe_read', { file_id: fileId, part }, deps);
    if (typeof view !== 'string' || typeof docHash !== 'string') throw new DxeToolError('O serviço de revisão não devolveu o documento.');
    if (view.length > MAX_VIEW_CHARACTERS) throw new CapabilityError('INVALID', 'Este documento é grande demais para revisar de uma vez nesta conversa.');
    return exposeContent({ view, docHash, part }, [source.policy]);
  } catch (error) { throw engineRefusal(error); }
}

export async function inspectDocx(context: WorkspaceContext, input: CapabilityInput<'k5_docx_inspect'>): Promise<CapabilityOutput<'k5_docx_inspect'>> {
  const deps = dependencies();
  const source = await resolveSource(context, input);
  try {
    const fileId = await uploadToDxe(source.bytes, deps);
    return exposeContent({ result: await callDxe('dxe_inspect', { file_id: fileId, what: input.what }, deps) }, [source.policy]);
  } catch (error) { throw engineRefusal(error); }
}

export async function validateDocx(context: WorkspaceContext, input: CapabilityInput<'k5_docx_validate'>): Promise<CapabilityOutput<'k5_docx_validate'>> {
  const deps = dependencies();
  const source = await resolveSource(context, input);
  const fileId = await uploadToDxe(source.bytes, deps);
  try {
    await callDxe('dxe_validate', { file_id: fileId, edits: input.edits, expect_hash: input.expectHash }, deps);
    return exposeContent({ ok: true, error: null }, [source.policy]);
  } catch (error) {
    if (error instanceof DxeToolError) return exposeContent({ ok: false, error: error.message }, [source.policy]);
    throw error;
  }
}

type Destination = { scope: 'library' | 'case'; caseId?: string; folderId?: string | null; fileName?: string };

function outputName(original: string, requested: string | undefined) {
  const base = (requested ?? `${original.replace(/\.docx$/i, '')} - revisado`).replace(/[\\/]/g, '_').replace(/\.docx$/i, '').trim();
  return `${base.slice(0, 180) || 'Documento revisado'}.docx`;
}

/** The new file inherits the source's content policy; the original stays untouched. */
async function keepResult(context: WorkspaceContext, source: Resolved, input: Destination, operation: unknown, result: Record<string, unknown>) {
  const bytes = await downloadFromDxe(result.output, dependencies());
  const warnings = Array.isArray(result.warnings) ? result.warnings.map(warning => typeof warning === 'string' ? warning : JSON.stringify(warning)) : [];
  const { document } = await copyIntoVault(context, input, {
    identity: [source.id, 'docx-revision', createHash('sha256').update(JSON.stringify(operation)).digest('hex')],
    name: outputName(source.name, input.fileName), mimeType: DOCX_MIME, extension: '.docx',
    policy: source.policy, bytes: async () => bytes,
  });
  return { document, warnings };
}

export async function saveDocx(context: WorkspaceContext, input: CapabilityInput<'k5_docx_save'>): Promise<CapabilityOutput<'k5_docx_save'>> {
  const deps = dependencies();
  const source = await resolveSource(context, input);
  try {
    const fileId = await uploadToDxe(source.bytes, deps);
    const result = await callDxe('dxe_save', { file_id: fileId, edits: input.edits, expect_hash: input.expectHash, author: input.author }, deps);
    return await keepResult(context, source, input, [input.edits, input.author, input.expectHash], result);
  } catch (error) { throw engineRefusal(error); }
}

export async function transformDocx(context: WorkspaceContext, input: CapabilityInput<'k5_docx_transform'>): Promise<CapabilityOutput<'k5_docx_transform'>> {
  const deps = dependencies();
  const source = await resolveSource(context, input);
  try {
    const fileId = await uploadToDxe(source.bytes, deps);
    const result = await callDxe('dxe_transform', { file_id: fileId, op: input.op, ...(input.ids ? { ids: input.ids } : {}), ...(input.author ? { author: input.author } : {}) }, deps);
    return await keepResult(context, source, input, [input.op, input.ids ?? null, input.author ?? null], result);
  } catch (error) { throw engineRefusal(error); }
}

export async function ensureDocxPart(context: WorkspaceContext, input: CapabilityInput<'k5_docx_ensure_part'>): Promise<CapabilityOutput<'k5_docx_ensure_part'>> {
  const deps = dependencies();
  const source = await resolveSource(context, input);
  try {
    const fileId = await uploadToDxe(source.bytes, deps);
    const result = await callDxe(input.part === 'header' ? 'dxe_ensure_header' : 'dxe_ensure_footer', { file_id: fileId, kind: input.kind }, deps);
    return await keepResult(context, source, input, [input.part, input.kind], result);
  } catch (error) { throw engineRefusal(error); }
}
