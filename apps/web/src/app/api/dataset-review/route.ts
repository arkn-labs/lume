import { apiWorkspace, apiError, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { exportDatasetReview, listDatasetReview, saveDatasetReview } from '@/lib/dataset-review/service';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  try {
    const context = workspaceContext(await apiWorkspace(request));
    if (new URL(request.url).searchParams.get('export') === '1') {
      return Response.json(await exportDatasetReview(context), {
        headers: { ...headers, 'Content-Disposition': 'attachment; filename="tensor-jud-dataset-corrigido.json"' },
      });
    }
    return Response.json(await listDatasetReview(context), { headers });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const context = workspaceContext(await apiWorkspace(request, true));
    return Response.json(await saveDatasetReview(context, await limitedJson(request, 260_000)), { headers });
  } catch (error) { return apiError(error); }
}
