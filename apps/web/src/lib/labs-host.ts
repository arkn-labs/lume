/**
 * labs.lume.software is served by the web Worker. Its root shows the `/labs` page; any other path
 * belongs to the main site, so it is sent there instead of rendering the app under a second origin
 * (sessions, Turnstile and OAuth callbacks are all bound to lume.software).
 */
export const LABS_HOST = 'labs.lume.software';
export const LABS_ORIGIN = `https://${LABS_HOST}`;
const MAIN_ORIGIN = 'https://lume.software';

/** The request to serve, a redirect, or null when the host is not involved. */
export function routeLabsHost(request: Request): Request | Response | null {
  const url = new URL(request.url);
  if (url.hostname === 'lume.software' && url.pathname === '/labs') return Response.redirect(`${LABS_ORIGIN}/${url.search}`, 308);
  if (url.hostname !== LABS_HOST) return null;
  if (url.pathname === '/') {
    url.pathname = '/labs';
    return new Request(url, request);
  }
  return Response.redirect(`${url.pathname === '/labs' ? LABS_ORIGIN + '/' : MAIN_ORIGIN + url.pathname}${url.search}`, 308);
}
