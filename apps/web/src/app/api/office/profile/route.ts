import { apiError, apiPersonalWorkspace, limitedJson } from '@/lib/workspace-api';
import { getOfficeProfile, updateOfficeProfile } from '@/lib/office-profile';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

/** Reads or updates the authenticated office's structured profile (practice areas, tone, branding). */
export async function GET(request: Request) {
  try {
    const { office } = await apiPersonalWorkspace(request);
    return Response.json({ officeProfile: await getOfficeProfile(office.officeId) }, { headers });
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { office } = await apiPersonalWorkspace(request, true);
    const body = await limitedJson(request, 16_000);
    return Response.json({ officeProfile: await updateOfficeProfile(office.officeId, body) }, { headers });
  } catch (error) {
    return apiError(error);
  }
}
