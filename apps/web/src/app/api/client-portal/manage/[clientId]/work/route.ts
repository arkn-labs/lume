import { apiWorkspace, apiError } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import * as contract from '@/lib/client-portal/contracts';
import { portalWork } from '@/lib/client-portal/work';
export async function GET(request: Request, { params }: { params: Promise<{ clientId: string }> }) {
  try { return Response.json(await portalWork(workspaceContext(await apiWorkspace(request)), contract.clientId.parse((await params).clientId)), { headers: { 'Cache-Control': 'private, no-store' } }); }
  catch (error) { return apiError(error); }
}
