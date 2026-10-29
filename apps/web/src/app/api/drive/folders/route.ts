import { apiError, apiWorkspace, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { createDriveFolder } from '@/lib/application/drive-service';
import { driveFolderCreate } from '@/lib/drive';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const context = workspaceContext(await apiWorkspace(request, true));
    const body = driveFolderCreate.parse(await limitedJson(request, 4_000));
    return Response.json({ folder: await createDriveFolder(context, body) }, { status: 201 });
  } catch (error) { return apiError(error); }
}
