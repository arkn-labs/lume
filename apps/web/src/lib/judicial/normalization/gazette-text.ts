/**
 * Court gazettes publish HTML, often with every accent written as an entity ("Intima&ccedil;&atilde;o").
 * This turns it into plain text that keeps the paragraphs and table rows of the original, so a reader
 * sees the act as it was laid out. The result is always text: nothing here is meant to be rendered
 * as markup, and the original bytes stay in the snapshot.
 */

/** The Latin-1 entities, in code point order from U+00A0. */
const LATIN1 = ('nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro '
  + 'para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc '
  + 'Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig '
  + 'agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc '
  + 'otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml').split(' ');

const NAMED = new Map<string, number>([
  ...LATIN1.map((name, index): [string, number] => [name, 0xa0 + index]),
  ['amp', 38], ['lt', 60], ['gt', 62], ['quot', 34], ['apos', 39],
  ['OElig', 338], ['oelig', 339], ['Scaron', 352], ['scaron', 353], ['Yuml', 376], ['fnof', 402], ['circ', 710], ['tilde', 732],
  ['ensp', 8194], ['emsp', 8195], ['thinsp', 8201], ['zwnj', 8204], ['zwj', 8205], ['lrm', 8206], ['rlm', 8207],
  ['ndash', 8211], ['mdash', 8212], ['lsquo', 8216], ['rsquo', 8217], ['sbquo', 8218], ['ldquo', 8220], ['rdquo', 8221], ['bdquo', 8222],
  ['dagger', 8224], ['Dagger', 8225], ['bull', 8226], ['hellip', 8230], ['permil', 8240], ['prime', 8242], ['Prime', 8243],
  ['lsaquo', 8249], ['rsaquo', 8250], ['euro', 8364], ['trade', 8482], ['minus', 8722],
]);

/** Windows-1252 code points written as &#150; and the like, read the way browsers read them. */
const CP1252 = [8364, 0, 8218, 402, 8222, 8230, 8224, 8225, 710, 8240, 352, 8249, 338, 0, 381, 0,
  0, 8216, 8217, 8220, 8221, 8226, 8211, 8212, 732, 8482, 353, 8250, 339, 0, 382, 376];

function fromCodePoint(codePoint: number, match: string): string {
  if (codePoint >= 0x80 && codePoint <= 0x9f) codePoint = CP1252[codePoint - 0x80] || 0xfffd;
  if (codePoint === 9 || codePoint === 10 || codePoint === 13) return String.fromCharCode(codePoint);
  if (codePoint < 32 || codePoint === 127) return '';
  if (codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) return match;
  return String.fromCodePoint(codePoint);
}

/** Decodes named, decimal and hexadecimal references in one pass, so "&amp;lt;" reads "&lt;". Unknown names stay as written. */
export function decodeHtmlEntities(value: string): string {
  return value.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{1,31}));/g, (match, decimal?: string, hex?: string, name?: string) => {
    if (decimal) return fromCodePoint(Number(decimal), match);
    if (hex) return fromCodePoint(Number.parseInt(hex, 16), match);
    const codePoint = NAMED.get(name!) ?? NAMED.get(name!.toLowerCase());
    return codePoint === undefined ? match : String.fromCodePoint(codePoint);
  });
}

// Private-use markers for the structure found in the markup, removed before the text is returned.
const LINE = '\u0001', PARAGRAPH = '\u0002', CELL = '\u0003';
const PARAGRAPH_TAGS = 'p|h[1-6]|table|thead|tbody|tfoot|ul|ol|dl|blockquote|pre|section|article|header|footer|center|form|fieldset';
const LINE_TAGS = 'div|tr|li|dt|dd|caption|hr|address|figure|figcaption|nav|main|aside|legend';

/** One table row on one line: its cells joined, a label cell ("Processo:") running into its value. */
function joinCells(line: string): string {
  const cells = line.split(CELL).map(cell => cell.trim()).filter(Boolean);
  return cells.reduce((joined, cell) => !joined ? cell : /:$/.test(joined) ? `${joined} ${cell}` : `${joined} · ${cell}`, '');
}

export function plainTextFromGazette(value: string): string {
  // In markup a line break of the source is only a space; in plain text it is the author's.
  const markup = /<(?:br|p|div|table|tr|td|li|h[1-6])\b/i.test(value);
  const marked = (markup ? value.replace(/\s+/g, ' ') : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|head|title|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(new RegExp(`</?(?:${PARAGRAPH_TAGS})\\b[^>]*>`, 'gi'), PARAGRAPH)
    .replace(new RegExp(`</?(?:${LINE_TAGS})\\b[^>]*>`, 'gi'), LINE)
    .replace(/<\/t[dh]\s*>/gi, CELL)
    .replace(/<\/?[a-z][^>]*>|<![^>]*>/gi, '');
  return decodeHtmlEntities(marked)
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    // A run of block boundaries is one break: a blank line when a paragraph or two breaks are in it.
    .replace(/[\s\u0001\u0002]*[\u0001\u0002][\s\u0001\u0002]*/g, run => run.includes(PARAGRAPH) || /\n[^\n]*\n/.test(run) ? '\n\n' : '\n')
    .split('\n').map(joinCells).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The text in paragraphs to render one by one; a paragraph keeps its single line breaks. */
export function gazetteParagraphs(body: string): string[] {
  return decodeHtmlEntities(body).replace(/\r\n?/g, '\n').split(/\n[^\S\n]*\n\s*/).map(paragraph => paragraph.trim()).filter(Boolean);
}

/** The first words of the text on one line, for a collapsed act. */
export function gazettePreview(body: string, length = 240): string {
  const text = decodeHtmlEntities(body).replace(/\s+/g, ' ').trim();
  return text.length > length ? `${text.slice(0, length).trimEnd()}…` : text;
}
