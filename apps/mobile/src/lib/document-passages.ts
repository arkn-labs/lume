import type { Token, Tokens } from 'marked';
import { lexMarkdown } from '@k5/contracts/markdown-blocks';

/** The server keeps at most this much of the passage a comment sits on. */
export const QUOTE_LIMIT = 500;

/** A stretch of the document's text that a comment can sit on: one line of a paragraph, heading, item or cell. */
export type Passage = { key: string; text: string };

/** The text the reader sees, without the Markdown marks; a line break splits it, as the editor's hard break does. */
function inlineText(tokens: Token[] | undefined): string {
  if (!tokens) return '';
  return tokens.map(token => {
    if (token.type === 'br') return '\n';
    if ('tokens' in token && token.tokens?.length) return inlineText(token.tokens);
    if (token.type === 'image') return '';
    return 'text' in token ? String(token.text) : '';
  }).join('');
}

function blockTexts(token: Token): string[] {
  switch (token.type) {
    case 'heading':
    case 'paragraph':
      return [inlineText((token as Tokens.Heading | Tokens.Paragraph).tokens)];
    case 'text': {
      const value = token as Tokens.Text;
      return [value.tokens?.length ? inlineText(value.tokens) : value.text];
    }
    case 'list':
      return (token as Tokens.List).items.flatMap(item => item.tokens.flatMap(blockTexts));
    case 'blockquote':
      return (token as Tokens.Blockquote).tokens.flatMap(blockTexts);
    case 'table': {
      const table = token as Tokens.Table;
      return [...table.header, ...table.rows.flat()].map(cell => inlineText(cell.tokens));
    }
    case 'code':
      return [(token as Tokens.Code).text];
    default:
      return [];
  }
}

/**
 * The document's passages in reading order. The web finds a comment's quote inside one block of the editor's text,
 * so a quote taken from one of these lines is always found there.
 */
export function documentPassages(markdown: string): Passage[] {
  let tokens: Token[];
  try { tokens = lexMarkdown(markdown); } catch { return []; }
  return tokens.flatMap(blockTexts).flatMap(text => text.split('\n')).map(line => line.trim()).filter(Boolean)
    .map((text, index) => ({ key: `${index}`, text }));
}

/** The first QUOTE_LIMIT characters of a passage, cut at a word when possible. */
export function quoteOf(text: string) {
  if (text.length <= QUOTE_LIMIT) return text;
  const cut = text.slice(0, QUOTE_LIMIT);
  const space = cut.lastIndexOf(' ');
  return (space > QUOTE_LIMIT / 2 ? cut.slice(0, space) : cut).trim();
}

const loose = (text: string) => text.replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR');

/** Whether a quote the person narrowed is still text of the passage, as the web's editor matches it. */
export const quoteFits = (quote: string, passage: string) => Boolean(loose(quote)) && loose(passage).includes(loose(quote));
