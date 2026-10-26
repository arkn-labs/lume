import { Lexer, type Token, type Tokens } from 'marked';
import { plainText } from '@/lib/document-pdfcn-model';

/**
 * Whether a passage the person selected in the editor belongs to the saved document. The editor
 * gives plain text (blocks joined by a line break, no `#`, `**` or list marks), while the document is
 * stored as Markdown, escaped by the editor (`\[`, `&amp;`). Both sides become the same plain text
 * before the containment check, which stays exact: the passage must be in the saved version.
 */
export function selectionInSource(markdown: string, excerpt: string) {
  const target = normalize(excerpt);
  return Boolean(target) && normalize(markdownText(markdown)).includes(target);
}

/** The document's text as the editor shows it: one line per block, inline marks and escapes resolved. */
export function markdownText(markdown: string) {
  const lines: string[] = [];
  blocks(new Lexer().lex(markdown), lines);
  return lines.join('\n');
}

function blocks(tokens: Token[], lines: string[]) {
  for (const token of tokens) {
    switch (token.type) {
      case 'space': case 'hr': break;
      case 'list': for (const item of (token as Tokens.List).items) blocks(item.tokens, lines); break;
      case 'blockquote': blocks((token as Tokens.Blockquote).tokens, lines); break;
      case 'table': {
        const table = token as Tokens.Table;
        lines.push(...table.header.map(cell => plainText(cell.tokens)));
        for (const row of table.rows) lines.push(...row.map(cell => plainText(cell.tokens)));
        break;
      }
      default: lines.push('tokens' in token && Array.isArray(token.tokens) ? plainText(token.tokens) : 'text' in token && typeof token.text === 'string' ? token.text : token.raw);
    }
  }
}

const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const decode = (text: string) => text.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, entity => entities[entity]);

/** The editor may encode `&` twice (`&amp;amp;`); spaces of any kind count as one. */
function normalize(text: string) {
  return decode(decode(text)).normalize('NFC').replace(/\s+/g, ' ').trim();
}
