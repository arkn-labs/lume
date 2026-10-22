import { database } from '@/lib/database';
import { ApiError, apiError, apiWorkspace } from '@/lib/workspace-api';
import { recordAudit } from '@/lib/office-audit/record';
import { auditRequestFrom } from '@/lib/office-audit/request';
import { endSession } from '@/lib/office-audit/sessions';

export const runtime = 'nodejs';

/** Ends another of the person's sessions. This one ends with "Sair", which also clears the cookie. */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    // Any role may end its own sessions; the origin check still applies, as for any write.
    const { user, office, session } = await apiWorkspace(request, true);
    const id = (await context.params).id;
    if (id === session.id) throw new ApiError(400, 'Para encerrar esta sessão, use Sair.');
    const ended = await endSession(user.id, id);
    if (!ended) throw new ApiError(404, 'Sessão não encontrada.');
    await recordAudit(database, { officeId: office.officeId, action: 'auth.session_revoked', actorKind: 'owner', actorUserId: user.id, sessionId: session.id ?? null,
      resource: { kind: 'session', id, label: ended.device }, request: auditRequestFrom(request.headers) });
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}
