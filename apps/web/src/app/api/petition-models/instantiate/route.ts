import { apiError, apiWorkspace, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { instantiatePetitionModel } from '@/lib/petition-models/service';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const context = workspaceContext(await apiWorkspace(request, true));
    return Response.json(await instantiatePetitionModel(context, await limitedJson(request)), { status: 201 });
  } catch (error) { return apiError(error); }
}
