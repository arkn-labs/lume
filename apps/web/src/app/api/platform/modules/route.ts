import { z } from 'zod';
import { ApiError } from '@/lib/api-error';
import { requirePlatformRequest } from '@/lib/platform';
import { platformErrorResponse, readPlatformJson } from '@/lib/platform-core';
import { setModulePrice } from '@/lib/billing/modules';

const command = z.strictObject({ module: z.string().min(1).max(40), priceCents: z.number().int() });

/** What a month of an extra module costs from now on; checkouts already opened keep their price. */
export async function PUT(request: Request) {
  try {
    const { user } = await requirePlatformRequest(request, { mutation: true });
    const body = await readPlatformJson(request, command);
    return Response.json(await setModulePrice(user.id, body.module, body.priceCents));
  } catch (error) {
    if (error instanceof ApiError) return Response.json({ error: error.message }, { status: error.status });
    return platformErrorResponse(error);
  }
}
