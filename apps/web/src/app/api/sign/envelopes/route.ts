
import { after } from 'next/server';
import { limitedJson } from '@/lib/workspace-api';
import { createSignEnvelope, generateSignThumbnail, listSignEnvelopes } from '@/lib/sign/envelopes';
import { officeSignRoute, signJson } from '@/lib/sign/http';

export function GET(request: Request) {
  return officeSignRoute(request, false, async context => {
    const query = new URL(request.url).searchParams;
    return signJson(await listSignEnvelopes(context, Object.fromEntries(query)));
  });
}

export function POST(request: Request) {
  return officeSignRoute(request, true, async context => {
    const envelope = await createSignEnvelope(context, await limitedJson(request));
    // Start while the request pool can still lease a connection. after() keeps the task alive.
    after(generateSignThumbnail({ officeId: context.officeId, envelopeId: envelope.id }));
    return signJson(envelope, 201);
  });
}
