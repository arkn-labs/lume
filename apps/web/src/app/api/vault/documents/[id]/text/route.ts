import type { VaultFileText } from '@k5/contracts/vault-case';
import { findVaultDocument, getDocumentChunks, requireVaultWorkspace, VaultHttpError } from '@/lib/vault';
import { vaultErrorResponse } from '@/lib/vault-api';
import { documentAccess } from '@/lib/collaboration/access';
import { workspaceContext, assertCapabilityAllowed } from '@/lib/application/context';
import { database } from '@/lib/database';
import { auditActorKind } from '@/lib/office-audit/capabilities';
import { recordAuditLater } from '@/lib/office-audit/record';
import { auditRequestFrom } from '@/lib/office-audit/request';

export const runtime = 'nodejs';

/**
 * The text extracted from a Cofre file, as the file page shows it under "Texto extraído"; the native app reads it
 * here. Whoever may download the original may read its text: the checks are the download route's, and opening is
 * recorded once per session, as the page does.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspace = await requireVaultWorkspace();
    const id = (await params).id;
    const context = await assertCapabilityAllowed(await documentAccess(workspaceContext(workspace), id), 'k5_vault_download_document');
    const document = await findVaultDocument(context.officeId, id, context.userId);
    if (!document || (context.caseScope && document.caseId !== context.caseScope.caseId)) throw new VaultHttpError(404, 'Documento não encontrado.');
    const chunks = document.status === 'ready'
      ? await getDocumentChunks(context.officeId, context.userId, [id]).catch(error => {
        // A new version still being read: the file is listed as ready, its text is not yet.
        if (error instanceof VaultHttpError && error.status === 409) return null;
        throw error;
      })
      : [];
    await recordAuditLater(database, { officeId: context.officeId, action: 'vault.document_opened', actorKind: auditActorKind(context), actorUserId: context.userId,
      sessionId: context.sessionId ?? null, oncePerSession: true, resource: { kind: 'document', id, label: document.name, caseId: document.caseId ?? null }, request: auditRequestFrom(request.headers) });
    const body: VaultFileText = {
      status: chunks ? document.status : 'processing',
      errorMessage: document.status === 'failed' ? document.errorMessage ?? null : null,
      passages: (chunks ?? []).map(chunk => ({ id: chunk.id, reference: chunk.stableReference, content: chunk.content })),
    };
    return Response.json(body, { headers: { 'cache-control': 'private, no-store' } });
  } catch (error) { return vaultErrorResponse(error); }
}
