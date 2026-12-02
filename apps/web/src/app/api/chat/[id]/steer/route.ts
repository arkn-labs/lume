import { z } from 'zod';
import { database } from '@/lib/database';
import { apiWorkspace, apiError, ApiError, limitedJson } from '@/lib/workspace-api';
import { steerChatRun } from '@/lib/chat-run';

export const runtime = 'nodejs';
type Context = { params: Promise<{ id: string }> };

const steerSchema = z.object({
  id: z.string().min(1).max(128),
  text: z.string().trim().min(1).max(20000),
});

/**
 * Steering: an instruction for the turn already running in this conversation. It waits in the
 * run's mailbox and enters the prompt at the next model call (chat-steering.ts). With no turn in
 * flight the page sends the same words as a normal message instead.
 */
export async function POST(request: Request, context: Context) {
  try {
    const { user, office } = await apiWorkspace(request, true);
    const id = (await context.params).id;
    const owned = await database.prepare('SELECT 1 AS found FROM ai_conversation WHERE id=? AND office_id=? AND user_id=?').get(id, office.officeId, user.id);
    if (!owned) throw new ApiError(404, 'Conversa não encontrada.');
    const parsed = steerSchema.safeParse(await limitedJson(request, 64_000));
    if (!parsed.success) throw new ApiError(400, 'Escreva uma instrução de até 20 mil caracteres.');
    if (!await steerChatRun(id, parsed.data)) throw new ApiError(409, 'A Justisia não está respondendo nesta conversa agora.');
    return Response.json({ queued: true });
  } catch (e) { return apiError(e); }
}
