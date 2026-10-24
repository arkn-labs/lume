import { z } from 'zod';
import { apiError, limitedJson } from '@/lib/workspace-api';
import { apiClientPortal } from '@/lib/client-portal/http';
import { signPortalDocument } from '@/lib/client-portal/signatures';
import { auditRequestFrom } from '@/lib/office-audit/request';
/** The client's acceptance. The address and the browser come from the request, as the edge vouches for them. */
export async function POST(request: Request, { params }: { params: Promise<{ accessId: string; requestId: string }> }) {
  try {
    const context = await apiClientPortal(request, true);
    const { accessId, requestId } = await params;
    return Response.json(await signPortalDocument(context, accessId, z.string().uuid().parse(requestId), await limitedJson(request, 4096), auditRequestFrom(request.headers)));
  } catch (error) { return apiError(error); }
}
