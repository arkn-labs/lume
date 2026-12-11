import type { Token, Tokens } from 'marked';

/**
 * Pure planning of the PDFcn export: which Markdown becomes which PDF component. No JSX and no
 * Forme here, so the conventions the agent writes against can be tested without rendering.
 */

export type PdfSigner = { label?: string; name: string; title?: string };
export type PdfKeyValue = { key: string; value: string };
export type PdfLetteredItem = { marker: string; text: string };
export type PdfTableLayout = {
  columnWidths: string[];
  fontSize?: number;
  paddingHorizontal?: number;
  paddingVertical?: number;
};
export type PdfBlock =
  | { kind: 'token'; token: Token }
  /** A heading with the short block that follows it, so a heading never ends a page alone. */
  | { kind: 'keep'; tokens: Token[] }
  /** `heading` is the title right above a block short enough to stay on one page with it. */
  | { kind: 'keyValue'; items: PdfKeyValue[]; heading?: Token }
  | { kind: 'letteredList'; items: PdfLetteredItem[] }
  /** Signature lines, two to a row. `lead` is the closing paragraph that must stay on their page. */
  | { kind: 'signatures'; rows: PdfSigner[][]; lead?: Token };

export const MAX_KEEP_PARAGRAPH = 700;
export const MAX_KEEP_TABLE_ROWS = 8;
const MAX_SIGNER_LINES = 4;
const MAX_SIGNER_LINE = 120;
const MAX_KEY = 40;
const MAX_KEY_VALUE = 120;
const MAX_KEY_VALUE_ITEMS = 30;
export const MAX_KEEP_KEY_VALUE_ITEMS = 12;
const MAX_HEADER_OFFICE = 80;
const MAX_FOOTER_TITLE = 70;
const TABLE_CONTENT_WIDTH = 487.28;

const HTML_ENTITIES: Record<string, string> = {
  nbsp: '\u00a0',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ndash: '–',
  mdash: '—',
  hellip: '…',
  copy: '©',
  reg: '®',
  sect: '§',
  ordm: 'º',
  ordf: 'ª',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  bull: '•',
};

export function decodeHtmlEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    if (body.startsWith('#')) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return HTML_ENTITIES[body.toLowerCase()] ?? match;
  });
}

/** Keeps currency prefixes glued to their amounts across line wraps. */
export function joinCurrencyTokens(text: string): string {
  return text.replace(/(R\$|US\$|EUR|€)\s+(?=[0-9(+-])/g, '$1\u00a0');
}

export function plainText(tokens: Token[]): string {
  return tokens.map((token): string => {
    switch (token.type) {
      case 'br': return '\n';
      case 'codespan': return token.text;
      case 'escape': return token.text;
      case 'text': return token.tokens?.length ? plainText(token.tokens) : decodeHtmlEntities(token.text);
      default: return 'tokens' in token && Array.isArray(token.tokens) ? plainText(token.tokens) : decodeHtmlEntities('text' in token && typeof token.text === 'string' ? token.text : token.raw);
    }
  }).join('');
}

export function isBlankParagraph(token: Token | undefined): boolean {
  if (!token || (token.type !== 'paragraph' && token.type !== 'text')) return false;
  const text = token.tokens?.length ? plainText(token.tokens) : decodeHtmlEntities(token.text);
  return /^[\s\u00a0]*$/.test(text);
}

export function truncate(value: string, max: number) {
  const text = value.replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** `____` on its own line: a Markdown rule written with underscores marks a signature line. */
function isSignatureRule(token: Token | undefined): token is Tokens.Hr {
  return token?.type === 'hr' && /^_{3,}$/.test(token.raw.trim());
}

/** Reads a signer from the lines under a signature rule: `NOME`, then role or OAB, optionally `PAPEL: Nome`. */
export function signerFromLines(lines: string[]): PdfSigner | null {
  const clean = lines.map(line => line.trim()).filter(Boolean);
  if (!clean.length || clean.length > MAX_SIGNER_LINES || clean.some(line => line.length > MAX_SIGNER_LINE)) return null;
  const [first, ...rest] = clean;
  const labelled = /^(\p{Lu}[\p{Lu} /.-]{2,29}):\s*(\S.*)$/u.exec(first);
  const signer: PdfSigner = { name: labelled ? labelled[2] : first };
  if (labelled) signer.label = labelled[1];
  if (rest.length) signer.title = rest.join(' · ');
  return signer;
}

function signatureAfterRule(tokens: Token[], at: number): { signer: PdfSigner; next: number } | null {
  if (!isSignatureRule(tokens[at])) return null;
  // The name sits on the line right under the rule. A rule with a blank line after it is a divider.
  const paragraph = tokens[at + 1];
  if (paragraph?.type !== 'paragraph') return null;
  const signer = signerFromLines(plainText(paragraph.tokens ?? []).split('\n'));
  return signer ? { signer, next: at + 2 } : null;
}

/** An unordered list whose every item is short `**Rótulo:** valor` data (qualificação, partes, rol de documentos). */
export function keyValueFromList(list: Tokens.List): PdfKeyValue[] | null {
  if (list.ordered || list.items.length < 2 || list.items.length > MAX_KEY_VALUE_ITEMS) return null;
  const items: PdfKeyValue[] = [];
  for (const item of list.items) {
    if (item.tokens.length !== 1) return null;
    const line = item.tokens[0];
    if (line.type !== 'text' && line.type !== 'paragraph') return null;
    const inline = line.tokens ?? [];
    const label = inline[0];
    if (label?.type !== 'strong') return null;
    const rest = plainText(inline.slice(1));
    if (rest.includes('\n')) return null;
    let key = plainText(label.tokens ?? []).trim();
    let value = rest;
    if (key.endsWith(':')) key = key.slice(0, -1).trim();
    else if (rest.trimStart().startsWith(':')) value = rest.trimStart().slice(1);
    else return null;
    value = value.replace(/\s+/g, ' ').trim();
    if (!key || key.length > MAX_KEY || !value || value.length > MAX_KEY_VALUE) return null;
    items.push({ key, value });
  }
  return items;
}

const ROMAN_VALUES: Record<string, number> = {
  i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10,
  xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16, xvii: 17, xviii: 18, xix: 19, xx: 20,
  xxi: 21, xxii: 22, xxiii: 23, xxiv: 24, xxv: 25, xxvi: 26, xxvii: 27, xxviii: 28, xxix: 29, xxx: 30,
};

function isConsecutive(values: number[]): boolean {
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] !== values[i - 1] + 1) return false;
  }
  return true;
}

/**
 * A paragraph whose lines are consecutive lettered or roman-numeral items (`a. ...`, `b. ...`, `i) ...`).
 * Markdown reads them as one paragraph. A line without a marker continues the item above it.
 */
export function letteredListFromParagraph(paragraph: Tokens.Paragraph): PdfLetteredItem[] | null {
  const lines = paragraph.text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  const parsed: { id: string; delim: string; text: string }[] = [];
  for (const line of lines) {
    const match = /^([a-z]{1,6}|[IVX]{1,6})([.)])\s+(\S.*)$/.exec(line);
    if (match && (/^[a-z]$/.test(match[1]) || match[1].toLowerCase() in ROMAN_VALUES)) parsed.push({ id: match[1], delim: match[2], text: match[3] });
    else if (parsed.length) parsed[parsed.length - 1].text += ` ${line}`;
    else return null;
  }
  if (parsed.length < 2) return null;
  const delim = parsed[0].delim;
  if (parsed.some(entry => entry.delim !== delim)) return null;

  const ids = parsed.map(entry => entry.id);
  const lowerRoman = ids.every(id => id === id.toLowerCase() && id in ROMAN_VALUES)
    && isConsecutive(ids.map(id => ROMAN_VALUES[id]));
  const upperRoman = !lowerRoman
    && ids.every(id => id === id.toUpperCase() && id.toLowerCase() in ROMAN_VALUES)
    && isConsecutive(ids.map(id => ROMAN_VALUES[id.toLowerCase()]));
  const lowerAlpha = !lowerRoman && !upperRoman
    && ids.every(id => /^[a-z]$/.test(id))
    && isConsecutive(ids.map(id => id.charCodeAt(0)));

  if (!lowerRoman && !upperRoman && !lowerAlpha) return null;
  return parsed.map(entry => ({ marker: `${entry.id}${entry.delim}`, text: entry.text }));
}

/** Scales font, padding, and content-weighted column widths so wide calculation tables keep figures intact. */
export function planTableLayout(table: Tokens.Table): PdfTableLayout {
  const colCount = table.header.length;
  if (colCount === 0) return { columnWidths: [] };

  const fontSize = colCount >= 9 ? 7 : colCount >= 7 ? 8 : colCount >= 5 ? 9 : undefined;
  const paddingHorizontal = colCount >= 9 ? 2 : colCount >= 7 ? 3 : colCount >= 5 ? 5 : undefined;
  const paddingVertical = colCount >= 7 ? 3 : colCount >= 5 ? 4 : undefined;
  const fs = fontSize ?? 11;
  const padH = paddingHorizontal ?? 10;

  const minPts: number[] = [];
  const weights: number[] = [];

  for (let col = 0; col < colCount; col += 1) {
    const headerCell = table.header[col];
    const cells = [headerCell, ...table.rows.map(row => row[col]).filter((cell): cell is Tokens.TableCell => Boolean(cell))];
    let maxLen = 4;
    let maxAtomicLen = 0;

    for (let idx = 0; idx < cells.length; idx += 1) {
      const text = joinCurrencyTokens(plainText(cells[idx].tokens).replace(/[ \t\r\n]+/g, ' ').trim());
      if (text.length > maxLen) maxLen = text.length;
      for (const word of text.split(' ')) {
        if (!word) continue;
        if (/\d/.test(word)) {
          maxAtomicLen = Math.max(maxAtomicLen, Math.min(word.length, 18));
        } else if (idx === 0) {
          maxAtomicLen = Math.max(maxAtomicLen, Math.min(word.length, 10));
        }
      }
    }

    const minWidth = Math.max(padH * 2 + fs * 2.5, maxAtomicLen * fs * 0.58 + padH * 2 + 2);
    minPts.push(minWidth);
    weights.push(Math.pow(Math.min(Math.max(maxLen, 4), 48), 0.75));
  }

  const totalMin = minPts.reduce((sum, v) => sum + v, 0);
  const totalWeight = weights.reduce((sum, v) => sum + v, 0) || 1;
  const rawWidths = totalMin >= TABLE_CONTENT_WIDTH
    ? minPts.map(v => (v / totalMin) * 100)
    : minPts.map((v, i) => ((v + (TABLE_CONTENT_WIDTH - totalMin) * (weights[i] / totalWeight)) / TABLE_CONTENT_WIDTH) * 100);

  const rounded = rawWidths.map(v => Math.round(v * 100) / 100);
  const diff = Math.round((100 - rounded.reduce((sum, v) => sum + v, 0)) * 100) / 100;
  rounded[rounded.length - 1] = Math.round((rounded[rounded.length - 1] + diff) * 100) / 100;

  return {
    columnWidths: rounded.map(v => `${v}%`),
    fontSize,
    paddingHorizontal,
    paddingVertical,
  };
}

function isSkippable(token: Token | undefined): boolean {
  return token?.type === 'space' || token?.type === 'def' || isBlankParagraph(token);
}

function isShortKeepable(token: Token | undefined) {
  if (!token) return false;
  if (token.type === 'paragraph') return !isBlankParagraph(token) && token.text.length <= MAX_KEEP_PARAGRAPH;
  if (token.type === 'table') return token.rows.length <= MAX_KEEP_TABLE_ROWS;
  return false;
}

export function planBlocks(tokens: Token[]): PdfBlock[] {
  const plan: PdfBlock[] = [];
  for (let index = 0; index < tokens.length;) {
    const token = tokens[index];
    if (isSkippable(token)) { index += 1; continue; }

    const first = signatureAfterRule(tokens, index);
    if (first) {
      const signers = [first.signer];
      let next = first.next;
      for (;;) {
        let at = next;
        while (isSkippable(tokens[at])) at += 1;
        const following = signatureAfterRule(tokens, at);
        if (!following) break;
        signers.push(following.signer);
        next = following.next;
      }
      const rows: PdfSigner[][] = [];
      for (let at = 0; at < signers.length; at += 2) rows.push(signers.slice(at, at + 2));
      const previous = plan.at(-1);
      const lead = previous?.kind === 'token' && previous.token.type === 'paragraph' && previous.token.text.length <= MAX_KEEP_PARAGRAPH ? previous.token : undefined;
      if (lead) plan.pop();
      plan.push({ kind: 'signatures', rows, lead });
      index = next;
      continue;
    }

    if (token.type === 'heading') {
      let next = index + 1;
      while (isSkippable(tokens[next])) next += 1;
      const following = tokens[next];
      if (isShortKeepable(following) && !signatureAfterRule(tokens, next)) { plan.push({ kind: 'keep', tokens: [token, following] }); index = next + 1; continue; }
      const items = following?.type === 'list' ? keyValueFromList(following as Tokens.List) : null;
      if (items && items.length <= MAX_KEEP_KEY_VALUE_ITEMS) { plan.push({ kind: 'keyValue', items, heading: token }); index = next + 1; continue; }
    }

    if (token.type === 'list') {
      const items = keyValueFromList(token as Tokens.List);
      if (items) { plan.push({ kind: 'keyValue', items }); index += 1; continue; }
    }

    if (token.type === 'paragraph') {
      const items = letteredListFromParagraph(token as Tokens.Paragraph);
      if (items) { plan.push({ kind: 'letteredList', items }); index += 1; continue; }
    }

    plan.push({ kind: 'token', token });
    index += 1;
  }
  return plan;
}

export type OfficePdfBranding = {
  officeName: string;
  subtitle?: string;
  address?: string;
  phone?: string;
  email?: string;
  footerText?: string;
  variant?: 'logo-left' | 'two-column' | 'simple' | 'minimal';
  brandColor?: string;
  logoDataUri?: string;
  /** Width over height of the logo, so it is drawn in its own proportions. */
  logoAspect?: number;
  /** The office's stationery as a page image, with the box the text may use, in points from each edge. */
  letterhead?: { dataUri: string; top: number; bottom: number; side: number };
};

export type PdfChrome = {
  header: string | null;
  subtitle?: string;
  address?: string;
  phone?: string;
  email?: string;
  variant: 'logo-left' | 'two-column' | 'simple' | 'minimal';
  brandColor?: string;
  logoDataUri?: string;
  logoWidth: number;
  logoHeight: number;
  letterhead?: { dataUri: string; top: number; bottom: number; side: number };
  footerTitle: string;
  pageFormat: string;
};

const LOGO_MAX_HEIGHT = 42;
const LOGO_MAX_WIDTH = 150;
/** The logo in its own proportions, inside the header's box: a wide wordmark is not squeezed into a square. */
export function logoBox(aspect: number | undefined): { width: number; height: number } {
  const ratio = aspect && Number.isFinite(aspect) && aspect > 0 ? Math.min(Math.max(aspect, 0.2), 8) : 1;
  const width = Math.min(LOGO_MAX_WIDTH, LOGO_MAX_HEIGHT * ratio);
  return { width: Math.round(width), height: Math.round(width / ratio) };
}
const clampPoints = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(value) ? Math.round(value) : min));

/** The running header and footer: the office identity on top, the document name/footer and page count below. */
export function pdfChrome(input: { title: string; officeName?: string | null; branding?: OfficePdfBranding | null }): PdfChrome {
  const b = input.branding;
  const office = truncate(b?.officeName ?? input.officeName ?? '', MAX_HEADER_OFFICE);
  const footerSource = b?.footerText?.trim() || input.title;
  const hasContact = Boolean(b?.address || b?.phone || b?.email);
  const variant = b?.logoDataUri
    ? 'logo-left'
    : b?.variant === 'logo-left'
      ? (hasContact ? 'two-column' : 'simple')
      : (b?.variant ?? (hasContact ? 'two-column' : 'simple'));
  return {
    header: office || null,
    subtitle: b?.subtitle ? truncate(b.subtitle, 120) : undefined,
    address: b?.address ? truncate(b.address, 140) : undefined,
    phone: b?.phone ? truncate(b.phone, 40) : undefined,
    email: b?.email ? truncate(b.email, 100) : undefined,
    variant,
    brandColor: b?.brandColor && /^#[0-9A-Fa-f]{6}$/.test(b.brandColor) ? b.brandColor : undefined,
    logoDataUri: b?.logoDataUri && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.logoDataUri) ? b.logoDataUri : undefined,
    ...(() => { const box = logoBox(b?.logoAspect); return { logoWidth: box.width, logoHeight: box.height }; })(),
    letterhead: b?.letterhead && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(b.letterhead.dataUri)
      ? { dataUri: b.letterhead.dataUri, top: clampPoints(b.letterhead.top, 28, 320), bottom: clampPoints(b.letterhead.bottom, 28, 320), side: clampPoints(b.letterhead.side, 28, 150) }
      : undefined,
    footerTitle: truncate(footerSource, MAX_FOOTER_TITLE),
    pageFormat: 'Página {page} de {total}',
  };
}
