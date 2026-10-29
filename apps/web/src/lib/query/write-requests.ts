import { routeWriteAreas, type Areas } from './areas';

/** The header a query sends with a POST that only reads, so it never invalidates the cache it fills. */
export const READ_REQUEST_HEADER = 'x-k5-read';
/** Sent by `requestCapability`: a capability invalidates by its declared effect once it answers. */
export const CAPABILITY_REQUEST_HEADER = 'x-k5-capability';

/*
 * Routes whose POST does not change office data the canvas shows, or whose changes reach the cache
 * another way: capabilities invalidate by their declared effect, the chat by the tools the Lume ran,
 * and sign-in, telemetry and the browser's own channels change nothing on screen.
 */
const ignored = [/^\/api\/capabilities\//, /^\/api\/chat(\/|$)/, /^\/api\/auth\//, /^\/api\/observability\//, /^\/api\/telemetry\//, /^\/api\/push\//, /^\/api\/webmcp\//,
  // Searches and lookups that answer through POST without changing anything.
  /^\/api\/knowledge\/search$/, /^\/api\/judicial\/oab\/search$/, /^\/api\/integrations\/google\/(picker|mail-insights|mail-thread|mail-triage)$/, /^\/api\/ui\/open$/];

/** What a request the browser made changes in the cached reads: `null` unless it is a write to the app's API. */
export function workspaceWriteAreas(input: RequestInfo | URL, init: RequestInit | undefined, origin: string): Areas | null {
  const request = input instanceof Request ? input : null;
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return null;
  const headers = new Headers(init?.headers ?? request?.headers);
  if (headers.has(READ_REQUEST_HEADER) || headers.has(CAPABILITY_REQUEST_HEADER)) return null;
  const url = new URL(request ? request.url : input instanceof URL ? input.href : String(input), origin);
  if (url.origin !== origin || !url.pathname.startsWith('/api/')) return null;
  return ignored.some(pattern => pattern.test(url.pathname)) ? null : routeWriteAreas(url.pathname);
}
