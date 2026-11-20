import { z } from 'zod';
import { apiError, apiWorkspace } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { officePortalOverview } from '@/lib/client-portal/office-overview';
import { PORTAL_OVERVIEW_MAX_LIMIT, portalOverviewQueryInput } from '@/lib/client-portal/overview-contracts';

const overviewSearchParams = z.object({
  since: z.string().optional(),
  limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(PORTAL_OVERVIEW_MAX_LIMIT)).optional(),
});

export async function GET(request: Request) {
  try {
    const context = { ...workspaceContext(await apiWorkspace(request)), signal: request.signal };
    const { searchParams } = new URL(request.url);
    const parsed = overviewSearchParams.parse({
      since: searchParams.has('since') ? (searchParams.get('since') ?? '') : undefined,
      limit: searchParams.has('limit') ? (searchParams.get('limit') ?? '') : undefined,
    });
    const query = portalOverviewQueryInput.parse(parsed);
    const overview = await officePortalOverview(context, query);
    return Response.json(overview, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return apiError(error);
  }
}
