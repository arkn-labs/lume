import { z } from 'zod';
import { APIError } from 'better-auth/api';
import { portalAuth } from '@/lib/auth';
import { database } from '@/lib/database';
import { authErrorMessage } from '@k5/contracts/auth-validation';
import { ApiError, apiError, limitedJson } from '@/lib/workspace-api';
import { apiClientPortal } from '@/lib/client-portal/http';
import { portalHasPassword } from '@/lib/client-portal/password';
import { authAudit } from '@/lib/office-audit/auth-events';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

const passwordBodySchema = z.object({
  currentPassword: z.string().min(1).max(128).optional(),
  newPassword: z.string().min(8, 'Use pelo menos 8 caracteres na senha.').max(128, 'Use até 128 caracteres na senha.'),
  revokeOtherSessions: z.boolean().optional(),
});

const ipHeaders = process.env.K5_RUNTIME === 'cloudflare'
  ? ['cf-connecting-ip']
  : process.env.K5_CLIENT_IP_HEADER?.trim()
    ? [process.env.K5_CLIENT_IP_HEADER.trim().toLowerCase()]
    : [];

/** Tells the portal client whether their account already has a password or is code-only. */
export async function GET(request: Request) {
  try {
    const client = await apiClientPortal(request);
    return Response.json({ hasPassword: await portalHasPassword(database, client.userId) }, { headers: NO_STORE });
  } catch (error) { return apiError(error); }
}

/**
 * Sets an optional password for a passwordless portal account (via Better Auth's server-only
 * `setPassword`) or changes the existing password (via `/api/portal-auth/change-password`).
 */
export async function POST(request: Request) {
  try {
    const client = await apiClientPortal(request, true);
    const input = passwordBodySchema.parse(await limitedJson(request, 2048));
    const hasPassword = await portalHasPassword(database, client.userId);

    if (!hasPassword) {
      try {
        await portalAuth.api.setPassword({ body: { newPassword: input.newPassword }, headers: request.headers });
      } catch (error) {
        if (error instanceof APIError) {
          const code = (error.body as { code?: string } | undefined)?.code;
          return Response.json({ error: authErrorMessage(code) }, { status: error.statusCode || 400, headers: NO_STORE });
        }
        throw error;
      }
      if (input.revokeOtherSessions === true) {
        await database.prepare(`DELETE FROM session WHERE "userId"=? AND realm='portal' AND id<>?`).run(client.userId, client.sessionId);
      }
      const audit = authAudit(database, ipHeaders);
      await audit.record(client.userId, 'auth.password_changed', {
        request: audit.request(request.headers),
        sessionId: client.sessionId,
        details: { initialSet: true, revokedOthers: input.revokeOtherSessions === true },
      });
      return Response.json({ ok: true, hasPassword: true }, { headers: NO_STORE });
    }

    if (!input.currentPassword) {
      throw new ApiError(400, 'Informe sua senha atual.');
    }
    const headers = new Headers(request.headers);
    headers.delete('content-length');
    headers.set('content-type', 'application/json');
    const response = await portalAuth.handler(new Request(new URL('/api/portal-auth/change-password', request.url), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        currentPassword: input.currentPassword,
        newPassword: input.newPassword,
        revokeOtherSessions: input.revokeOtherSessions ?? false,
      }),
    }));
    if (!response.ok) {
      const failure = z.object({ code: z.string().optional() }).safeParse(await response.json().catch(() => null));
      const code = failure.success ? failure.data.code : undefined;
      return Response.json(
        { error: code === 'INVALID_PASSWORD' ? 'Senha atual incorreta.' : authErrorMessage(code) },
        { status: response.status, headers: NO_STORE },
      );
    }
    const replyHeaders = new Headers(NO_STORE);
    const setCookies = response.headers.getSetCookie?.() ?? [];
    for (const cookie of setCookies) replyHeaders.append('set-cookie', cookie);
    return Response.json({ ok: true, hasPassword: true }, { headers: replyHeaders });
  } catch (error) { return apiError(error); }
}
