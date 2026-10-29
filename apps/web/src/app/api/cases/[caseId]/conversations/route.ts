import { apiPersonalWorkspace, apiError } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { listCaseConversations } from '@/lib/application/conversations-service';

type Context = { params: Promise<{ caseId: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const workspace = await apiPersonalWorkspace(request);
    const result = await listCaseConversations(workspaceContext(workspace), (await context.params).caseId);
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return apiError(error);
  }
}
