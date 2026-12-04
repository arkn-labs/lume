import { apiWorkspace, apiError } from '@/lib/workspace-api';
import { jsonWithEtag } from '@/lib/http-etag';
import { workspaceContext } from '@/lib/application/context';
import * as contract from '@/lib/client-portal/contracts';
import { requirePortalStaff } from '@/lib/client-portal/service';
import { officeThread } from '@/lib/client-portal/messages';
/** The conversation with one client of the session's office. */
export async function GET(request: Request, { params }: { params: Promise<{ clientId: string }> }) {
  try {
    const context = workspaceContext(await apiWorkspace(request));
    const clientId = contract.clientId.parse((await params).clientId);
    await requirePortalStaff(context, clientId);
    return jsonWithEtag(request, await officeThread(context, clientId));
  } catch (error) { return apiError(error); }
}
