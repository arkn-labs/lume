import type { Token, Tokens } from 'marked';

/**
 * Pure planning of the PDFcn export: which Markdown becomes which PDF component. No JSX and no
 * Forme here, so the conventions the agent writes against can be tested without rendering.
 */

export type PdfSigner = { label?: string; name: string; title?: string };
export type PdfKeyValue = { key: string; value: string };
export type PdfBlock =
  | { kind: 'token'; token: Token }
  /** A heading with the short block that follows it, so a heading never ends a page alone. */
  | { kind: 'keep'; tokens: Token[] }
  | { kind: 'keyValue'; items: PdfKeyValue[] }
  /** Signature lines, two to a row. `lead` is the closing paragraph that must stay on their page. */
  | { kind: 'signatures'; rows: PdfSigner[][]; lead?: Token };

export const MAX_KEEP_PARAGRAPH = 700;
export const MAX_KEEP_TABLE_ROWS = 8;
const MAX_SIGNER_LINES = 4;
const MAX_SIGNER_LINE = 120;
const MAX_KEY = 60;
const MAX_KEY_VALUE_ITEMS = 30;
const MAX_HEADER_OFFICE = 80;
const MAX_FOOTER_TITLE = 70;

export function plainText(tokens: Token[]): string {
  return tokens.map((token): string => {
    switch (token.type) {
      case 'br': return '\n';
      case 'codespan': case 'escape': return token.text;
      case 'text': return token.tokens?.length ? plainText(token.tokens) : token.text;
      default: return 'tokens' in token && Array.isArray(token.tokens) ? plainText(token.tokens) : 'text' in token && typeof token.text === 'string' ? token.text : token.raw;
    }
  }).join('');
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

/** An unordered list whose every item is `**Rótulo:** valor` is a data block (qualificação, partes, prazos). */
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
    let key = plainText(label.tokens ?? []).trim();
    let value = rest;
    if (key.endsWith(':')) key = key.slice(0, -1).trim();
    else if (rest.trimStart().startsWith(':')) value = rest.trimStart().slice(1);
    else return null;
    value = value.replace(/\s+/g, ' ').trim();
    if (!key || key.length > MAX_KEY || !value) return null;
    items.push({ key, value });
  }
  return items;
}

function isShortKeepable(token: Token | undefined) {
  if (!token) return false;
  if (token.type === 'paragraph') return token.text.length <= MAX_KEEP_PARAGRAPH;
  if (token.type === 'table') return token.rows.length <= MAX_KEEP_TABLE_ROWS;
  return false;
}

export function planBlocks(tokens: Token[]): PdfBlock[] {
  const plan: PdfBlock[] = [];
  for (let index = 0; index < tokens.length;) {
    const token = tokens[index];
    if (token.type === 'space' || token.type === 'def') { index += 1; continue; }

    const first = signatureAfterRule(tokens, index);
    if (first) {
      const signers = [first.signer];
      let next = first.next;
      for (;;) {
        let at = next;
        while (tokens[at]?.type === 'space') at += 1;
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
      while (tokens[next]?.type === 'space') next += 1;
      const following = tokens[next];
      if (isShortKeepable(following) && !signatureAfterRule(tokens, next)) { plan.push({ kind: 'keep', tokens: [token, following] }); index = next + 1; continue; }
    }

    if (token.type === 'list') {
      const items = keyValueFromList(token as Tokens.List);
      if (items) { plan.push({ kind: 'keyValue', items }); index += 1; continue; }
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
  footerTitle: string;
  pageFormat: string;
};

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
    footerTitle: truncate(footerSource, MAX_FOOTER_TITLE),
    pageFormat: 'Página {page} de {total}',
  };
}
