import { apiError, apiWorkspace } from '@/lib/workspace-api';
import { BillingError } from '@/lib/billing/office-billing';
import { cancelOfficeSubscription, startOfficeSubscription } from '@/lib/billing/platform-billing';

const noStore = { 'Cache-Control': 'private, no-store' };

function failure(error: unknown) {
  const response = error instanceof BillingError ? Response.json({ error: error.message }, { status: error.status }) : apiError(error);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

/** Opens the Asaas checkout of the office's monthly card subscription. */
export async function POST(request: Request) {
  try {
    const { user, office } = await apiWorkspace(request, true);
    return Response.json(await startOfficeSubscription({ officeId: office.officeId, userId: user.id, email: user.email, name: user.name }), { headers: noStore });
  } catch (error) { return failure(error); }
}

/** Cancels the office's active subscription; the paid time stays until it ends. */
export async function DELETE(request: Request) {
  try {
    const { user, office } = await apiWorkspace(request, true);
    await cancelOfficeSubscription(office.officeId, user.id);
    return Response.json({ success: true }, { headers: noStore });
  } catch (error) { return failure(error); }
}
