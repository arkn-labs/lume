"use client";

import { Fragment, memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckIcon, CopyIcon } from "@/components/ui/icons";
import { type Token, type Tokens } from "marked";
import { blockKey, lexMarkdown, lexMarkdownIncremental, tableToTsv, trimStreamingMarkers, type MarkdownLexCache } from "@/lib/markdown-blocks";
import { dropPartialMark, hasMarks } from "@/lib/citations/marks";
import { MarkedText } from "@/components/playbooks/marked-text";

/**
 * The model answers in Markdown. Rendering it as plain text is what puts `## Título` and `**negrito**`
 * on screen verbatim.
 *
 * Tokens are turned into React elements instead of HTML: a streamed answer is untrusted text, and
 * `dangerouslySetInnerHTML` would make every response an injection surface. Raw `html` tokens are
 * printed as text for the same reason.
 */

/** Plain text, with the answer's verification marks ("[conferido dez/2026]", "[verificar]") as colored words. */
const plain = (text: string, key: string) => <Fragment key={key}>{hasMarks(text) ? <MarkedText text={text} /> : text}</Fragment>;

const inlineRenderers: Record<string, (token: Token, key: string) => ReactNode> = {
  text: (token, key) => {
    const value = token as Tokens.Text;
    return value.tokens?.length ? <Fragment key={key}>{renderInline(value.tokens)}</Fragment> : plain(value.text, key);
  },
  escape: (token, key) => <Fragment key={key}>{(token as Tokens.Escape).text}</Fragment>,
  html: (token, key) => <Fragment key={key}>{(token as Tokens.HTML).raw}</Fragment>,
  strong: (token, key) => <strong key={key} className="font-medium text-foreground">{renderInline((token as Tokens.Strong).tokens)}</strong>,
  em: (token, key) => <em key={key}>{renderInline((token as Tokens.Em).tokens)}</em>,
  del: (token, key) => <del key={key}>{renderInline((token as Tokens.Del).tokens)}</del>,
  codespan: (token, key) => <code key={key} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">{(token as Tokens.Codespan).text}</code>,
  br: (_token, key) => <br key={key} />,
  link: (token, key) => {
    const value = token as Tokens.Link;
    // Only http(s), mail and the app's own pages become anchors; `javascript:` and friends stay inert
    // text, and so do `//host` and `/api/` links: the model hands files over as Lume documents, never as
    // a download address.
    const safe = /^(https?:|mailto:|\/(?![/\\]|api\/))/i.test(value.href);
    if (!safe) return <Fragment key={key}>{renderInline(value.tokens)}</Fragment>;
    return <a key={key} href={value.href} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2 hover:text-muted-foreground">{renderInline(value.tokens)}</a>;
  },
  image: (token, key) => <Fragment key={key}>{(token as Tokens.Image).text || (token as Tokens.Image).title || ""}</Fragment>,
};

function renderInline(tokens: Token[] | undefined): ReactNode {
  if (!tokens?.length) return null;
  return tokens.map((token, index) => {
    const key = `${token.type}-${index}`;
    const renderer = inlineRenderers[token.type];
    if (renderer) return renderer(token, key);
    return <Fragment key={key}>{"text" in token ? String(token.text) : token.raw}</Fragment>;
  });
}

const headingClasses = ["text-lg font-medium", "text-base font-medium", "text-sm font-medium", "text-sm font-medium", "text-sm font-medium", "text-sm font-medium"];

function ListItems({ token }: { token: Tokens.List }) {
  return token.items.map((item, index) => (
    <li key={index} className="pl-1">
      {item.task && <input type="checkbox" checked={item.checked} readOnly className="mr-2 size-3.5 accent-foreground" aria-hidden="true" />}
      {renderBlocks(item.tokens, true)}
    </li>
  ));
}

/** Quiet copy button with "Copiado" feedback, announced politely. */
function CopyTextButton({ value, label, visibleLabel = "Copiar" }: { value: string; label: string; visibleLabel?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      return;
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={label}
      className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
    >
      {copied ? <CheckIcon className="size-3.5" aria-hidden="true" /> : <CopyIcon className="size-3.5" aria-hidden="true" />}
      <span>{copied ? "Copiado" : visibleLabel}</span>
      <span role="status" aria-live="polite" className="sr-only">{copied ? "Copiado" : ""}</span>
    </button>
  );
}

function CodeBlock({ token }: { token: Tokens.Code }) {
  const language = token.lang?.trim().split(/\s+/)[0] || "";
  return (
    <div className="my-3 overflow-hidden rounded-md bg-muted first:mt-0 last:mb-0">
      <div className="flex min-h-9 items-center justify-between gap-2 border-b border-border px-3">
        <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">{language || "Código"}</span>
        <CopyTextButton value={token.text} label="Copiar código" />
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[13px] leading-6"><code>{token.text}</code></pre>
    </div>
  );
}

const alignClasses: Record<string, string> = { left: "text-left", center: "text-center", right: "text-right" };

function TableBlock({ token }: { token: Tokens.Table }) {
  const alignOf = (cell: Tokens.TableCell, index: number) => alignClasses[cell.align ?? token.align[index] ?? "left"] ?? "text-left";
  return (
    <div className="my-3 first:mt-0 last:mb-0">
      <div className="flex justify-end pb-1">
        <CopyTextButton value={tableToTsv(token)} label="Copiar tabela" visibleLabel="Copiar tabela" />
      </div>
      {/* The table takes the answer's width and its cells wrap; only a table with many columns scrolls,
          on the canvas's thin scrollbar. */}
      <div className="overflow-x-auto rounded-lg border border-border [scrollbar-color:var(--border-strong)_transparent] [scrollbar-width:thin]">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-border">{token.header.map((cell, cellIndex) => <th key={cellIndex} className={`min-w-28 px-3 py-2 align-bottom text-[12.5px] font-medium text-muted-foreground ${alignOf(cell, cellIndex)}`}>{renderInline(cell.tokens)}</th>)}</tr>
          </thead>
          <tbody>
            {token.rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-b border-border last:border-b-0">
                {row.map((cell, cellIndex) => <td key={cellIndex} className={`min-w-28 max-w-md px-3 py-2 align-top text-[13.5px] leading-snug break-words ${alignOf(cell, cellIndex)}`}>{renderInline(cell.tokens)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function renderBlock(token: Token, tight = false): ReactNode {
  switch (token.type) {
    case "space":
      return null;
    case "heading": {
      const value = token as Tokens.Heading;
      const level = Math.min(Math.max(value.depth, 1), 6);
      const Tag = `h${level}` as "h1";
      return <Tag className={`mt-5 mb-2 first:mt-0 ${headingClasses[level - 1]}`}>{renderInline(value.tokens)}</Tag>;
    }
    case "paragraph": {
      const value = token as Tokens.Paragraph;
      if (tight) return <>{renderInline(value.tokens)}</>;
      return <p className="my-3 first:mt-0 last:mb-0">{renderInline(value.tokens)}</p>;
    }
    case "text": {
      const value = token as Tokens.Text;
      return <>{value.tokens?.length ? renderInline(value.tokens) : plain(value.text, "text")}</>;
    }
    case "list": {
      const value = token as Tokens.List;
      const className = "my-3 grid gap-1 pl-5 first:mt-0 last:mb-0";
      return value.ordered
        ? <ol start={Number(value.start) || 1} className={`${className} list-decimal`}><ListItems token={value} /></ol>
        : <ul className={`${className} list-disc`}><ListItems token={value} /></ul>;
    }
    case "code":
      return <CodeBlock token={token as Tokens.Code} />;
    case "blockquote": {
      const value = token as Tokens.Blockquote;
      return <blockquote className="my-3 border-l-2 pl-3 text-muted-foreground first:mt-0 last:mb-0">{renderBlocks(value.tokens)}</blockquote>;
    }
    case "hr":
      return <hr className="my-5" />;
    case "table":
      return <TableBlock token={token as Tokens.Table} />;
    case "html":
      return <>{(token as Tokens.HTML).raw}</>;
    default:
      return <>{"text" in token ? String(token.text) : token.raw}</>;
  }
}

function renderBlocks(tokens: Token[] | undefined, tight = false): ReactNode {
  if (!tokens?.length) return null;
  return tokens.map((token, index) => <Block key={blockKey(token, index)} token={token} tight={tight} />);
}

/**
 * One top-level block. While an answer streams, finished blocks keep their
 * token object (see `lexMarkdownIncremental`), so memo skips re-rendering
 * them and only the last, still growing, block updates.
 */
const Block = memo(function Block({ token, tight = false }: { token: Token; tight?: boolean }) {
  return <>{renderBlock(token, tight)}</>;
});

/** Markdown answer body. While streaming, only the last block re-renders per chunk. */
export const Markdown = memo(function Markdown({ text, streaming = false }: { text: string; streaming?: boolean }) {
  const [cache, setCache] = useState<MarkdownLexCache | null>(null);
  const prepared = streaming ? trimStreamingMarkers(dropPartialMark(text)) : text;
  // The finished answer is always lexed whole, so the reused prefix can never change how it reads.
  const finalTokens = useMemo(() => {
    if (streaming) return null;
    try { return lexMarkdown(prepared); } catch { return null; }
  }, [streaming, prepared]);
  let tokens: Token[] | null = finalTokens;
  let nextCache: MarkdownLexCache | null = cache;
  if (streaming) {
    try {
      const result = lexMarkdownIncremental(prepared, cache);
      tokens = result.tokens;
      nextCache = result.cache;
    } catch {
      tokens = null;
    }
  }
  // Keep the lex cache in state, adjusted during render (React re-renders
  // before committing), so the next chunk can reuse the finished blocks.
  if (streaming && nextCache && nextCache !== cache) setCache(nextCache);
  if (!tokens) return <p className="whitespace-pre-wrap">{text}</p>;
  return <>{tokens.map((token, index) => <Block key={blockKey(token, index)} token={token} />)}</>;
});
