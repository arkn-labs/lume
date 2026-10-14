import { apiPersonalWorkspace, apiError, ApiError } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { searchChatMentions } from '@/lib/chat-mentions';

export async function GET(request: Request) {
  try {
    const workspace = await apiPersonalWorkspace(request);
    const url = new URL(request.url);
    const query = url.searchParams.get('q') ?? '';
    if (query.length > 120) throw new ApiError(400, 'Busque com até 120 caracteres.');
    const caseId = url.searchParams.get('caseId') ?? undefined;
    const items = await searchChatMentions(
      { ...workspaceContext(workspace), signal: request.signal },
      query,
      { caseId },
    );
    return Response.json({ items }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const response = apiError(error);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
}
