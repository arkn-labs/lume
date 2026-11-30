/*
 * The e-mail's own HTML as a closed page for the reader's WebView, as the web's sandboxed frame
 * (apps/web/src/components/google/email-frame.tsx). React Native has no DOMParser, so the markup is
 * read as text, one tag at a time: elements that never render are skipped with their content, every
 * other tag is rebuilt from its parsed attributes, a `<` that opens no tag becomes text, and only
 * passive attributes and safe links survive. The page's own policy then blocks scripts and remote
 * loads again; the only script that runs is the app's own MEASURE_SCRIPT, injected by the WebView.
 * Pure, with no imports, so node's test runner can load it.
 */

/** Elements skipped with everything inside them: they run code, embed other pages, take input or are not shown. */
const DROPPED_WITH_CONTENT = ['script', 'noscript', 'iframe', 'frameset', 'object', 'applet', 'template', 'svg', 'math',
  'audio', 'video', 'textarea', 'select', 'button', 'title', 'portal', 'xmp', 'plaintext', 'noembed', 'noframes'];
/** Tags removed on their own; what a form or the page's frame wraps still shows. */
const DROPPED_TAGS = ['frame', 'embed', 'form', 'input', 'base', 'meta', 'link', 'source', 'track', 'foreignobject',
  'html', 'head', 'body', 'option', 'optgroup', 'keygen', 'param', 'image', 'isindex'];
const URL_ATTRIBUTES = ['href', 'src', 'srcset', 'background', 'poster', 'action', 'formaction', 'xlink:href', 'cite', 'longdesc', 'dynsrc', 'lowsrc', 'data'];
const SAFE_LINK = /^(https?:|mailto:|tel:)/i;
const REMOTE = /^(https?:)?\/\//i;
const EMBEDDED_IMAGE = /^data:image\/(png|gif|jpe?g|webp);/i;
const REMOTE_URL_IN_CSS = /url\(\s*['"]?\s*(?:https?:)?\/\/|@import/i;
/** Control characters and spaces, which browsers skip inside a URL's scheme. */
const URL_NOISE = /[\u0000- \u007f- ]/g;
/** A tag at the current position, quotes respected so a `>` inside a value does not end it. */
const TAG = /<(\/?)([a-zA-Z][^\s/>]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/y;
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', colon: ':', tab: '\t', newline: '\n', sol: '/', lpar: '(', rpar: ')' };

/** Entities decoded as the browser would before it reads a URL, so `jav&#x61;script:` is seen for what it is. */
export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? whole;
  });
}
const escapeAttribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

type Found = { remote: boolean; styles: string[] };

/** One attribute as it may stay, or null to drop it; `found.remote` notes that the message wants to load something. */
function keptAttribute(name: string, raw: string, showImages: boolean, found: Found): string | null {
  const value = decodeEntities(raw).trim();
  if (name.startsWith('on') || name === 'srcdoc' || name === 'http-equiv' || name === 'target') return null;
  if (name === 'style') {
    // A remote background stays in the markup; the page's policy holds it back until images are allowed.
    if (REMOTE_URL_IN_CSS.test(value)) found.remote = true;
    return /expression\s*\(|javascript:|behavior\s*:|-moz-binding/i.test(value) ? null : value;
  }
  if (!URL_ATTRIBUTES.includes(name)) return value;
  const scheme = value.replace(URL_NOISE, '');
  if (name === 'href') return SAFE_LINK.test(scheme) ? value : null;
  if ((name === 'src' || name === 'srcset' || name === 'background') && REMOTE.test(scheme)) {
    found.remote = true;
    return showImages ? value : null;
  }
  return name === 'src' && EMBEDDED_IMAGE.test(scheme) ? value : null;
}

/** A kept tag rebuilt from its parsed attributes; anchors gain rel="noopener noreferrer". */
function rebuiltTag(name: string, rawAttributes: string, showImages: boolean, found: Found): string {
  const kept: string[] = [];
  const seen = new Set<string>();
  for (const match of rawAttributes.matchAll(ATTRIBUTE)) {
    const attribute = match[1].toLowerCase();
    if (seen.has(attribute) || attribute === 'rel' || !/^[a-z][a-z0-9:_-]*$/.test(attribute)) continue;
    seen.add(attribute);
    const value = keptAttribute(attribute, match[2] ?? match[3] ?? match[4] ?? '', showImages, found);
    if (value !== null) kept.push(`${attribute}="${escapeAttribute(value)}"`);
  }
  if (name === 'a') kept.push('rel="noopener noreferrer"');
  return `<${name}${kept.length ? ` ${kept.join(' ')}` : ''}>`;
}

/** Where the element opened before `from` closes: the start and end of its closing tag, or the end of the text. */
function closingOf(html: string, name: string, from: number): { start: number; end: number } {
  // As the HTML tokenizer: `</name` then whitespace, `/` or `>` ends the element, whatever follows up to `>`.
  const closing = new RegExp(`</${name}[\\s/>]`, 'gi');
  closing.lastIndex = from;
  const match = closing.exec(html);
  if (!match) return { start: html.length, end: html.length };
  const end = html.indexOf('>', match.index);
  return { start: match.index, end: end < 0 ? html.length : end + 1 };
}

/** The message's markup filtered tag by tag; `<style>` contents go to `found.styles` for the page's head. */
function filterMarkup(html: string, showImages: boolean, found: Found): string {
  let out = '';
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf('<', at);
    if (open < 0) { out += html.slice(at); break; }
    out += html.slice(at, open);
    if (html.startsWith('<!--', open)) { const end = html.indexOf('-->', open + 4); at = end < 0 ? html.length : end + 3; continue; }
    if (html[open + 1] === '!' || html[open + 1] === '?') { const end = html.indexOf('>', open); at = end < 0 ? html.length : end + 1; continue; }
    TAG.lastIndex = open;
    const tag = TAG.exec(html);
    const name = tag?.[2].toLowerCase() ?? '';
    if (!tag || !/^[a-z][a-z0-9-]*$/.test(name)) { out += '&lt;'; at = open + 1; continue; }
    at = TAG.lastIndex;
    const [, closing, , rawAttributes] = tag;
    if (DROPPED_TAGS.includes(name)) continue;
    if (DROPPED_WITH_CONTENT.includes(name) || name === 'style') {
      if (closing) continue;
      const end = closingOf(html, name, at);
      if (name === 'style') found.styles.push(html.slice(at, end.start));
      at = end.end;
      continue;
    }
    out += closing ? `</${name}>` : rebuiltTag(name, rawAttributes, showImages, found);
  }
  return out;
}

/** The page's policy: nothing loads but inline styles, embedded images and, once allowed, images and fonts over HTTPS. */
export function contentPolicy(showImages: boolean): string {
  const remoteSources = showImages ? ' https:' : '';
  return `default-src 'none'; script-src 'none'; img-src data:${remoteSources}; style-src 'unsafe-inline'${remoteSources}; font-src data:${remoteSources}; form-action 'none'; frame-src 'none'; base-uri 'none'`;
}

/**
 * The message's HTML as a full page for the WebView: no scripts, forms, frames or handlers, links only
 * to http(s), mailto and tel, remote images held back until `showImages`. `remote` says whether the
 * message wanted to load anything from outside, for "Mostrar imagens".
 */
export function emailDocument(html: string, showImages: boolean): { document: string; remote: boolean } {
  const found: Found = { remote: false, styles: [] };
  const markup = filterMarkup(html, showImages, found);
  const css = found.styles.map(style => {
    if (REMOTE_URL_IN_CSS.test(style)) found.remote = true;
    return `<style>${style}</style>`;
  }).join('');
  return { remote: found.remote, document: '<!doctype html><html><head><meta charset="utf-8">'
    + `<meta http-equiv="Content-Security-Policy" content="${contentPolicy(showImages)}"><meta name="referrer" content="no-referrer">`
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<style>html{background:#fff;color:#1C1B19;color-scheme:light}html,body{height:auto!important;min-height:0!important}body{margin:0;padding:16px;font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}pre{white-space:pre-wrap}</style>'
    + `${css}</head><body>${markup}</body></html>` };
}

/** What a tap inside the message may do: the page itself loads, a safe link opens outside the app, anything else is refused. */
export function linkDecision(url: string): 'load' | 'open' | 'refuse' {
  if (url === 'about:blank') return 'load';
  return SAFE_LINK.test(url.replace(URL_NOISE, '')) ? 'open' : 'refuse';
}

/** The tallest the frame grows; a message taller than this scrolls inside it. */
export const FRAME_MAX = 20000;

/**
 * The app's own script that measures the page for the frame, run by the WebView's native side (injectedJavaScript:
 * Android's evaluateJavascript, iOS's user script) after the page loads. It is a constant, never built from the message,
 * and the page's policy (`script-src 'none'`) still refuses every script the message carries; the embedder's script is
 * not the page's, so the policy does not apply to it. It reads the body's height through the prototypes' own getters,
 * so a named element (`<img name="body">`) cannot stand in for the page's nodes, and posts only a number.
 */
export const MEASURE_SCRIPT = `(function () {
  var bridge = window.ReactNativeWebView;
  if (!bridge || typeof bridge.postMessage !== 'function') return;
  var send = bridge.postMessage.bind(bridge);
  var bodyOf = Object.getOwnPropertyDescriptor(Document.prototype, 'body').get;
  var scrollHeightOf = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight').get;
  var rectOf = Element.prototype.getBoundingClientRect;
  var body = bodyOf.call(document);
  if (!body) return;
  var last = 0;
  function measure() {
    var height = Math.ceil(Math.max(rectOf.call(body).height, scrollHeightOf.call(body)));
    if (height !== last) { last = height; send(String(height)); }
  }
  measure();
  if (typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(body);
  window.addEventListener('load', measure);
})(); true;`;

/** The frame's height from the measuring script's message, or null when the message is not a usable height. */
export function frameHeight(data: unknown): number | null {
  if (typeof data !== 'string' || !/^\d{1,7}$/.test(data)) return null;
  const height = Number(data);
  return height > 0 ? Math.min(height, FRAME_MAX) : null;
}
