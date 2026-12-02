import { renderSerializedDoc } from '@formepdf/core';
import { Document, Page, View, Image, serialize, Strong, Em, Link } from '@formepdf/react';
import { marked, type Token, type Tokens } from 'marked';
import { Fragment, type ReactNode } from 'react';
import { planBlocks, pdfChrome, type OfficePdfBranding, type PdfBlock, type PdfSigner } from '@/lib/document-pdfcn-model';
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

function inline(tokens: Token[]): ReactNode[] {
  return tokens.map((token, index): ReactNode => {
    switch (token.type) {
      case 'strong': return <Strong key={index}>{inline(token.tokens ?? [])}</Strong>;
      case 'em': return <Em key={index}>{inline(token.tokens ?? [])}</Em>;
      case 'link': return /^https?:\/\//i.test(token.href) ? <Link key={index} href={token.href}>{inline(token.tokens ?? [])}</Link> : inline(token.tokens ?? []);
      case 'br': return '\n';
      case 'text': return token.tokens?.length ? inline(token.tokens) : token.text;
      default: return 'text' in token && typeof token.text === 'string' ? token.text : token.raw;
    }
  });
}

function blocks(tokens: Token[]): ReactNode[] {
  return tokens.map((token, index): ReactNode => {
    switch (token.type) {
      case 'space': case 'def': return null;
      case 'heading': return <Heading key={index} level={token.depth <= 1 ? 1 : token.depth === 2 ? 2 : 3} style={{ fontSize: token.depth <= 1 ? 20 : 15 }}>{inline(token.tokens ?? [])}</Heading>;
      case 'paragraph': case 'text': return <Text key={index}>{token.tokens?.length ? inline(token.tokens) : token.text}</Text>;
      case 'blockquote': return <View key={index} style={{ borderLeftWidth: 1, paddingLeft: 12, marginBottom: 10 }}>{blocks(token.tokens ?? [])}</View>;
      case 'list': return <View key={index} style={{ marginLeft: 12 }}>{token.items.map((item: Tokens.ListItem, row: number) => <View key={row} style={{ flexDirection: 'row' }}>
        <Text style={{ width: 24 }}>{token.ordered ? `${(typeof token.start === 'number' ? token.start : 1) + row}.` : '•'}</Text><View style={{ flex: 1 }}>{blocks(item.tokens)}</View>
      </View>)}</View>;
      case 'table': return <Table key={index} variant="line"><TableHeader><TableRow>{token.header.map((cell: Tokens.TableCell, col: number) => <TableCell key={col} header>{inline(cell.tokens)}</TableCell>)}</TableRow></TableHeader>
        <TableBody>{token.rows.map((row: Tokens.TableCell[], n: number) => <TableRow key={n}>{row.map((cell: Tokens.TableCell, col: number) => <TableCell key={col}>{inline(cell.tokens)}</TableCell>)}</TableRow>)}</TableBody></Table>;
      case 'hr': return <Divider key={index} />;
      default: return <Text key={index}>{'text' in token && typeof token.text === 'string' ? token.text : token.raw}</Text>;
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
      case 'keyValue': return <KeepTogether key={index}><KeyValue items={block.items} divided labelFlex={1} style={{ marginBottom: 10 }} /></KeepTogether>;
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
    ? <Image src={chrome.logoDataUri} style={{ width: 44, height: 44 }} />
    : undefined;
  return renderSerializedDoc({ ...serialize(<Document title={input.title} author="Justisia"><Page size="A4" margin={54}>
    {chrome.header ? (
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
    <PageFooter fixed variant="minimal" marginTop={0} leftText={chrome.footerTitle}
      rightText={<View style={{ width: 110 }}><PageNumber align="right" format={chrome.pageFormat} /></View>} />
    {planned(planBlocks(marked.lexer(input.content)))}
  </Page></Document>) });
}
