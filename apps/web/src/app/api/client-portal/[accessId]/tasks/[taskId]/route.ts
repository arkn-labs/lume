import { z } from 'zod';
import { apiError } from '@/lib/workspace-api';
import { apiClientPortal } from '@/lib/client-portal/http';
import { completeTask } from '@/lib/client-portal/tasks';
import { auditRequestFrom } from '@/lib/office-audit/request';
/** The client marks a task as done. */
export async function POST(request: Request, { params }: { params: Promise<{ accessId: string; taskId: string }> }) {
  try {
    const context = await apiClientPortal(request, true);
    const { accessId, taskId } = await params;
    return Response.json(await completeTask(context, accessId, { taskId: z.string().uuid().parse(taskId) }, auditRequestFrom(request.headers)));
  } catch (error) { return apiError(error); }
}
