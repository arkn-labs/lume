import 'server-only';
import { portalAuth } from '@/lib/auth';
import { database } from '@/lib/database';
import { ApiError } from '@/lib/workspace-api';
import { isTrustedOrigin } from '@/lib/trusted-origins';
import { assertTermsAccepted } from '@/lib/legal-acceptance';
import type { ClientContext } from './service';

export async function apiClientPortal(request: Request, write = false): Promise<ClientContext> {
  if (write && !isTrustedOrigin(request.headers.get('origin'))) throw new ApiError(403, 'Origem não autorizada.');
  const session = await portalAuth.api.getSession({ headers: request.headers, query: { disableCookieCache: true, disableRefresh: !write } });
  if (!session?.session.id) throw new ApiError(401, 'Entre novamente para continuar.');
  await assertTermsAccepted(database, session.user.id);
  return { userId: session.user.id, sessionId: session.session.id, signal: request.signal };
}
/** A PDF may open in the browser to be read (`inline`); anything else is always a download. */
export function portalFileResponse(file: { bytes: Uint8Array; name: string; mimeType: string }, inline = false) {
  const disposition = inline && file.mimeType === 'application/pdf' ? 'inline' : 'attachment';
  return new Response(new Uint8Array(file.bytes), { headers: { 'Content-Type': file.mimeType, 'Content-Disposition': `${disposition}; filename="documento"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
