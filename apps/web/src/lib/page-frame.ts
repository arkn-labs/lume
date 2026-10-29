/**
 * How a Lume page runs: the HTML the model wrote, in an iframe sandboxed with scripts only. Without
 * allow-same-origin it gets an opaque origin, so it cannot reach the app, its cookies or storage;
 * without allow-popups, allow-forms or allow-top-navigation it cannot leave the frame. The policy
 * below closes the network, so nothing the page holds can be sent anywhere.
 */
export const PAGE_SANDBOX = 'allow-scripts';
export const PAGE_POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; base-uri 'none'";

/** The page with the policy as its first element, ahead of anything the page itself runs. */
export function isolatedPage(html: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${PAGE_POLICY}">`;
  // Kept after the doctype, so the page renders in standards mode.
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html)?.[0];
  return doctype ? `${doctype}${meta}${html.slice(doctype.length)}` : `${meta}${html}`;
}
