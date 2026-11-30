import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeEmailHtml } from '../src/components/google/email-frame';

const HTML_NS = 'http://www.w3.org/1999/xhtml';
const SVG_NS = 'http://www.w3.org/2000/svg';
const MATH_NS = 'http://www.w3.org/1998/Math/MathML';

class MockElement {
  readonly localName: string;
  readonly tagName: string;
  readonly namespaceURI: string;
  parent: MockElement | null = null;
  children: MockElement[] = [];
  attrs = new Map<string, string>();
  textContent: string;

  constructor(
    localName: string,
    options?: {
      namespaceURI?: string;
      tagName?: string;
      attrs?: Record<string, string>;
      textContent?: string;
      children?: MockElement[];
    },
  ) {
    this.localName = localName;
    this.namespaceURI = options?.namespaceURI ?? HTML_NS;
    this.tagName = options?.tagName ?? (this.namespaceURI === HTML_NS ? localName.toUpperCase() : localName);
    this.textContent = options?.textContent ?? '';
    for (const [k, v] of Object.entries(options?.attrs ?? {})) this.attrs.set(k, v);
    for (const child of options?.children ?? []) this.appendChild(child);
  }

  appendChild(child: MockElement): MockElement {
    child.parent = this;
    this.children.push(child);
    return child;
  }

  remove(): void {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter(c => c !== this);
    this.parent = null;
  }

  get attributes(): Array<{ name: string; value: string }> {
    return [...this.attrs.entries()].map(([name, value]) => ({ name, value }));
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }

  get outerHTML(): string {
    const attrs = [...this.attrs.entries()].map(([k, v]) => ` ${k}="${v}"`).join('');
    const inner = this.children.length > 0 ? this.children.map(c => c.outerHTML).join('') : this.textContent;
    return `<${this.localName}${attrs}>${inner}</${this.localName}>`;
  }

  get innerHTML(): string {
    return this.children.length > 0 ? this.children.map(c => c.outerHTML).join('') : this.textContent;
  }
}

class MockDocument {
  readonly body: MockElement;
  private readonly root: MockElement;

  constructor(headChildren: MockElement[], bodyChildren: MockElement[]) {
    const head = new MockElement('head', { children: headChildren });
    this.body = new MockElement('body', { children: bodyChildren });
    this.root = new MockElement('html', { children: [head, this.body] });
  }

  querySelectorAll(selector: string): MockElement[] {
    const all: MockElement[] = [];
    const walk = (node: MockElement) => {
      for (const child of node.children) {
        all.push(child);
        walk(child);
      }
    };
    walk(this.root);
    if (selector.trim() === '*') return all;
    const names = new Set(selector.split(',').map(s => s.trim().toLowerCase()));
    return all.filter(el => names.has(el.localName.toLowerCase()));
  }
}

function withMockDomParser(docFactory: () => MockDocument, run: () => void): void {
  const previous = globalThis.DOMParser;
  globalThis.DOMParser = class {
    parseFromString(): Document {
      return docFactory() as unknown as Document;
    }
  } as unknown as typeof DOMParser;
  try {
    run();
  } finally {
    if (previous === undefined) delete (globalThis as { DOMParser?: typeof DOMParser }).DOMParser;
    else globalThis.DOMParser = previous;
  }
}

test('sanitizeEmailHtml drops svg and math elements and never lifts non-HTML style elements into head', () => {
  withMockDomParser(
    () =>
      new MockDocument(
        [
          new MockElement('style', {
            namespaceURI: SVG_NS,
            textContent: 'body { color: red; }</style><img src=x onerror=alert(1)>',
          }),
        ],
        [
          new MockElement('svg', {
            namespaceURI: SVG_NS,
            children: [new MockElement('style', { namespaceURI: SVG_NS, textContent: '</style><script>alert(1)</script>' })],
          }),
          new MockElement('math', {
            namespaceURI: MATH_NS,
            children: [new MockElement('mtext', { namespaceURI: MATH_NS, textContent: 'x' })],
          }),
          new MockElement('p', { textContent: 'Mensagem segura' }),
        ],
      ),
    () => {
      const { document: doc } = sanitizeEmailHtml('ignored', false);
      assert.doesNotMatch(doc, /<svg\b/i);
      assert.doesNotMatch(doc, /<math\b/i);
      assert.doesNotMatch(doc, /onerror=alert/i);
      assert.doesNotMatch(doc, /color: red/);
      assert.ok(doc.includes('<p>Mensagem segura</p>'));
    },
  );
});

test('sanitizeEmailHtml strips </style and <!-- from HTML style textContent and never copies style attributes', () => {
  withMockDomParser(
    () =>
      new MockDocument(
        [
          new MockElement('style', {
            namespaceURI: HTML_NS,
            attrs: { id: 'attacker-attr' },
            textContent: 'p{color:blue}</STYLE><img src=x><!--</</stylestyle>a{background:url(https://tracker.example/p.png)}',
          }),
        ],
        [new MockElement('p', { textContent: 'Corpo' })],
      ),
    () => {
      const { document: doc, remote } = sanitizeEmailHtml('ignored', false);
      assert.equal(remote, true);
      assert.doesNotMatch(doc, /attacker-attr/);
      assert.doesNotMatch(doc, /<!--/);
      // Exactly two <style> tags: the reader's base style and the sanitized email style,
      // so the payload inside CSS can never break out of the raw-text <style> element.
      assert.equal((doc.match(/<style>/gi) ?? []).length, 2);
      assert.equal((doc.match(/<\/style/gi) ?? []).length, 2);
      assert.ok(doc.includes('p{color:blue}'));
    },
  );
});

test('sanitizeEmailHtml enforces target and rel on anchors using localName regardless of tagName casing', () => {
  withMockDomParser(
    () =>
      new MockDocument(
        [],
        [
          new MockElement('a', {
            namespaceURI: HTML_NS,
            tagName: 'a',
            attrs: { href: 'https://example.com', onclick: 'alert(1)' },
            textContent: 'Abrir',
          }),
        ],
      ),
    () => {
      const { document: doc } = sanitizeEmailHtml('ignored', false);
      assert.ok(doc.includes('target="_blank"'));
      assert.ok(doc.includes('rel="noopener noreferrer"'));
      assert.doesNotMatch(doc, /onclick=/i);
    },
  );
});
