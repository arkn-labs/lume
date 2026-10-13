import { calcApiError } from '@/lib/calc/api-error';
import { apiPersonalWorkspace, limitedFormData } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { importCalculationDocument } from '@/lib/calc/imports';
import { calcKind } from '@/lib/calc/journey-contracts';

export async function POST(request: Request) {
  try {
    const workspace = await apiPersonalWorkspace(request, true);
    const data = await limitedFormData(request, 15_100_000);
    const file = data.get('file');
    if (!(file instanceof File)) return Response.json({ error: 'Selecione o documento.' }, { status: 400 });
    return Response.json(await importCalculationDocument({ ...workspaceContext(workspace), signal: request.signal }, calcKind.parse(data.get('kind')), file), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return calcApiError(error); }
}
