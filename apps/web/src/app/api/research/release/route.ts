import type { ResearchRelease } from '@k5/contracts/research/release';
import { unreleasedModules } from '@/lib/navigation';
import { apiError, apiPersonalWorkspace } from '@/lib/workspace-api';

/** Whether Pesquisa is released, for the native app: the web reads the same set to show or hide the module. */
export async function GET(request: Request) {
  try {
    await apiPersonalWorkspace(request, false);
    const body: ResearchRelease = { released: !unreleasedModules.has('research') };
    return Response.json(body, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const response = apiError(error);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
}
