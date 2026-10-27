import { onboardingUpdate } from '@/lib/onboarding-checklist';
import { onboardingState, updateOnboarding } from '@/lib/onboarding-state';
import { apiError, apiPersonalWorkspace, limitedJson } from '@/lib/workspace-api';

const noStore = { 'Cache-Control': 'private, no-store' };
const owner = (workspace: Awaited<ReturnType<typeof apiPersonalWorkspace>>) => ({ userId: workspace.user.id, officeId: workspace.office.officeId });

export async function GET(request: Request) {
  try {
    return Response.json(await onboardingState(owner(await apiPersonalWorkspace(request))), { headers: noStore });
  } catch (error) { const response = apiError(error); response.headers.set('Cache-Control', 'private, no-store'); return response; }
}

export async function PATCH(request: Request) {
  try {
    const workspace = await apiPersonalWorkspace(request, true);
    const update = onboardingUpdate.parse(await limitedJson(request, 1000));
    return Response.json(await updateOnboarding(owner(workspace), update), { headers: noStore });
  } catch (error) { const response = apiError(error); response.headers.set('Cache-Control', 'private, no-store'); return response; }
}
