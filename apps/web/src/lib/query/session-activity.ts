'use client';

/**
 * Tracks the last time a same-origin authenticated API response proved the session is still alive,
 * avoiding redundant `/api/auth/get-session` requests on every client navigation while preserving
 * immediate logout detection on 401 responses or after idle periods.
 */
const SESSION_FRESH_MS = 30_000;

let lastVerifiedAt = 0;

export function recordSessionVerified(now = Date.now()): void {
  lastVerifiedAt = now;
}

export function resetSessionVerification(): void {
  lastVerifiedAt = 0;
}

export function shouldVerifySession(now = Date.now(), windowMs = SESSION_FRESH_MS): boolean {
  return lastVerifiedAt === 0 || now - lastVerifiedAt >= windowMs;
}

/** True when a fetch URL targets the app's own office API (excluding auth endpoints themselves). */
export function isOfficeApiRequest(input: RequestInfo | URL, origin: string): boolean {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, origin);
    if (url.origin !== origin) return false;
    return url.pathname.startsWith('/api/')
      && !url.pathname.startsWith('/api/auth/')
      && !url.pathname.startsWith('/api/portal-auth/');
  } catch {
    return false;
  }
}
