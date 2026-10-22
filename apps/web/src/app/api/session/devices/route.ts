import { apiError, apiWorkspace } from '@/lib/workspace-api';
import { listOpenSessions } from '@/lib/office-audit/sessions';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const { user, session } = await apiWorkspace(request);
    return Response.json({ sessions: await listOpenSessions(user.id, session.id) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}
