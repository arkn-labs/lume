import { apiWorkspace, apiError } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { jsonWithEtag } from '@/lib/http-etag';
import { getOabState } from '@/lib/judicial/oab-service';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  try {
    // apiWorkspace uses getSession({disableRefresh:true}); polling does not prolong idle sessions.
    const workspace = await apiWorkspace(request, false);
    const result = await getOabState({ ...workspaceContext(workspace), signal: request.signal });
    return jsonWithEtag(request, result);
  } catch (error) {
    const response = apiError(error);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
}
