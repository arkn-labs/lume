import { apiError, apiWorkspace, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { moveDriveItem } from '@/lib/application/drive-service';
import { driveItemMove } from '@/lib/drive';

export const runtime = 'nodejs';

/** `{ kind: 'file' | 'lume-document', id, folderId }`; `folderId: null` is the root of Meu Drive. */
export async function POST(request: Request) {
  try {
    const context = workspaceContext(await apiWorkspace(request, true));
    const body = driveItemMove.parse(await limitedJson(request, 4_000));
    return Response.json({ item: await moveDriveItem(context, body) });
  } catch (error) { return apiError(error); }
}
