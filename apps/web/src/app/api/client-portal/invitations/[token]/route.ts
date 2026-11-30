import { z } from 'zod';
import { portalAuth } from '@/lib/auth';
import { database } from '@/lib/database';
import { ApiError, apiError, limitedJson } from '@/lib/workspace-api';
import { isTrustedOrigin } from '@/lib/trusted-origins';
import { portalInvitation, acceptPortalInvitation } from '@/lib/client-portal/invitations';
import { withClientRegistration } from '@/lib/client-portal/registration';
import { authErrorMessage } from '@k5/contracts/auth-validation';
import { LEGAL_VERSION } from '@/lib/legal-version';

const acceptBodySchema = z.object({
  name: z.string().trim().min(2).max(120),
  password: z.string().min(8).max(128).optional(),
  acceptedLegalVersion: z.literal(LEGAL_VERSION),
});

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    if (!isTrustedOrigin(request.headers.get('origin'))) throw new ApiError(403, 'Origem não autorizada.');
    const { token } = await params;
    const invitation = await portalInvitation(database, token);
    const session = await portalAuth.api.getSession({ headers: request.headers, query: { disableCookieCache: true } });
    if (session) {
      await acceptPortalInvitation(database, token, session.user, { id: session.session.id, signal: request.signal });
      return Response.json({ accepted: true }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const input = acceptBodySchema.parse(await limitedJson(request, 4096));
    const headers = new Headers(request.headers);
    headers.delete('content-length');
    headers.set('content-type', 'application/json');
    // Password is optional: without one, the invite link itself verifies the e-mail and opens a
    // 30-day portal session in one step (future sign-ins use the 6-digit e-mail code or an optional
    // password set later). With a password, Better Auth creates the credential account + session in
    // one step without a second e-mail verification.
    const response = await withClientRegistration(token, () => portalAuth.handler(
      input.password !== undefined
        ? new Request(new URL('/api/portal-auth/sign-up/email', request.url), {
            method: 'POST',
            headers,
            body: JSON.stringify({ ...input, email: invitation.email, officeName: 'Portal do cliente', callbackURL: '/client' }),
          })
        : new Request(new URL('/api/portal-auth/portal/accept-invite', request.url), {
            method: 'POST',
            headers,
            body: JSON.stringify({ name: input.name, email: invitation.email, acceptedLegalVersion: input.acceptedLegalVersion }),
          }),
    ));
    if (!response.ok) {
      const failure = z.object({ code: z.string().optional() }).safeParse(await response.json().catch(() => null));
      return Response.json(
        { error: authErrorMessage(failure.success ? failure.data.code : undefined) },
        { status: response.status, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch (error) { return apiError(error); }
}
