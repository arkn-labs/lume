import { apiError, apiWorkspace } from '@/lib/workspace-api';
import { activityPeople, activitySummary, listActivity, parseActivityFilters } from '@/lib/office-audit/query';

export const runtime = 'nodejs';

/**
 * The office's activity, a page at a time (docs/plano-auditoria-escritorio.md, frente 5). The
 * office is the session's; the first page also brings the 7-day summary and the people filter.
 */
export async function GET(request: Request) {
  try {
    const { office } = await apiWorkspace(request);
    const filters = parseActivityFilters(new URL(request.url).searchParams);
    const page = await listActivity(office.officeId, filters);
    const first = !filters.cursor;
    const [summary, people] = first ? await Promise.all([activitySummary(office.officeId), activityPeople(office.officeId)]) : [null, null];
    return Response.json({ ...page, ...(first ? { summary, people } : {}) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}
