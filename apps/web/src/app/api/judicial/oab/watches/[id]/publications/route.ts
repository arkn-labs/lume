import { apiWorkspace, apiError } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { jsonWithEtag } from '@/lib/http-etag';
import { oabPageInput } from '@/lib/judicial/oab-http';
import { getOabWatchPublications } from '@/lib/judicial/oab-service';
export const runtime = 'nodejs';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    // apiWorkspace uses getSession({disableRefresh:true}); polling does not prolong idle sessions.
    const workspace = await apiWorkspace(request, false);
    const context = { ...workspaceContext(workspace), signal: request.signal };
    const input = oabPageInput(request);
    const result = await getOabWatchPublications(context, (await params).id, input.cursor, input.limit);
    return jsonWithEtag(request, result);
  } catch (error) {
    const response = apiError(error);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
}
