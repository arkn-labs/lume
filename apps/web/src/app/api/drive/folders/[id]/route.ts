import { apiError, apiWorkspace, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { deleteDriveFolder, updateDriveFolder } from '@/lib/application/drive-service';
import { driveFolderUpdate } from '@/lib/drive';

export const runtime = 'nodejs';

type Context = { params: Promise<{ id: string }> };

/** Rename (`name`) and/or move (`parentId`, `null` for the root of Meu Drive). */
export async function PATCH(request: Request, { params }: Context) {
  try {
    const context = workspaceContext(await apiWorkspace(request, true));
    const body = driveFolderUpdate.parse(await limitedJson(request, 4_000));
    return Response.json({ folder: await updateDriveFolder(context, (await params).id, body) });
  } catch (error) { return apiError(error); }
}

/** Only an empty folder is removed. */
export async function DELETE(request: Request, { params }: Context) {
  try {
    const context = workspaceContext(await apiWorkspace(request, true));
    await deleteDriveFolder(context, (await params).id);
    return new Response(null, { status: 204 });
  } catch (error) { return apiError(error); }
}
