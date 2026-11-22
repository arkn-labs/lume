
import { envelopeId } from '@/lib/sign/contracts';
import { getSignEnvelopeAudit } from '@/lib/sign/envelopes';
import { officeSignRoute, signJson } from '@/lib/sign/http';

export function GET(request: Request, { params }: { params: Promise<{ envelopeId: string }> }) {
  return officeSignRoute(request, false, async context =>
    signJson(await getSignEnvelopeAudit(context, envelopeId.parse((await params).envelopeId))));
}
