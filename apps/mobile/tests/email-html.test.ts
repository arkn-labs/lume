import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { contentPolicy, emailDocument, FRAME_MAX, frameHeight, linkDecision, MEASURE_SCRIPT } from '../src/lib/email-html.ts';

const bodyOf = (document: string) => document.slice(document.indexOf('<body>') + 6, document.lastIndexOf('</body>'));

test('scripts, frames and forms are removed with their content', () => {
  const { document } = emailDocument('<p>Oi</p><script>alert(1)</script><SCRIPT src="x.js"></SCRIPT><iframe src="https://a.test">x</iframe>'
    + '<noscript>n</noscript><object data="o"></object><embed src="e"><form action="https://a.test"><input name="q"><button>Ir</button>Texto</form>'
    + '<svg><script>alert(2)</script></svg><template><p>t</p></template>', false);
  const body = bodyOf(document);
  assert.equal(body, '<p>Oi</p>Texto');
});

test('an unclosed script and a script split by another one are removed', () => {
  assert.equal(bodyOf(emailDocument('<p>a</p><scr<script>x</script>ipt>alert(1)</script><p>b</p>', false).document), '<p>a</p>&lt;scr' + 'ipt>alert(1)<p>b</p>');
  assert.equal(bodyOf(emailDocument('<p>a</p><style>p{}</style><script>alert(1)</script><p title="<script>">b</p>', false).document), '<p>a</p><p title="&lt;script&gt;">b</p>');
  assert.equal(bodyOf(emailDocument('1 < 2 e <3 <p>ok</p>', false).document), '1 &lt; 2 e &lt;3 <p>ok</p>');
  assert.equal(bodyOf(emailDocument('<p>a</p><script>alert(1)', false).document), '<p>a</p>');
  assert.equal(bodyOf(emailDocument('<p>a</p><!-- <script>alert(1)</script> --><p>b</p>', false).document), '<p>a</p><p>b</p>');
});

test('a style ends where the browser ends it, so the markup after it is still filtered', () => {
  for (const end of ['</style x>', '</STYLE/>', '</style\n>']) {
    const { document } = emailDocument(`<style>p{}${end}<meta http-equiv="refresh" content="0;url=https://a.test"><p>b</p>`, false);
    assert.equal(bodyOf(document), '<p>b</p>');
    assert.match(document, /<style>p\{\}<\/style>/);
  }
});

test('event handlers, srcdoc and script links are dropped; safe links stay and gain rel', () => {
  const { document } = emailDocument('<a href="javascript:alert(1)" onclick="x()">j</a><a href="jav&#x61;script:alert(1)">e</a>'
    + '<a href=" java\tscript:alert(1)">t</a><a href="data:text/html,<script>">d</a><a href="https://exemplo.com/?a=1&amp;b=2" target="_top">ok</a>'
    + '<a href="mailto:maria@exemplo.com">m</a><a href="tel:+5511999999999">f</a><img src="x" onerror="alert(1)"><div srcdoc="<script>">s</div>', false);
  const body = bodyOf(document);
  assert.doesNotMatch(body, /javascript|onclick|onerror|srcdoc|data:text|target=/i);
  assert.match(body, /<a href="https:\/\/exemplo.com\/\?a=1&amp;b=2" rel="noopener noreferrer">ok<\/a>/);
  assert.match(body, /<a href="mailto:maria@exemplo.com" rel="noopener noreferrer">m<\/a>/);
  assert.match(body, /<a href="tel:\+5511999999999" rel="noopener noreferrer">f<\/a>/);
  assert.match(body, /<a rel="noopener noreferrer">j<\/a>/);
});

test('a quoted > inside an attribute does not open a way out of the tag', () => {
  const body = bodyOf(emailDocument('<p title="a>b" onmouseover="alert(1)">x</p><p title=\'"><script>alert(1)</script>\'>y</p>', false).document);
  assert.doesNotMatch(body, /onmouseover|<script/i);
  assert.match(body, /<p title="a&gt;b">x<\/p>/);
});

test('remote images wait for the person; embedded images and styles stay', () => {
  const html = '<html><head><title>T</title><meta http-equiv="refresh" content="0;url=https://a.test"><style>p{color:red}</style><link rel="stylesheet" href="https://a.test/s.css"></head>'
    + '<body><img src="https://cdn.exemplo.com/logo.png" alt="Logo"><img src="data:image/png;base64,AAAA"><img src="data:image/svg+xml,<svg>"><p style="color:blue">x</p></body></html>';
  const blocked = emailDocument(html, false);
  assert.equal(blocked.remote, true);
  assert.equal(bodyOf(blocked.document), '<img alt="Logo"><img src="data:image/png;base64,AAAA"><img><p style="color:blue">x</p>');
  assert.match(blocked.document, /<style>p\{color:red\}<\/style><\/head>/);
  assert.doesNotMatch(blocked.document, /refresh|s\.css|<title>/);
  const shown = emailDocument(html, true);
  assert.match(bodyOf(shown.document), /<img src="https:\/\/cdn.exemplo.com\/logo.png" alt="Logo">/);
  assert.equal(emailDocument('<p>só texto</p>', false).remote, false);
  assert.equal(emailDocument('<div style="background:url(https://a.test/b.png)">x</div>', false).remote, true);
});

test('the page carries a policy with no scripts and remote sources only once allowed', () => {
  const { document } = emailDocument('<p>x</p>', false);
  assert.ok(document.includes(`<meta http-equiv="Content-Security-Policy" content="${contentPolicy(false)}">`));
  assert.match(contentPolicy(false), /script-src 'none'/);
  assert.match(contentPolicy(false), /default-src 'none'/);
  assert.match(contentPolicy(false), /img-src data:;/);
  assert.match(contentPolicy(true), /img-src data: https:;/);
  assert.match(document, /<meta name="referrer" content="no-referrer">/);
});

test('taps: the page loads, safe links open outside, the rest is refused', () => {
  assert.equal(linkDecision('about:blank'), 'load');
  assert.equal(linkDecision('https://exemplo.com/a'), 'open');
  assert.equal(linkDecision('http://exemplo.com/a'), 'open');
  assert.equal(linkDecision('mailto:maria@exemplo.com'), 'open');
  assert.equal(linkDecision('tel:+5511999999999'), 'open');
  assert.equal(linkDecision('javascript:alert(1)'), 'refuse');
  assert.equal(linkDecision('intent://scan#Intent;scheme=zxing;end'), 'refuse');
  assert.equal(linkDecision('file:///data/data/software.lume.app/x'), 'refuse');
  assert.equal(linkDecision('data:text/html,<script>alert(1)</script>'), 'refuse');
  assert.equal(linkDecision('lume://perfil'), 'refuse');
});

test('the page sets its own height to its content, over a message that pins it to the screen', () => {
  const { document } = emailDocument('<style>html,body{height:100%}</style><p>x</p>', false);
  assert.ok(document.indexOf('html,body{height:auto!important;min-height:0!important}') < document.indexOf('<style>html,body{height:100%}'));
});

test('the frame takes only a whole, positive height from the page, up to its limit', () => {
  assert.equal(frameHeight('812'), 812);
  assert.equal(frameHeight(String(FRAME_MAX + 5)), FRAME_MAX);
  for (const data of ['0', '-5', '12.5', ' 40', '1e3', 'abc', '', '99999999', undefined, 812]) assert.equal(frameHeight(data), null, String(data));
});

/** A page as the measuring script sees it, with `body` shadowed by a named element as `<img name="body">` would. */
function measuredPage(height: number) {
  const posted: unknown[] = [];
  let observed: unknown = null;
  class Element { height: number; constructor(height: number) { this.height = height; } get scrollHeight() { return this.height; } getBoundingClientRect() { return { height: this.height - 0.4 }; } }
  const body = new Element(height);
  class Document { get body() { return body; } }
  const document = new Document();
  Object.defineProperty(document, 'body', { value: new Element(7) });
  const context = {
    Document, Element, document, Object, Math, String,
    ReactNativeWebView: { postMessage(data: unknown) { posted.push(data); } },
    ResizeObserver: class { observe(target: unknown) { observed = target; } },
    addEventListener() {},
  };
  return { context: Object.assign(context, { window: context }), posted, body, observed: () => observed };
}

test('the measuring script posts the body height through the real getters and watches the body', () => {
  const page = measuredPage(1234);
  runInNewContext(MEASURE_SCRIPT, page.context);
  assert.deepEqual(page.posted, ['1234']);
  assert.equal(page.observed(), page.body);
  assert.doesNotMatch(MEASURE_SCRIPT, /\$\{/);
});
