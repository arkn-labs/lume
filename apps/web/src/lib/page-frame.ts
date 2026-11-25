/**
 * How a Lume page runs: the HTML the model wrote, in an iframe sandboxed with scripts only. Without
 * allow-same-origin it gets an opaque origin, so it cannot reach the app, its cookies or storage;
 * without allow-popups, allow-forms or allow-top-navigation it cannot leave the frame. The policy
 * below closes the network, so nothing the page holds can be sent anywhere via fetch/XHR/assets.
 *
 * Residual browser spec limitation: while `sandbox="allow-scripts"` is enabled to execute inline
 * page scripts, `window.location` / `document.location` are `[LegacyUnforgeable]` per the HTML
 * Living Standard and cannot be overridden or frozen by script, and CSP does not currently ship a
 * `navigate-to` directive in browsers. We strip `<meta http-equiv="refresh">`, enforce
 * `no-referrer`, and inject a boot guard that blocks link-click and Navigation-API self-navigation,
 * but direct `location.href` / `location.assign()` / `location.replace()` assignments from inline
 * scripts remain a platform-level limitation whenever `allow-scripts` is granted.
 */
export const PAGE_SANDBOX = 'allow-scripts';
export const PAGE_POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; base-uri 'none'";

const META_TAG_RE = /<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const HTTP_EQUIV_REFRESH_RE = /\bhttp-equiv\s*=\s*(?:"\s*refresh\s*"|'\s*refresh\s*'|refresh(?=\s|\/|>))/i;

const NAVIGATION_GUARD_SCRIPT =
  `<script>(function(){try{`
  + `var isFrag=function(h){return !h||h.trim().charAt(0)==="#";};`
  + `document.addEventListener("click",function(e){var el=e.target&&e.target.closest?e.target.closest("a[href],area[href]"):null;if(el&&!isFrag(el.getAttribute("href"))){e.preventDefault();e.stopImmediatePropagation();}},true);`
  + `var blockClick=function(proto){if(!proto)return;var orig=proto.click;Object.defineProperty(proto,"click",{configurable:false,writable:false,value:function(){if(isFrag(this.getAttribute("href")))return orig.apply(this,arguments);}});};`
  + `blockClick(window.HTMLAnchorElement&&HTMLAnchorElement.prototype);`
  + `blockClick(window.HTMLAreaElement&&HTMLAreaElement.prototype);`
  + `Object.defineProperty(window,"open",{configurable:false,writable:false,value:function(){return null;}});`
  + `if(window.Navigation&&Navigation.prototype&&Navigation.prototype.navigate){Object.defineProperty(Navigation.prototype,"navigate",{configurable:false,writable:false,value:function(){throw new DOMException("Navigation blocked","SecurityError");}});}`
  + `}catch(_){}})();</script>`;

function stripMetaRefresh(html: string): string {
  return html.replace(META_TAG_RE, (tag) => (HTTP_EQUIV_REFRESH_RE.test(tag) ? '' : tag));
}

/** The page with the policy, referrer rule, and navigation guard ahead of anything the page runs. */
export function isolatedPage(html: string): string {
  const cleaned = stripMetaRefresh(html);
  const head = `<meta http-equiv="Content-Security-Policy" content="${PAGE_POLICY}"><meta name="referrer" content="no-referrer">${NAVIGATION_GUARD_SCRIPT}`;
  // Kept after the doctype, so the page renders in standards mode.
  const doctype = /^\s*<!doctype[^>]*>/i.exec(cleaned)?.[0];
  return doctype ? `${doctype}${head}${cleaned.slice(doctype.length)}` : `${head}${cleaned}`;
}
