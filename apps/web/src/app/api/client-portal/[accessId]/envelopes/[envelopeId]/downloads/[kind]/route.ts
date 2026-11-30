import { apiClientPortal } from '@/lib/client-portal/http';
import { portalSignRoute, signPdfResponse } from '@/lib/sign/http';
import { downloadPortalSignEnvelope, portalSignDownload } from '@/lib/sign/portal';

type Params = { params: Promise<{ accessId: string; envelopeId: string; kind: string }> };

export function GET(request: Request, { params }: Params) {
  return portalSignRoute(request, async () => {
    const context = await apiClientPortal(request);
    const { accessId, envelopeId, kind } = await params;
    const artifact = portalSignDownload.parse(kind);
    const file = await downloadPortalSignEnvelope(context, accessId, envelopeId, artifact);
    return signPdfResponse(file, artifact === 'source' && new URL(request.url).searchParams.get('inline') === '1');
  });
}
