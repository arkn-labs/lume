import { scheduleSignWork } from '@/lib/sign/background';
import { envelopeId } from '@/lib/sign/contracts';
import { retrySignEnvelope } from '@/lib/sign/envelopes';
import { officeSignRoute, signJson } from '@/lib/sign/http';
import { limitedJson } from '@/lib/workspace-api';

export function POST(request: Request, { params }: { params: Promise<{ envelopeId: string }> }) {
  return officeSignRoute(request, true, async context => {
    const id = envelopeId.parse((await params).envelopeId);
    const envelope = await retrySignEnvelope(context, id, await limitedJson(request));
    scheduleSignWork({ officeId: context.officeId, envelopeId: id }, envelope.status);
    return signJson(envelope);
  });
}
