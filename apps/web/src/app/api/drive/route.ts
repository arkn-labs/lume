import { apiError, apiWorkspace } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { listDrive } from '@/lib/application/drive-service';
import { driveListQuery } from '@/lib/drive';

export const runtime = 'nodejs';

/** One shape for every tab: `{ path, folders, items, hasMore, nextCursor }`. The office comes from the session. */
export async function GET(request: Request) {
  try {
    const context = workspaceContext(await apiWorkspace(request));
    const params = new URL(request.url).searchParams;
    const query = driveListQuery.parse({
      tab: params.get('tab') ?? undefined,
      folderId: params.get('folderId') || undefined,
      cursor: params.get('cursor') ?? undefined,
      limit: params.get('limit') ?? undefined,
    });
    return Response.json(await listDrive(context, query));
  } catch (error) { return apiError(error); }
}
