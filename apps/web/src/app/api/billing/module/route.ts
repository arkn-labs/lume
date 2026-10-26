import { z } from 'zod';
import { ApiError } from '@/lib/api-error';
import { apiError, apiWorkspace, limitedJson } from '@/lib/workspace-api';
import { BillingError, startModuleCheckout } from '@/lib/billing/office-billing';

const body = z.strictObject({ module: z.string().min(1).max(40) });

/** Opens the AbacatePay checkout for one month of an extra module. */
export async function POST(request: Request) {
  try {
    const { user, office } = await apiWorkspace(request, true);
    const parsed = body.safeParse(await limitedJson(request, 1_000));
    if (!parsed.success) throw new ApiError(400, 'Escolha um dos módulos extras.');
    const result = await startModuleCheckout({ officeId: office.officeId, userId: user.id, email: user.email, name: user.name }, parsed.data.module);
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const response = error instanceof BillingError ? Response.json({ error: error.message }, { status: error.status }) : apiError(error);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
}
