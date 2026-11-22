
import { portalFileResponse } from '@/lib/client-portal/http';
import { envelopeId } from '@/lib/sign/contracts';
import { downloadSignEnvelope, signOfficeDownload } from '@/lib/sign/downloads';
import { officeSignRoute } from '@/lib/sign/http';

export function GET(request: Request, { params }: { params: Promise<{ envelopeId: string; kind: string }> }) {
  return officeSignRoute(request, false, async context => {
    const path = await params;
    const kind = signOfficeDownload.parse(path.kind);
    return portalFileResponse(await downloadSignEnvelope(context, envelopeId.parse(path.envelopeId), kind), kind === 'source');
  });
}
