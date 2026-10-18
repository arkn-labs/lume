import { apiError, apiWorkspace, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { createPetitionModel, listPetitionModels } from '@/lib/petition-models/service';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const context = workspaceContext(await apiWorkspace(request));
    const input = Object.fromEntries(new URL(request.url).searchParams);
    return Response.json(await listPetitionModels(context, input), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const context = workspaceContext(await apiWorkspace(request, true));
    return Response.json(await createPetitionModel(context, await limitedJson(request, 700_000)), { status: 201 });
  } catch (error) { return apiError(error); }
}
