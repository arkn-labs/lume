import { apiError, apiWorkspace } from '@/lib/workspace-api';
import { workingMemoryView } from '@/lib/agent-memory';
import { honchoCard } from '@/lib/honcho-memory';

export const runtime = 'nodejs';

/**
 * The person's own notes and what the Lume concluded, as Perfil → Memória do Lume shows them; the native app reads
 * them here. User and office come from the session.
 */
export async function GET(request: Request) {
  try {
    const { office, user } = await apiWorkspace(request);
    const owner = { officeId: office.officeId, userId: user.id };
    const [memory, inferred] = await Promise.all([workingMemoryView(owner), honchoCard(owner)]);
    return Response.json({ memory, inferred }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}
