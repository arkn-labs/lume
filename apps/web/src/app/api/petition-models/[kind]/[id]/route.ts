import { apiError, apiWorkspace, ApiError, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { getPetitionModel, updatePetitionModel } from '@/lib/petition-models/service';

export const runtime = 'nodejs';
type RouteContext = { params: Promise<{ kind: string; id: string }> };

export async function GET(request: Request, route: RouteContext) {
  try {
    const context = workspaceContext(await apiWorkspace(request));
    const params = await route.params;
    const version = new URL(request.url).searchParams.get('version') ?? undefined;
    return Response.json(await getPetitionModel(context, { ...params, version }), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}

export async function PUT(request: Request, route: RouteContext) {
  try {
    const context = workspaceContext(await apiWorkspace(request, true));
    const { kind, id } = await route.params;
    if (kind !== 'own') throw new ApiError(400, 'Duplique a base para editar seu próprio modelo.');
    return Response.json(await updatePetitionModel(context, id, await limitedJson(request, 700_000)));
  } catch (error) { return apiError(error); }
}
