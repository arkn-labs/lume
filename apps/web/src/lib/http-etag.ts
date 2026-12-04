/**
 * Fast synchronous weak ETag helper for private JSON API responses.
 * Works identically in Node.js and Cloudflare Workers without async crypto overhead.
 */

function fnv1aDualHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x6b43a9b5;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ (c & 0xff), 0x01000193);
    h2 = Math.imul(h2 ^ ((c ^ 0xa5) & 0xff), 0x01000193);
    if (c > 0xff) {
      const hi = c >>> 8;
      h1 = Math.imul(h1 ^ hi, 0x01000193);
      h2 = Math.imul(h2 ^ (hi ^ 0x5a), 0x01000193);
    }
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function stripWeakPrefix(tag: string): string {
  return tag.startsWith('W/') ? tag.slice(2) : tag;
}

function matchesIfNoneMatch(header: string | null, etag: string): boolean {
  if (!header) return false;
  const trimmed = header.trim();
  if (trimmed === '*') return true;
  const target = stripWeakPrefix(etag);
  for (const part of trimmed.split(',')) {
    const candidate = part.trim();
    if (candidate === etag || stripWeakPrefix(candidate) === target) return true;
  }
  return false;
}

export function jsonWithEtag(
  request: Request,
  payload: unknown,
  init?: { status?: number; headers?: HeadersInit },
): Response {
  const body = JSON.stringify(payload) ?? 'null';
  const etag = `W/"${body.length}-${fnv1aDualHex(body)}"`;
  const status = init?.status ?? 200;

  const headers = new Headers(init?.headers);
  headers.set('ETag', etag);
  headers.set('Cache-Control', 'private, no-cache');
  const existingVary = headers.get('Vary');
  if (!existingVary) {
    headers.set('Vary', 'Cookie');
  } else if (!existingVary.split(',').some(value => value.trim().toLowerCase() === 'cookie')) {
    headers.set('Vary', `${existingVary}, Cookie`);
  }

  if (status >= 200 && status < 300 && matchesIfNoneMatch(request.headers.get('if-none-match'), etag)) {
    return new Response(null, { status: 304, headers });
  }

  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(body, { status, headers });
}
