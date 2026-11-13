import { apiError, apiWorkspace } from '@/lib/workspace-api';
import { usageMeter } from '@/lib/billing/usage';

export const runtime = 'nodejs';

/** The meter the web's Perfil shows under "Uso", for the native app: a share of the limit, never amounts. */
export async function GET(request: Request) {
  try {
    const { user, office } = await apiWorkspace(request);
    return Response.json({ meter: await usageMeter(office.officeId, user.id) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}
