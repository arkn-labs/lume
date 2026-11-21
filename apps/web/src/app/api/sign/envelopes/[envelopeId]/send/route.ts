
import { scheduleSignWork } from '@/lib/sign/background';
import { envelopeId } from '@/lib/sign/contracts';
import { sendSignEnvelope } from '@/lib/sign/envelopes';
import { officeSignRoute, signJson } from '@/lib/sign/http';
import { limitedJson } from '@/lib/workspace-api';

export function POST(request: Request, { params }: { params: Promise<{ envelopeId: string }> }) {
  return officeSignRoute(request, true, async context => {
    const envelope = await sendSignEnvelope(context, envelopeId.parse((await params).envelopeId), await limitedJson(request));
    scheduleSignWork({ officeId: context.officeId, envelopeId: envelope.id }, envelope.status);
    return signJson(envelope);
  });
}
