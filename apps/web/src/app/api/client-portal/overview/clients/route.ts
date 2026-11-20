import { apiError, apiWorkspace } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { officePortalClientStatuses } from '@/lib/client-portal/office-overview';
import { portalClientIdsInput } from '@/lib/client-portal/overview-contracts';

function parseClientIds(searchParams: URLSearchParams): string[] | undefined {
  if (!searchParams.has('ids')) return undefined;
  const rawValues = searchParams.getAll('ids');
  if (rawValues.length === 1 && rawValues[0].trim() === '') return [];
  const tokens = rawValues.flatMap(value => value.split(',').map(token => token.trim()));
  return portalClientIdsInput.parse(tokens);
}

export async function GET(request: Request) {
  try {
    const context = { ...workspaceContext(await apiWorkspace(request)), signal: request.signal };
    const ids = parseClientIds(new URL(request.url).searchParams);
    const statuses = await officePortalClientStatuses(context, ids);
    return Response.json(statuses, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return apiError(error);
  }
}
