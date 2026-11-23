import { Fragment, memo, useMemo, useState, type ReactNode } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import * as WebBrowser from 'expo-web-browser';
import type { Token, Tokens } from 'marked';
import { tokens as designTokens } from '@k5/design-tokens';
import { blockKey, lexMarkdown, lexMarkdownIncremental, trimStreamingMarkers, type MarkdownLexCache } from '@k5/contracts/markdown-blocks';
import { SERVER_URL } from '@/lib/config';
import { useColors } from '@/lib/theme';
import { SANS } from '@/lib/typography';

/**
 * The model answers in Markdown. As on the web, tokens become components, never HTML: a streamed answer is
 * untrusted text, so raw `html` tokens print as text.
 */

type Colors = ReturnType<typeof useColors>;

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });
const BODY = { fontSize: 16, lineHeight: 24 };
const HEADING_SIZES = [20, 18, 17, 16, 16, 16];

/** Same rule as the web: http(s), mail and the Lume's own pages open; `javascript:`, `//host` and `/api/` stay text. */
export function linkTarget(href: string) {
  if (!/^(https?:|mailto:|\/(?![/\\]|api\/))/i.test(href)) return null;
  return href.startsWith('/') ? `${SERVER_URL}${href}` : href;
}

function renderInline(tokens: Token[] | undefined, colors: Colors): ReactNode {
  if (!tokens?.length) return null;
  return tokens.map((token, index) => {
    const key = `${token.type}-${index}`;
    switch (token.type) {
      case 'text': {
        const value = token as Tokens.Text;
        return <Fragment key={key}>{value.tokens?.length ? renderInline(value.tokens, colors) : value.text}</Fragment>;
      }
      case 'strong':
        return <Text key={key} style={{ fontWeight: '600' }}>{renderInline((token as Tokens.Strong).tokens, colors)}</Text>;
      case 'em':
        return <Text key={key} style={{ fontStyle: 'italic' }}>{renderInline((token as Tokens.Em).tokens, colors)}</Text>;
      case 'del':
        return <Text key={key} style={{ textDecorationLine: 'line-through' }}>{renderInline((token as Tokens.Del).tokens, colors)}</Text>;
      case 'codespan':
        return <Text key={key} style={{ fontFamily: MONO, fontSize: 14, backgroundColor: colors.muted }}>{(token as Tokens.Codespan).text}</Text>;
      case 'br':
        return <Fragment key={key}>{'\n'}</Fragment>;
      case 'link': {
        const value = token as Tokens.Link;
        const target = linkTarget(value.href);
        if (!target) return <Fragment key={key}>{renderInline(value.tokens, colors)}</Fragment>;
        return <Text key={key} accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(target)} style={{ color: colors.brandInk, textDecorationLine: 'underline' }}>{renderInline(value.tokens, colors)}</Text>;
      }
      case 'image': {
        const value = token as Tokens.Image;
        return <Fragment key={key}>{value.text || value.title || ''}</Fragment>;
      }
      case 'escape':
        return <Fragment key={key}>{(token as Tokens.Escape).text}</Fragment>;
      case 'html':
        return <Fragment key={key}>{(token as Tokens.HTML).raw}</Fragment>;
      default:
        return <Fragment key={key}>{'text' in token ? String(token.text) : token.raw}</Fragment>;
    }
  });
}

function Paragraph({ children, colors }: { children: ReactNode; colors: Colors }) {
  return <Text selectable style={{ ...BODY, color: colors.foreground }}>{children}</Text>;
}

function ListBlock({ token, colors }: { token: Tokens.List; colors: Colors }) {
  const start = Number(token.start) || 1;
  return (
    <View style={{ gap: 4 }}>
      {token.items.map((item, index) => (
        <View key={index} style={{ flexDirection: 'row', gap: 8 }}>
          <Text style={{ ...BODY, color: colors.mutedForeground, minWidth: 18 }}>{item.task ? (item.checked ? '☑' : '☐') : token.ordered ? `${start + index}.` : '•'}</Text>
          <View style={{ flex: 1, gap: 4 }}>{renderBlocks(item.tokens, colors, true)}</View>
        </View>
      ))}
    </View>
  );
}

function CodeBlock({ token, colors }: { token: Tokens.Code; colors: Colors }) {
  return (
    <ScrollView horizontal style={{ borderRadius: designTokens.radii.sm, backgroundColor: colors.muted }} contentContainerStyle={{ padding: 12 }}>
      <Text selectable style={{ fontFamily: MONO, fontSize: 13, lineHeight: 20, color: colors.foreground }}>{token.text}</Text>
    </ScrollView>
  );
}

function TableBlock({ token, colors }: { token: Tokens.Table; colors: Colors }) {
  const cell = (cellToken: Tokens.TableCell, index: number, header: boolean) => (
    <View key={index} style={{ width: 160, padding: 8, borderRightWidth: 1, borderRightColor: colors.border }}>
      <Text selectable style={{ fontSize: header ? 13 : 14, lineHeight: 20, fontWeight: header ? '600' : '400', color: header ? colors.mutedForeground : colors.foreground }}>{renderInline(cellToken.tokens, colors)}</Text>
    </View>
  );
  return (
    <ScrollView horizontal style={{ borderWidth: 1, borderColor: colors.border, borderRadius: designTokens.radii.sm }}>
      <View>
        <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border }}>{token.header.map((item, index) => cell(item, index, true))}</View>
        {token.rows.map((row, rowIndex) => (
          <View key={rowIndex} style={{ flexDirection: 'row', borderBottomWidth: rowIndex < token.rows.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>{row.map((item, index) => cell(item, index, false))}</View>
        ))}
      </View>
    </ScrollView>
  );
}

function renderBlock(token: Token, colors: Colors, tight = false): ReactNode {
  switch (token.type) {
    case 'space':
      return null;
    case 'heading': {
      const value = token as Tokens.Heading;
      const size = HEADING_SIZES[Math.min(Math.max(value.depth, 1), 6) - 1];
      // The site sets the chat in DM Sans, headings included; only page titles are in Lora.
      return <Text accessibilityRole="header" selectable style={{ fontSize: size, lineHeight: size + 6, fontFamily: SANS['600'], color: colors.foreground, marginTop: 4 }}>{renderInline(value.tokens, colors)}</Text>;
    }
    case 'paragraph':
      return <Paragraph colors={colors}>{renderInline((token as Tokens.Paragraph).tokens, colors)}</Paragraph>;
    case 'text': {
      const value = token as Tokens.Text;
      return <Paragraph colors={colors}>{value.tokens?.length ? renderInline(value.tokens, colors) : value.text}</Paragraph>;
    }
    case 'list':
      return <ListBlock token={token as Tokens.List} colors={colors} />;
    case 'code':
      return <CodeBlock token={token as Tokens.Code} colors={colors} />;
    case 'blockquote':
      return <View style={{ borderLeftWidth: 2, borderLeftColor: colors.borderStrong, paddingLeft: 12, gap: 8 }}>{renderBlocks((token as Tokens.Blockquote).tokens, colors)}</View>;
    case 'hr':
      return <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 8 }} />;
    case 'table':
      return <TableBlock token={token as Tokens.Table} colors={colors} />;
    case 'html':
      return <Paragraph colors={colors}>{(token as Tokens.HTML).raw}</Paragraph>;
    default:
      return tight ? null : <Paragraph colors={colors}>{'text' in token ? String(token.text) : token.raw}</Paragraph>;
  }
}

function renderBlocks(tokens: Token[] | undefined, colors: Colors, tight = false): ReactNode {
  if (!tokens?.length) return null;
  return tokens.map((token, index) => <Block key={blockKey(token, index)} token={token} colors={colors} tight={tight} />);
}

/** While an answer streams, finished blocks keep their token object, so memo re-renders only the growing one. */
const Block = memo(function Block({ token, colors, tight = false }: { token: Token; colors: Colors; tight?: boolean }) {
  return <>{renderBlock(token, colors, tight)}</>;
});

export const Markdown = memo(function Markdown({ text, streaming = false }: { text: string; streaming?: boolean }) {
  const colors = useColors();
  const [cache, setCache] = useState<MarkdownLexCache | null>(null);
  const prepared = streaming ? trimStreamingMarkers(text) : text;
  // The finished answer is always lexed whole, so the reused prefix can never change how it reads.
  const finalTokens = useMemo(() => {
    if (streaming) return null;
    try { return lexMarkdown(prepared); } catch { return null; }
  }, [streaming, prepared]);
  let tokens: Token[] | null = finalTokens;
  let nextCache = cache;
  if (streaming) {
    try {
      const result = lexMarkdownIncremental(prepared, cache);
      tokens = result.tokens;
      nextCache = result.cache;
    } catch {
      tokens = null;
    }
  }
  // The lex cache is adjusted during render, so the next chunk can reuse the finished blocks.
  if (streaming && nextCache && nextCache !== cache) setCache(nextCache);
  if (!tokens) return <Paragraph colors={colors}>{text}</Paragraph>;
  return <View style={{ gap: 12 }}>{tokens.map((token, index) => <Block key={blockKey(token, index)} token={token} colors={colors} />)}</View>;
});
