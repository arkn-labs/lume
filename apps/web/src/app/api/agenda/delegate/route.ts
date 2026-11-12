import { delegateTask } from '@/lib/application/task-delegation';
import { workspaceContext } from '@/lib/application/context';
import { apiWorkspace, apiError, limitedJson } from '@/lib/workspace-api';
import { database } from '@/lib/database';
import { assertAiNoticeAccepted } from '@/lib/legal-acceptance';

/** Hands the task to the Lume in a conversation of its own, so it asks for the AI notice as the chat does. */
export async function POST(request: Request) {
  try {
    const workspace = await apiWorkspace(request, true);
    await assertAiNoticeAccepted(database, workspace.user.id);
    return Response.json(await delegateTask(workspaceContext(workspace), await limitedJson(request, 2_000)), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}
