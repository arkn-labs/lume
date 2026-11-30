
import { envelopeId } from '@/lib/sign/contracts';
import { voidSignEnvelope } from '@/lib/sign/envelopes';
import { officeSignRoute, signJson } from '@/lib/sign/http';
import { limitedJson } from '@/lib/workspace-api';

export function POST(request: Request, { params }: { params: Promise<{ envelopeId: string }> }) {
  return officeSignRoute(request, true, async context =>
    signJson(await voidSignEnvelope(context, envelopeId.parse((await params).envelopeId), await limitedJson(request))));
}
