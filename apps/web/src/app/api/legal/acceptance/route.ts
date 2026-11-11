import { z } from 'zod';
import { auth, portalAuth } from '@/lib/auth';
import { database } from '@/lib/database';
import { isTrustedOrigin } from '@/lib/trusted-origins';
import { ApiError, apiError, limitedJson } from '@/lib/workspace-api';
import { hasAcceptedCurrent, legalDocumentKinds, recordAcceptance, type LegalDocumentKind } from '@/lib/legal-acceptance';

const input = z.object({ document: z.enum(legalDocumentKinds as [LegalDocumentKind, ...LegalDocumentKind[]]) });
const noStore = { 'Cache-Control': 'private, no-store' };

async function signedInUserId(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers, query: { disableCookieCache: true } })
    ?? await portalAuth.api.getSession({ headers: request.headers, query: { disableCookieCache: true } });
  if (!session) throw new ApiError(401, 'Entre novamente para continuar.');
  return session.user.id;
}

/** Whether the signed-in person accepted the current version of each document, for clients that gate on it (the native app). */
export async function GET(request: Request) {
  try {
    const userId = await signedInUserId(request);
    const accepted = Object.fromEntries(await Promise.all(legalDocumentKinds.map(async document =>
      [document, await hasAcceptedCurrent(database, userId, document)] as const)));
    return Response.json({ accepted }, { headers: noStore });
  } catch (error) { return apiError(error); }
}

/** Accepts the current version of a document for the signed-in person, office or client portal. */
export async function POST(request: Request) {
  try {
    if (!isTrustedOrigin(request.headers.get('origin'))) throw new ApiError(403, 'Origem não autorizada.');
    const userId = await signedInUserId(request);
    const { document } = input.parse(await limitedJson(request, 1_024));
    await recordAcceptance(database, userId, document, request.headers);
    return new Response(null, { status: 204, headers: noStore });
  } catch (error) { return apiError(error); }
}
