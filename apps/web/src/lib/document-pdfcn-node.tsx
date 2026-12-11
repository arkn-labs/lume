import { renderSerializedDoc } from '@formepdf/core';
import { Document, Page, View, Image, serialize, Strong, Em, Link } from '@formepdf/react';
import { marked, type Token, type Tokens } from 'marked';
import { Fragment, type ReactNode } from 'react';
import {
  decodeHtmlEntities,
  isBlankParagraph,
  joinCurrencyTokens,
  MAX_KEEP_KEY_VALUE_ITEMS,
  letteredListFromParagraph,
  pdfChrome,
  plainText,
  planBlocks,
  planTableLayout,
  type OfficePdfBranding,
  type PdfBlock,
  type PdfLetteredItem,
  type PdfSigner,
} from '@/lib/document-pdfcn-model';
import { Divider } from '@/components/pdf/divider/divider';
import { KeepTogether } from '@/components/pdf/keep-together/keep-together';
import { KeyValue } from '@/components/pdf/key-value/key-value';
import { PageFooter } from '@/components/pdf/page-footer/page-footer';
import { PageHeader } from '@/components/pdf/page-header/page-header';
import { PageNumber } from '@/components/pdf/page-number/page-number';
import { PdfSignatureBlock } from '@/components/pdf/signature/signature';
import { Text } from '@/components/pdf/text/text';
import { Heading } from '@/components/pdf/heading/heading';
import { Table, TableBody, TableHeader, TableRow, TableCell } from '@/components/pdf/table/table';

// A marker row is kept whole only up to this estimate, well under a page even for wide or nested text.
const ROW_CHARS_PER_LINE = 60;
const MAX_ROW_LINES = 24;

function cleanText(text: string, joinCurrency = false): string {
  const decoded = decodeHtmlEntities(text);
  return joinCurrency ? joinCurrencyTokens(decoded) : decoded;
}

function inline(tokens: Token[], options?: { joinCurrency?: boolean }): ReactNode[] {
  const joinCurrency = options?.joinCurrency ?? false;
  return tokens.map((token, index): ReactNode => {
    switch (token.type) {
      case 'strong': return <Strong key={index}>{inline(token.tokens ?? [], options)}</Strong>;
      case 'em': return <Em key={index}>{inline(token.tokens ?? [], options)}</Em>;
      case 'codespan': return joinCurrency ? joinCurrencyTokens(token.text) : token.text;
      case 'link': return /^https?:\/\//i.test(token.href) ? <Link key={index} href={token.href}>{inline(token.tokens ?? [], options)}</Link> : inline(token.tokens ?? [], options);
      case 'br': return '\n';
      case 'text': return token.tokens?.length ? inline(token.tokens, options) : cleanText(token.text, joinCurrency);
      case 'escape': return joinCurrency ? joinCurrencyTokens(token.text) : token.text;
      default: return cleanText('text' in token && typeof token.text === 'string' ? token.text : token.raw, joinCurrency);
    }
  });
}

function markerColumnWidth(markers: string[]): number {
  const longest = markers.reduce((max, marker) => Math.max(max, marker.length), 0);
  return longest <= 3 ? 24 : Math.max(24, longest * 6 + 10);
}

/**
 * A marker beside its paragraph is a flex row, and Forme 0.27 cannot split a row across pages:
 * `layout_flex_row` (engine/src/layout/mod.rs) moves the tallest column's pages out of its fragment
 * and only then looks for the columns that end on the last page. When only the paragraph crossed the
 * break nothing matches, the cursor becomes f64::MIN and every later block is drawn off the page; when
 * the marker crossed too, the row ends at the marker and the next block overlaps the paragraph.
 * So the row is `wrap={false}`: it moves whole, marker included. That only holds while the row fits
 * a page, so a paragraph too long for that drops the row and starts with its marker inline.
 */
function markerParagraph(marker: string, markerWidth: number, content: ReactNode, text: string, key?: number): ReactNode {
  let lines = 0;
  for (const line of text.split('\n')) lines += Math.max(1, Math.ceil(line.length / ROW_CHARS_PER_LINE));
  if (lines > MAX_ROW_LINES) return <Text key={key}>{marker}{'  '}{content}</Text>;
  return (
    <View key={key} wrap={false} style={{ flexDirection: 'row' }}>
      <Text noMargin style={{ width: markerWidth }}>{marker}</Text>
      <View style={{ flex: 1 }}><Text>{content}</Text></View>
    </View>
  );
}

/** Only the first paragraph shares a row with the marker; nested lists and later blocks flow below it, indented. */
function renderListRow(key: number, marker: string, itemTokens: Token[], markerWidth: number): ReactNode {
  const visible = itemTokens.filter(token => token.type !== 'space' && token.type !== 'def' && !isBlankParagraph(token));
  const first = visible[0];
  const lead = first?.type === 'paragraph' || first?.type === 'text';
  const head = lead
    ? markerParagraph(marker, markerWidth, first.tokens?.length ? inline(first.tokens) : cleanText(first.text), first.tokens?.length ? plainText(first.tokens) : cleanText(first.text))
    : <Text noMargin style={{ width: markerWidth }}>{marker}</Text>;
  const below = lead ? visible.slice(1) : visible;
  return (
    <View key={key}>
      {head}
      {below.length ? <View style={{ marginLeft: markerWidth }}>{blocks(below)}</View> : null}
    </View>
  );
}

function renderLetteredList(items: PdfLetteredItem[], key?: number): ReactNode {
  const markerWidth = markerColumnWidth(items.map(item => item.marker));
  return (
    <View key={key} style={{ marginLeft: 12 }}>
      {items.map((item, row) => {
        const parsed = marked.Lexer.lexInline(item.text);
        return markerParagraph(item.marker, markerWidth, inline(parsed), plainText(parsed), row);
      })}
    </View>
  );
}

function renderTable(token: Tokens.Table, key: number): ReactNode {
  const layout = planTableLayout(token);
  const cellStyle = layout.paddingHorizontal !== undefined || layout.paddingVertical !== undefined
    ? { paddingHorizontal: layout.paddingHorizontal, paddingVertical: layout.paddingVertical }
    : undefined;
  const cellTextStyle = layout.fontSize !== undefined ? { fontSize: layout.fontSize } : undefined;
  return (
    <Table key={key} variant="line">
      <TableHeader>
        <TableRow header>
          {token.header.map((cell: Tokens.TableCell, col: number) => (
            <TableCell
              key={col}
              header
              align={token.align?.[col] ?? undefined}
              width={layout.columnWidths[col]}
              style={cellStyle}
              textStyle={cellTextStyle}
            >
              {inline(cell.tokens, { joinCurrency: true })}
            </TableCell>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {token.rows.map((row: Tokens.TableCell[], n: number) => (
          <TableRow key={n}>
            {row.map((cell: Tokens.TableCell, col: number) => (
              <TableCell
                key={col}
                align={token.align?.[col] ?? undefined}
                width={layout.columnWidths[col]}
                style={cellStyle}
                textStyle={cellTextStyle}
              >
                {inline(cell.tokens, { joinCurrency: true })}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// The office's color on titles and section headings, set for the document being rendered. Rendering is
// one synchronous pass per call, so a module value does not leak between documents.
let headingColor: string | undefined;

function blocks(tokens: Token[]): ReactNode[] {
  return tokens.map((token, index): ReactNode => {
    switch (token.type) {
      case 'space': case 'def': return null;
      case 'heading': return <Heading key={index} level={token.depth <= 1 ? 1 : token.depth === 2 ? 2 : 3} color={token.depth <= 2 ? headingColor : undefined} style={{ fontSize: token.depth <= 1 ? 20 : 15 }}>{inline(token.tokens ?? [])}</Heading>;
      case 'paragraph': {
        if (isBlankParagraph(token)) return null;
        const lettered = letteredListFromParagraph(token as Tokens.Paragraph);
        if (lettered) return renderLetteredList(lettered, index);
        return <Text key={index}>{token.tokens?.length ? inline(token.tokens) : cleanText(token.text)}</Text>;
      }
      case 'text': {
        if (isBlankParagraph(token)) return null;
        return <Text key={index}>{token.tokens?.length ? inline(token.tokens) : cleanText(token.text)}</Text>;
      }
      case 'blockquote': return <View key={index} style={{ borderLeftWidth: 1, paddingLeft: 12, marginBottom: 10 }}>{blocks(token.tokens ?? [])}</View>;
      case 'list': {
        const listToken = token as Tokens.List;
        const start = typeof listToken.start === 'number' ? listToken.start : 1;
        const markers = listToken.items.map((_, row) => (listToken.ordered ? `${start + row}.` : '•'));
        const markerWidth = markerColumnWidth(markers);
        return (
          <View key={index} style={{ marginLeft: 12 }}>
            {listToken.items.map((item: Tokens.ListItem, row: number) => renderListRow(row, markers[row], item.tokens, markerWidth))}
          </View>
        );
      }
      case 'table': return renderTable(token as Tokens.Table, index);
      case 'hr': return <Divider key={index} />;
      case 'code': return <Text key={index}>{token.text}</Text>;
      default: return <Text key={index}>{cleanText('text' in token && typeof token.text === 'string' ? token.text : token.raw)}</Text>;
    }
  });
}

/** A blank label keeps both lines level when only one signer in the row has a role above the line. */
function signer(item: PdfSigner, row: PdfSigner[]) {
  return { label: item.label ?? (row.some(other => other.label) ? ' ' : ''), name: item.name, title: item.title ?? '' };
}

function planned(plan: PdfBlock[]): ReactNode[] {
  return plan.map((block, index): ReactNode => {
    switch (block.kind) {
      case 'token': return <Fragment key={index}>{blocks([block.token])}</Fragment>;
      case 'keep': return <KeepTogether key={index}>{blocks(block.tokens)}</KeepTogether>;
      case 'keyValue': {
        const kv = <KeyValue items={block.items} divided labelFlex={1} style={{ marginBottom: 10 }} />;
        return block.items.length <= MAX_KEEP_KEY_VALUE_ITEMS ? <KeepTogether key={index}>{block.heading ? blocks([block.heading]) : null}{kv}</KeepTogether> : <Fragment key={index}>{kv}</Fragment>;
      }
      case 'letteredList': return renderLetteredList(block.items, index);
      case 'signatures': return <KeepTogether key={index}>
        {block.lead ? blocks([block.lead]) : null}
        {block.rows.map((row, at) => row.length === 2
          ? <PdfSignatureBlock key={at} variant="double" signers={[signer(row[0], row), signer(row[1], row)]} />
          : <PdfSignatureBlock key={at} variant="single" label={row[0].label ?? ''} name={row[0].name} title={row[0].title} style={{ width: '48%' }} />)}
      </KeepTogether>;
    }
  });
}

/** `officeName` and `branding` come from the authenticated session's office, never from the document text. */
export async function renderPdfcnDocument(input: { title: string; content: string; officeName?: string | null; branding?: OfficePdfBranding | null }): Promise<Uint8Array> {
  // Only fixed project components consume parsed Markdown. No scripts, remote assets or model JSX.
  const chrome = pdfChrome(input);
  const rightLine1 = [chrome.phone, chrome.email].filter(Boolean).join(' · ') || undefined;
  const rightLine2 = chrome.address || undefined;
  const logoNode = chrome.logoDataUri
    // eslint-disable-next-line jsx-a11y/alt-text
    ? <Image src={chrome.logoDataUri} style={{ width: chrome.logoWidth, height: chrome.logoHeight }} />
    : undefined;
  headingColor = chrome.brandColor;
  const paper = chrome.letterhead;
  // On the office's own stationery the page already carries its header and footer: only the text and the page count are added.
  const page = paper
    ? { margin: { top: paper.top, right: paper.side, bottom: paper.bottom, left: paper.side }, backgroundImage: paper.dataUri, backgroundSize: 'fill' as const }
    : { margin: 54 };
  return renderSerializedDoc({ ...serialize(<Document title={input.title} author="Justisia"><Page size="A4" {...page}>
    {chrome.header && !paper ? (
      <PageHeader
        fixed
        variant={chrome.variant}
        title={chrome.header}
        subtitle={chrome.subtitle}
        titleColor={chrome.brandColor}
        logo={logoNode}
        address={chrome.address}
        phone={chrome.phone}
        email={chrome.email}
        rightText={chrome.variant === 'logo-left' ? rightLine1 : undefined}
        rightSubText={chrome.variant === 'logo-left' ? rightLine2 : undefined}
        marginBottom={12}
      />
    ) : null}
    <PageFooter fixed variant="minimal" marginTop={0} leftText={paper ? '' : chrome.footerTitle}
      rightText={<View style={{ width: 110 }}><PageNumber align="right" format={chrome.pageFormat} /></View>} />
    {planned(planBlocks(marked.lexer(input.content)))}
  </Page></Document>) });
}
