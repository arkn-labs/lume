import { z } from 'zod';
import { ApiError } from '@/lib/api-error';
import { requirePlatformRequest } from '@/lib/platform';
import { platformErrorResponse, readPlatformJson } from '@/lib/platform-core';
import { grantModule, revokeModuleGrant } from '@/lib/billing/modules';

const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('grant'), module: z.string().min(1).max(40), until: z.string().min(1).max(40), reason: z.string().trim().min(1).max(200), requestId: z.string().uuid() }),
  z.strictObject({ action: z.literal('revoke'), grantId: z.string().min(1).max(100) }),
]);

/** A platform administrator opens an extra module for a client until a date, or ends that grant early. */
export async function POST(request: Request, { params }: { params: Promise<{ officeId: string }> }) {
  try {
    const { user } = await requirePlatformRequest(request, { mutation: true });
    const { officeId } = await params;
    const body = await readPlatformJson(request, command);
    return Response.json(body.action === 'grant' ? await grantModule(user.id, officeId, body) : await revokeModuleGrant(user.id, officeId, body.grantId));
  } catch (error) {
    if (error instanceof ApiError) return Response.json({ error: error.message }, { status: error.status });
    return platformErrorResponse(error);
  }
}
