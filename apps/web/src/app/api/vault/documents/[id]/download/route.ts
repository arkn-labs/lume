import { findVaultDocument, readVaultOriginalStream, requireVaultWorkspace, VaultHttpError } from "@/lib/vault";
import { vaultErrorResponse } from "@/lib/vault-api";
import { documentAccess } from '@/lib/collaboration/access';
import { workspaceContext, assertCapabilityAllowed } from '@/lib/application/context';
import { database } from '@/lib/database';
import { auditActorKind } from '@/lib/office-audit/capabilities';
import { recordAuditLater } from '@/lib/office-audit/record';
import { auditRequestFrom } from '@/lib/office-audit/request';

export const runtime = "nodejs";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function contentDisposition(name: string, inline = false) {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspace = await requireVaultWorkspace();
    const id = (await params).id;
    const context = await assertCapabilityAllowed(await documentAccess(workspaceContext(workspace), id), 'k5_vault_download_document');
    const document = await findVaultDocument(context.officeId, id, context.userId);
    if (!document || (context.caseScope && document.caseId !== context.caseScope.caseId)) throw new VaultHttpError(404, "Documento não encontrado.");
    const file = await readVaultOriginalStream(document);
    try { await assertCapabilityAllowed(await documentAccess(context, id), 'k5_vault_download_document'); }
    catch (error) {
      if (!Buffer.isBuffer(file)) await file.cancel().catch(() => undefined);
      throw error;
    }
    const wantsInline = new URL(request.url).searchParams.get("inline") === "1";
    const inline = wantsInline && document.mimeType === "application/pdf";
    const preview = wantsInline && (document.mimeType === "application/pdf" || document.mimeType === DOCX_MIME);
    if (!preview) {
      await recordAuditLater(database, { officeId: context.officeId, action: 'vault.document_downloaded', actorKind: auditActorKind(context), actorUserId: context.userId,
        sessionId: context.sessionId ?? null, resource: { kind: 'document', id, label: document.name, caseId: document.caseId ?? null }, request: auditRequestFrom(request.headers) });
    }
    return new Response(Buffer.isBuffer(file) ? new Uint8Array(file) : file, { headers: { "content-type": document.mimeType, "content-length": String(Buffer.isBuffer(file) ? file.length : document.byteSize), "content-disposition": contentDisposition(document.name, inline), "x-content-type-options": "nosniff", "cache-control": "private, no-store" } });
  } catch (error) { return vaultErrorResponse(error); }
}
