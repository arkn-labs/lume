import { findVaultDocument, getDocumentChunks, requireVaultWorkspace, VaultHttpError } from '@/lib/vault';
import { vaultErrorResponse } from '@/lib/vault-api';
import { documentAccess } from '@/lib/collaboration/access';
import { workspaceContext } from '@/lib/application/context';

export const runtime = 'nodejs';

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspace = await requireVaultWorkspace();
    const { id } = await params;
    const access = await documentAccess(workspaceContext(workspace), id);
    const document = await findVaultDocument(access.officeId, id, access.userId);
    if (!document || (access.caseScope && document.caseId !== access.caseScope.caseId)) {
      throw new VaultHttpError(404, 'Documento não encontrado.');
    }
    const url = new URL(request.url);
    const rawLimit = Number(url.searchParams.get('limit'));
    const rawOffset = Number(url.searchParams.get('offset'));
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), MAX_LIMIT) : DEFAULT_LIMIT;
    const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;
    const query = url.searchParams.get('q')?.trim() || undefined;
    const fetched = document.status === 'ready'
      ? await getDocumentChunks(access.officeId, access.userId, [id], query, { limit: limit + 1, offset })
      : [];
    const hasMore = fetched.length > limit;
    const chunks = hasMore ? fetched.slice(0, limit) : fetched;
    return Response.json(
      { chunks, hasMore, nextOffset: offset + chunks.length },
      { headers: { 'cache-control': 'private, no-store' } },
    );
  } catch (error) {
    return vaultErrorResponse(error);
  }
}
