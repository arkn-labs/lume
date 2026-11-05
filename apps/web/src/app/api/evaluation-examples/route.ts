import { apiWorkspace, apiError, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { exportUsageDataset, listUsageExamples, reviewUsageExample } from '@/lib/usage-evaluation/service';

const headers = { 'Cache-Control': 'private, no-store' };
export async function GET(request: Request) {
  try {
    const context = workspaceContext(await apiWorkspace(request));
    if (new URL(request.url).searchParams.get('export') === '1') return Response.json(await exportUsageDataset(context),
      { headers: { ...headers, 'Content-Disposition': 'attachment; filename="tensor-jud-avaliacao.json"' } });
    return Response.json({ examples: await listUsageExamples(context) }, { headers });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const context = workspaceContext(await apiWorkspace(request, true));
    return Response.json(await reviewUsageExample(context, await limitedJson(request, 8000)), { headers });
  } catch (error) { return apiError(error); }
}
