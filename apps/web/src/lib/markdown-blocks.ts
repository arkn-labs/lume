import { marked, type Token, type Tokens } from "marked";

/**
 * Pure helpers for the Markdown answer renderer (`src/components/markdown.tsx`).
 *
 * They live outside React so they can be tested without a DOM: trimming the
 * incomplete syntax that flashes while an answer streams, turning a table
 * token into tab-separated text for pasting into Word/Excel/planilhas, and
 * lexing incrementally so finished blocks keep their token identity (and a
 * memoized block component can skip re-rendering them).
 */

const LEX_OPTIONS = { gfm: true, breaks: true } as const;

/** FNV-1a hash of a block's raw source, used to build stable React keys. */
export function hashRaw(raw: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < raw.length; index += 1) {
    hash ^= raw.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** Stable key for a top-level block: its position plus a hash of its raw text. */
export function blockKey(token: Token, index: number): string {
  return `${index}-${token.type}-${hashRaw(token.raw ?? "")}`;
}

/**
 * Link reference definitions (`[id]: url`) are document-global: a definition
 * in the tail can change how the stable prefix lexes, and a definition in the
 * prefix can resolve links in the tail. When either side has one, the
 * incremental cache must not be trusted.
 */
export function hasLinkReferenceDefinitions(text: string): boolean {
  return text.includes("]:");
}

/**
 * Remove the incomplete syntax at the very end of a streaming answer so it
 * does not flash as literal markers (`**`, a stray backtick, a half link).
 * Only the opener is stripped; the words typed so far stay visible. This is
 * applied exclusively while streaming — final text is never altered.
 */
export function trimStreamingMarkers(text: string): string {
  if (!text) return text;
  let result = text;
  // Half-written link: `[rótulo](ende` or `[rótulo][ref` or `[rótulo` at the end.
  result = result.replace(/\[([^\]\n]*)\]\([^)\n]*$/, "$1");
  result = result.replace(/\[([^\]\n]*)\]\[[^\]\n]*$/, "$1");
  result = result.replace(/\[([^\[\]\n]*)$/, "$1");

  type OpenMarker = { kind: string; index: number; length: number };
  const open = new Map<string, OpenMarker>();
  let codeSpan: OpenMarker | null = null;
  let inFence = false;
  const toggle = (kind: string, index: number, length: number) => {
    if (open.has(kind)) open.delete(kind);
    else open.set(kind, { kind, index, length });
  };

  for (let index = 0; index < result.length; ) {
    const char = result[index];
    if (inFence) {
      if (result.startsWith("```", index)) {
        inFence = false;
        index += 3;
      } else {
        index += 1;
      }
      continue;
    }
    if (codeSpan) {
      if (char === "`") codeSpan = null;
      index += 1;
      continue;
    }
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (result.startsWith("```", index)) {
      // An unclosed fence already renders as a code block; never strip it.
      inFence = true;
      index += 3;
      continue;
    }
    if (result.startsWith("**", index)) {
      toggle("strong*", index, 2);
      index += 2;
      continue;
    }
    if (result.startsWith("__", index)) {
      toggle("strong_", index, 2);
      index += 2;
      continue;
    }
    if (char === "`") {
      codeSpan = { kind: "code", index, length: 1 };
      index += 1;
      continue;
    }
    if (char === "*") {
      toggle("em*", index, 1);
      index += 1;
      continue;
    }
    if (char === "_") {
      // An underscore between word characters is literal (snake_case, articles).
      const before = index > 0 ? result[index - 1] : "";
      const after = index + 1 < result.length ? result[index + 1] : "";
      if (!(/[A-Za-z0-9]/.test(before) && /[A-Za-z0-9]/.test(after))) toggle("em_", index, 1);
      index += 1;
      continue;
    }
    index += 1;
  }

  const removals: OpenMarker[] = [...open.values()];
  if (codeSpan) removals.push(codeSpan);
  if (!removals.length) return result;
  removals.sort((a, b) => b.index - a.index);
  for (const marker of removals) {
    result = result.slice(0, marker.index) + result.slice(marker.index + marker.length);
  }
  return result;
}

function tokenText(token: Token): string {
  if (token.type === "br") return " ";
  const value = token as { text?: unknown; tokens?: Token[] };
  if (Array.isArray(value.tokens) && value.tokens.length) return value.tokens.map(tokenText).join("");
  if (typeof value.text === "string") return value.text;
  return "";
}

function cellText(cell: Tokens.TableCell): string {
  const raw = cell.tokens?.length ? cell.tokens.map(tokenText).join("") : (cell.text ?? "");
  return raw.replace(/[\t\r\n]+/g, " ").trim();
}

/** A table token as tab-separated values: header first, one row per line. */
export function tableToTsv(token: Tokens.Table): string {
  const lines = [token.header.map(cellText).join("\t")];
  for (const row of token.rows) lines.push(row.map(cellText).join("\t"));
  return lines.join("\n");
}

export interface MarkdownLexCache {
  text: string;
  tokens: Token[];
  /** Number of leading tokens known finished (all but the last block). */
  stableCount: number;
  /** Character offset where the last (still growing) block starts. */
  stableOffset: number;
}

export interface MarkdownLexResult {
  tokens: Token[];
  cache: MarkdownLexCache;
}

export function lexMarkdown(text: string): Token[] {
  return marked.lexer(text, LEX_OPTIONS) as Token[];
}

function makeCache(text: string, tokens: Token[]): MarkdownLexCache {
  let stableCount = 0;
  let stableOffset = 0;
  if (tokens.length > 1) {
    const candidateCount = tokens.length - 1;
    const candidateOffset = tokens.slice(0, candidateCount).reduce((sum, token) => sum + (token.raw?.length ?? 0), 0);
    const joined = tokens.slice(0, candidateCount).map((token) => token.raw ?? "").join("");
    if (joined === text.slice(0, candidateOffset)) {
      stableCount = candidateCount;
      stableOffset = candidateOffset;
    }
  }
  return { text, tokens, stableCount, stableOffset };
}

/**
 * Lex `text`, reusing the finished blocks of `previous` when the new text
 * only extends the previous last block. Falls back to a full lex when the
 * text diverged, shrank below the stable prefix, or either side carries link
 * reference definitions.
 */
export function lexMarkdownIncremental(text: string, previous: MarkdownLexCache | null): MarkdownLexResult {
  if (previous && previous.text === text) return { tokens: previous.tokens, cache: previous };
  const canReuse = previous
    && previous.stableCount > 0
    && text.length >= previous.stableOffset
    && text.startsWith(previous.text.slice(0, previous.stableOffset))
    && !hasLinkReferenceDefinitions(text)
    && !hasLinkReferenceDefinitions(previous.text);
  if (!canReuse) {
    const tokens = lexMarkdown(text);
    return { tokens, cache: makeCache(text, tokens) };
  }
  const stableTokens = previous.tokens.slice(0, previous.stableCount);
  const tailTokens = lexMarkdown(text.slice(previous.stableOffset));
  const tokens = [...stableTokens, ...tailTokens];
  return { tokens, cache: makeCache(text, tokens) };
}
