
import { after } from 'next/server';
import { noticeClient } from '@/lib/client-portal/notify';
import { envelopeId } from '@/lib/sign/contracts';
import { sendSignEnvelope } from '@/lib/sign/envelopes';
import { officeSignRoute, signJson } from '@/lib/sign/http';
import { limitedJson } from '@/lib/workspace-api';

export function POST(request: Request, { params }: { params: Promise<{ envelopeId: string }> }) {
  return officeSignRoute(request, true, async context => {
    const { envelope, notice } = await sendSignEnvelope(context, envelopeId.parse((await params).envelopeId), await limitedJson(request));
    if (notice) after(noticeClient(context.officeId, envelope.clientId, 'signature', { itemId: envelope.id, ...notice }));
    return signJson(envelope);
  });
}
