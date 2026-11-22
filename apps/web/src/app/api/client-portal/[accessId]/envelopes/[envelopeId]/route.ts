import { apiClientPortal } from '@/lib/client-portal/http';
import { scheduleSignWork } from '@/lib/sign/background';
import { SIGN_ACTION_BODY_LIMIT } from '@/lib/sign/contracts';
import { portalSignRoute, signJson } from '@/lib/sign/http';
import { actOnPortalSignEnvelope, getPortalSignEnvelope } from '@/lib/sign/portal';
import { limitedJson } from '@/lib/workspace-api';

type Params = { params: Promise<{ accessId: string; envelopeId: string }> };

export function GET(request: Request, { params }: Params) {
  return portalSignRoute(request, async () => {
    const context = await apiClientPortal(request);
    const { accessId, envelopeId } = await params;
    return signJson(await getPortalSignEnvelope(context, accessId, envelopeId));
  });
}

export function POST(request: Request, { params }: Params) {
  return portalSignRoute(request, async () => {
    const context = await apiClientPortal(request, true);
    const { accessId, envelopeId } = await params;
    return signJson(await actOnPortalSignEnvelope(context, accessId, envelopeId,
      await limitedJson(request, SIGN_ACTION_BODY_LIMIT), scheduleSignWork));
  });
}
