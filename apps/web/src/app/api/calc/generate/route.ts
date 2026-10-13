import { calcApiError } from '@/lib/calc/api-error';
import { apiWorkspace, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { generateInput } from '@/lib/calc/contracts';
import { generateInstallments } from '@/lib/calc/service';

export async function POST(request: Request) {
  try {
    const workspace = await apiWorkspace(request, false);
    const input = generateInput.parse(await limitedJson(request));
    return Response.json(await generateInstallments(workspaceContext(workspace), input), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return calcApiError(error); }
}
