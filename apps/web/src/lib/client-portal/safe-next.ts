/**
 * Validates an explicit internal destination under `/client` (for example `/client?section=signatures&item=123`).
 * Rejects protocol-relative URLs, external origins, control characters, backslashes, auth-loop routes,
 * and any path outside `/client`.
 */
export function safePortalNext(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return undefined;
  if (!trimmed.startsWith('/client') || trimmed.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(trimmed)) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(trimmed, 'https://portal.invalid');
  } catch {
    return undefined;
  }
  if (parsed.origin !== 'https://portal.invalid') return undefined;
  const path = parsed.pathname;
  if (path !== '/client' && !path.startsWith('/client/')) return undefined;
  if (path === '/client/sign-in' || path === '/client/recover-password' || path === '/client/reset-password') return undefined;
  return `${path}${parsed.search}`;
}
