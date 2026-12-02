import {
  AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, ImageRun, LevelFormat, Packer,
  PageNumber, Paragraph, Table, TableCell, TableRow, TextRun, WidthType, type ParagraphChild,
} from 'docx';
import { marked, type Token, type Tokens } from 'marked';
import PizZip from 'pizzip';
import { plainText, signerFromLines, type PdfSigner } from './document-pdfcn-model';
import type { OfficeDocxBranding } from './office-profile';

type Run = { text: string; bold?: boolean; italic?: boolean; break?: boolean };
type Block =
  | { kind: 'heading'; level: number; runs: Run[] }
  | { kind: 'paragraph'; runs: Run[]; quote?: boolean; indent?: number }
  | { kind: 'item'; ordered: boolean; marker: string; start: number; list: number; level: number; runs: Run[] }
  | { kind: 'table'; header: Run[][]; rows: Run[][][] }
  | { kind: 'signature'; signer: PdfSigner };

// Only characters allowed in XML 1.0 survive; everything else (control chars, lone surrogates) is dropped.
const sanitize = (text: string) => text.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
export function xmlEscape(text: string) { return sanitize(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function textRuns(text: string, style: Omit<Run, 'text'>): Run[] {
  return text.split('\n').flatMap((line, i) => [...(i ? [{ text: '', break: true }] : []), ...(line ? [{ ...style, text: line }] : [])]);
}
function inline(tokens: Token[] | undefined, style: Omit<Run, 'text'> = {}): Run[] {
  return (tokens ?? []).flatMap((token): Run[] => {
    switch (token.type) {
      case 'strong': return inline(token.tokens, { ...style, bold: true });
      case 'em': return inline(token.tokens, { ...style, italic: true });
      case 'br': return [{ text: '', break: true }];
      case 'link': case 'del': return inline(token.tokens, style);
      case 'image': return textRuns((token as Tokens.Image).text, style);
      case 'text': return token.tokens?.length ? inline(token.tokens, style) : textRuns(token.text, style);
      default: return textRuns('text' in token && typeof token.text === 'string' ? token.text : token.raw, style);
    }
  });
}

const isSignatureRule = (token: Token | undefined): token is Tokens.Hr =>
  token?.type === 'hr' && /^_{3,}$/.test(token.raw.trim());

/** Markdown subset produced by the editor (headings, bold, italic, lists, quotes, signatures) as Word-neutral blocks. */
function markdownBlocks(content: string): Block[] {
  const blocks: Block[] = [];
  let lists = 0;
  const walk = (tokens: Token[], quote: boolean, level: number) => {
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index];
      // Preserve signature conventions (`______` + signer lines) that the drafting prompt generates.
      if (!quote && level === 0 && isSignatureRule(token)) {
        const next = tokens[index + 1];
        if (next?.type === 'paragraph') {
          const signer = signerFromLines(plainText(next.tokens ?? []).split('\n'));
          if (signer) {
            blocks.push({ kind: 'signature', signer });
            index += 1;
            continue;
          }
        }
        continue;
      }
      switch (token.type) {
        case 'space': case 'def': case 'hr': break;
        case 'heading': blocks.push({ kind: 'heading', level: Math.min(token.depth, 3), runs: inline(token.tokens) }); break;
        case 'paragraph': case 'text': blocks.push({ kind: 'paragraph', runs: token.tokens?.length ? inline(token.tokens) : textRuns(token.text, {}), quote, indent: level }); break;
        case 'blockquote': walk(token.tokens ?? [], true, level); break;
        case 'list': {
          const list = token as Tokens.List, id = lists++;
          const start = typeof list.start === 'number' ? list.start : 1;
          list.items.forEach((item, itemIndex) => {
            const [first, ...rest] = item.tokens;
            const firstInline = first && (first.type === 'text' || first.type === 'paragraph');
            blocks.push({ kind: 'item', ordered: list.ordered, marker: list.ordered ? `${start + itemIndex}.` : '•', start, list: id, level, runs: firstInline ? (first.tokens?.length ? inline(first.tokens) : textRuns(first.text, {})) : [] });
            walk(firstInline ? rest : item.tokens, quote, level + 1);
          });
          break;
        }
        case 'table': {
          const table = token as Tokens.Table;
          blocks.push({ kind: 'table', header: table.header.map(cell => inline(cell.tokens)), rows: table.rows.map(row => row.map(cell => inline(cell.tokens))) });
          break;
        }
        default: blocks.push({ kind: 'paragraph', runs: textRuns('text' in token && typeof token.text === 'string' ? token.text : token.raw, {}), quote, indent: level });
      }
    }
  };
  walk(marked.lexer(content.replace(/\r\n?/g, '\n')), false, 0);
  return blocks;
}

// ---- docx library path -------------------------------------------------------------------------

function docxRuns(runs: Run[], bold = false): ParagraphChild[] {
  return runs.map(run => run.break ? new TextRun({ break: 1 }) : new TextRun({ text: sanitize(run.text), bold: bold || run.bold, italics: run.italic }));
}

function plainHeader(branding: OfficeDocxBranding): Header {
  const contact = [branding.phone, branding.email, branding.website].filter(Boolean).join(' · ');
  const textParagraphs: Paragraph[] = [
    new Paragraph({
      spacing: { after: 20 },
      children: [new TextRun({ text: sanitize(branding.officeName), bold: true, size: 22 })],
    }),
  ];
  if (branding.subtitle) {
    textParagraphs.push(new Paragraph({
      spacing: { after: 20 },
      children: [new TextRun({ text: sanitize(branding.subtitle), size: 18, color: '555555' })],
    }));
  }
  if (contact || branding.address) {
    textParagraphs.push(new Paragraph({
      spacing: { after: 0 },
      children: [new TextRun({ text: sanitize([branding.address, contact].filter(Boolean).join(' · ')), size: 16, color: '666666' })],
    }));
  }

  const embeddableLogo = branding.logo && (branding.logo.type === 'image/png' || branding.logo.type === 'image/jpeg')
    ? branding.logo
    : null;
  if (embeddableLogo) {
    const logoRun = new ImageRun({
      type: embeddableLogo.type === 'image/png' ? 'png' : 'jpg',
      data: embeddableLogo.bytes,
      transformation: { width: 42, height: 42 },
    });
    const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
    const bottomRule = { style: BorderStyle.SINGLE, size: 4, color: 'D0D7DE' };
    return new Header({
      children: [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: { top: noBorder, left: noBorder, right: noBorder, insideHorizontal: noBorder, insideVertical: noBorder, bottom: bottomRule },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 12, type: WidthType.PERCENTAGE },
                  children: [new Paragraph({ spacing: { after: 80 }, children: [logoRun] })],
                }),
                new TableCell({
                  width: { size: 88, type: WidthType.PERCENTAGE },
                  children: textParagraphs,
                }),
              ],
            }),
          ],
        }),
      ],
    });
  }

  const last = textParagraphs.at(-1)!;
  textParagraphs[textParagraphs.length - 1] = new Paragraph({
    border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'D0D7DE', space: 4 } },
    spacing: { after: 120 },
    children: [new TextRun({ text: sanitize(branding.officeName), bold: true, size: 22 })],
  });
  if (textParagraphs.length > 1) {
    textParagraphs[textParagraphs.length - 1] = last;
    textParagraphs.push(new Paragraph({
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'D0D7DE', space: 4 } },
      spacing: { after: 120 },
      children: [],
    }));
  }
  return new Header({ children: textParagraphs });
}

function plainFooter(branding: OfficeDocxBranding): Footer {
  const left = branding.footerText?.trim() || branding.officeName;
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'D0D7DE', space: 4 } },
        spacing: { before: 80, after: 0 },
        children: [
          new TextRun({ text: `${sanitize(left)}  ·  Página `, size: 16, color: '666666' }),
          new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '666666' }),
          new TextRun({ text: ' de ', size: 16, color: '666666' }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '666666' }),
        ],
      }),
    ],
  });
}

async function plainDocument(blocks: Block[], branding?: OfficeDocxBranding | null) {
  const starts = [...new Set(blocks.flatMap(b => b.kind === 'item' && b.ordered ? [b.start] : []))];
  const levels = (format: (typeof LevelFormat)[keyof typeof LevelFormat], start = 1) => [0, 1, 2].map(level => ({
    level, format, start, alignment: AlignmentType.LEFT, text: format === LevelFormat.BULLET ? '•' : `%${level + 1}.`,
    style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
  }));
  const children = blocks.flatMap(block => {
    if (block.kind === 'signature') {
      const rows: Paragraph[] = [];
      if (block.signer.label) {
        rows.push(new Paragraph({
          alignment: AlignmentType.CENTER,
          keepNext: true,
          spacing: { before: 280, after: 80 },
          children: [new TextRun({ text: sanitize(block.signer.label), bold: true, size: 20 })],
        }));
      }
      rows.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        keepNext: true,
        spacing: { before: block.signer.label ? 120 : 320, after: 40 },
        children: [new TextRun({ text: '________________________________________' })],
      }));
      rows.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        keepNext: Boolean(block.signer.title),
        spacing: { after: block.signer.title ? 20 : 160 },
        children: [new TextRun({ text: sanitize(block.signer.name), bold: true })],
      }));
      if (block.signer.title) {
        rows.push(new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 160 },
          children: [new TextRun({ text: sanitize(block.signer.title) })],
        }));
      }
      return rows;
    }
    if (block.kind === 'table') {
      const columns = Math.max(block.header.length, ...block.rows.map(row => row.length), 1);
      return [new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [block.header, ...block.rows].map((row, index) => new TableRow({
          tableHeader: index === 0,
          children: Array.from({ length: columns }, (_, column) => new TableCell({ children: [new Paragraph({ spacing: { after: 0 }, children: docxRuns(row[column] ?? [], index === 0) })] })),
        })),
      })];
    }
    if (block.kind === 'heading') return [new Paragraph({ heading: [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3][block.level - 1], keepNext: true, children: docxRuns(block.runs) })];
    if (block.kind === 'item') return [new Paragraph({ numbering: { reference: block.ordered ? `k5-number-${block.start}` : 'k5-bullet', level: Math.min(block.level, 2), instance: block.list }, children: docxRuns(block.runs) })];
    return [new Paragraph({ indent: block.quote || block.indent ? { left: 720 * ((block.indent ?? 0) + (block.quote ? 1 : 0)) } : undefined, children: docxRuns(block.quote ? block.runs.map(r => ({ ...r, italic: true })) : block.runs) })];
  });
  return Packer.toBuffer(new Document({
    styles: { default: { document: { run: { font: 'Arial', size: 22 }, paragraph: { spacing: { after: 160 } } } } },
    numbering: { config: [{ reference: 'k5-bullet', levels: levels(LevelFormat.BULLET) }, ...starts.map(start => ({ reference: `k5-number-${start}`, levels: levels(LevelFormat.DECIMAL, start) }))] },
    sections: [{
      ...(branding ? {
        headers: { default: plainHeader(branding) },
        footers: { default: plainFooter(branding) },
      } : {}),
      children: children.length ? children : [new Paragraph({})],
    }],
  }));
}

// ---- template injection path -------------------------------------------------------------------

const mostCommon = (values: string[]) => [...values.reduce((m, v) => m.set(v, (m.get(v) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
const element = (xml: string, name: string) => new RegExp(`<w:${name}\\b[^>]*/>`).exec(xml)?.[0] ?? '';

/** Extracts fallback pPr/rPr from `word/styles.xml` (Normal style and docDefaults) for blank or style-driven templates. */
function styleDefaults(stylesXml: string) {
  const normal = (stylesXml.match(/<w:style\b[^>]*w:type="paragraph"[^>]*>[\s\S]*?<\/w:style>/g) ?? [])
    .find(style => /w:default="1"/.test(style) || /w:styleId="Normal"/i.test(style) || /<w:name w:val="Normal"/i.test(style)) ?? '';
  const docDefaults = stylesXml.match(/<w:docDefaults>[\s\S]*?<\/w:docDefaults>/)?.[0] ?? '';
  const normalPPr = normal.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/)?.[1] ?? '';
  const defaultPPr = docDefaults.match(/<w:pPrDefault>[\s\S]*?<w:pPr>([\s\S]*?)<\/w:pPr>[\s\S]*?<\/w:pPrDefault>/)?.[1] ?? '';
  const normalRPr = normal.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/)?.[1] ?? '';
  const defaultRPr = docDefaults.match(/<w:rPrDefault>[\s\S]*?<w:rPr>([\s\S]*?)<\/w:rPr>[\s\S]*?<\/w:rPrDefault>/)?.[1] ?? '';
  return {
    pPr: `${normalPPr}${defaultPPr}`,
    rPr: `${normalRPr}${defaultRPr}`,
  };
}

/** Derives body paragraph/run formatting and heading styles from the template, without copying its text. */
function templateFormatting(documentXml: string, stylesXml: string) {
  const body = documentXml.match(/<w:body>([\s\S]*)<\/w:body>/)?.[1] ?? '';
  const paragraphs = body.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) ?? [];
  const texted = paragraphs.filter(p => /<w:t(?:\s[^>]*)?>[^<]/.test(p));
  const bodyPPr = mostCommon(texted.map(p => (p.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/)?.[1] ?? '').replace(/<w:(rPr|pPrChange|sectPr|numPr)\b[\s\S]*?<\/w:\1>/g, '')));
  const bodyRPr = mostCommon(texted.flatMap(p => (p.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) ?? []).filter(r => r.includes('<w:t')).map(r => r.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/)?.[1] ?? '')));
  const defaults = stylesXml ? styleDefaults(stylesXml) : { pPr: '', rPr: '' };
  const headingStyle = (level: number) => {
    const style = (stylesXml.match(/<w:style\b[^>]*w:type="paragraph"[^>]*>[\s\S]*?<\/w:style>/g) ?? []).find(s => new RegExp(`<w:name w:val="heading ${level}"`, 'i').test(s));
    return style?.match(/w:styleId="([^"]+)"/)?.[1];
  };
  return {
    pStyle: element(bodyPPr, 'pStyle'),
    spacing: element(bodyPPr, 'spacing') || element(defaults.pPr, 'spacing'),
    ind: element(bodyPPr, 'ind') || element(defaults.pPr, 'ind'),
    jc: element(bodyPPr, 'jc') || element(defaults.pPr, 'jc'),
    rFonts: element(bodyRPr, 'rFonts') || element(defaults.rPr, 'rFonts'),
    sz: element(bodyRPr, 'sz') || element(defaults.rPr, 'sz'),
    szCs: element(bodyRPr, 'szCs') || element(defaults.rPr, 'szCs'),
    headings: [1, 2, 3].map(headingStyle),
  };
}
type Formatting = ReturnType<typeof templateFormatting>;

function xmlRuns(runs: Run[], f: Formatting, bold = false) {
  return runs.map(run => run.break ? '<w:r><w:br/></w:r>'
    : `<w:r><w:rPr>${f.rFonts}${bold || run.bold ? '<w:b/><w:bCs/>' : ''}${run.italic ? '<w:i/><w:iCs/>' : ''}${f.sz}${f.szCs}</w:rPr><w:t xml:space="preserve">${xmlEscape(run.text)}</w:t></w:r>`).join('');
}
/** A bordered, full-width table in the template's body font; the first row repeats on each page. */
function xmlTable(block: Extract<Block, { kind: 'table' }>, f: Formatting) {
  const columns = Math.max(block.header.length, ...block.rows.map(row => row.length), 1);
  const width = Math.floor(9000 / columns);
  const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('');
  const cell = (runs: Run[], header: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr><w:p><w:pPr>${f.pStyle}<w:spacing w:before="0" w:after="0"/></w:pPr>${xmlRuns(runs, f, header)}</w:p></w:tc>`;
  const row = (cells: Run[][], header: boolean) =>
    `<w:tr>${header ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${Array.from({ length: columns }, (_, index) => cell(cells[index] ?? [], header)).join('')}</w:tr>`;
  // tblPr children in schema order: tblW, tblBorders, tblLayout, tblCellMar.
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="autofit"/>`
    + `<w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr>`
    + `<w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(columns)}</w:tblGrid>${row(block.header, true)}${block.rows.map(cells => row(cells, false)).join('')}</w:tbl>`;
}

function xmlSignature(block: Extract<Block, { kind: 'signature' }>, f: Formatting) {
  const parts: string[] = [];
  if (block.signer.label) {
    parts.push(`<w:p><w:pPr>${f.pStyle}<w:keepNext/><w:spacing w:before="280" w:after="80"/><w:jc w:val="center"/></w:pPr>${xmlRuns([{ text: block.signer.label }], f, true)}</w:p>`);
  }
  parts.push(`<w:p><w:pPr>${f.pStyle}<w:keepNext/><w:spacing w:before="${block.signer.label ? 120 : 320}" w:after="40"/><w:jc w:val="center"/></w:pPr>${xmlRuns([{ text: '________________________________________' }], f)}</w:p>`);
  parts.push(`<w:p><w:pPr>${f.pStyle}${block.signer.title ? '<w:keepNext/>' : ''}<w:spacing w:before="0" w:after="${block.signer.title ? 20 : 160}"/><w:jc w:val="center"/></w:pPr>${xmlRuns([{ text: block.signer.name }], f, true)}</w:p>`);
  if (block.signer.title) {
    parts.push(`<w:p><w:pPr>${f.pStyle}<w:spacing w:before="0" w:after="160"/><w:jc w:val="center"/></w:pPr>${xmlRuns([{ text: block.signer.title }], f)}</w:p>`);
  }
  return parts.join('');
}

// Styled headings keep the template heading font/size. pPr children are emitted in schema order: pStyle, keepNext, spacing, ind, jc.
function xmlBlock(block: Block, f: Formatting) {
  if (block.kind === 'signature') return xmlSignature(block, f);
  if (block.kind === 'table') return xmlTable(block, f);
  if (block.kind === 'heading') {
    const style = f.headings[block.level - 1];
    return style
      ? `<w:p><w:pPr><w:pStyle w:val="${xmlEscape(style)}"/><w:keepNext/></w:pPr>${xmlRuns(block.runs, { ...f, rFonts: '', sz: '', szCs: '' })}</w:p>`
      : `<w:p><w:pPr>${f.pStyle}<w:keepNext/>${f.spacing}</w:pPr>${xmlRuns(block.runs, f, true)}</w:p>`;
  }
  if (block.kind === 'item') {
    const left = 720 * (block.level + 1);
    return `<w:p><w:pPr>${f.pStyle}${f.spacing}<w:ind w:left="${left}" w:hanging="360"/>${f.jc}</w:pPr><w:r><w:rPr>${f.rFonts}${f.sz}${f.szCs}</w:rPr><w:t xml:space="preserve">${xmlEscape(block.marker)}</w:t><w:tab/></w:r>${xmlRuns(block.runs, f)}</w:p>`;
  }
  const indent = (block.indent ?? 0) + (block.quote ? 1 : 0);
  return `<w:p><w:pPr>${f.pStyle}${f.spacing}${indent ? `<w:ind w:left="${720 * indent}"/>` : f.ind}${f.jc}</w:pPr>${xmlRuns(block.quote ? block.runs.map(r => ({ ...r, italic: true })) : block.runs, f)}</w:p>`;
}

function injectIntoTemplate(blocks: Block[], template: Buffer) {
  const zip = new PizZip(template);
  const original = zip.file('word/document.xml')?.asText();
  if (!original || !/<w:body>[\s\S]*<\/w:body>/.test(original)) throw new Error('Modelo Word inválido.');
  const formatting = templateFormatting(original, zip.file('word/styles.xml')?.asText() ?? '');
  // Keep header/footer parts, relationships, styles and final section geometry.
  // Do not retain any factual body paragraphs from the previous matter.
  const section = original.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g)?.at(-1) ?? '';
  // Word expects a paragraph between a closing table and the section properties.
  const body = (blocks.map(block => xmlBlock(block, formatting)).join('') + (blocks.at(-1)?.kind === 'table' ? '<w:p/>' : '')) || '<w:p/>';
  zip.file('word/document.xml', original.replace(/<w:body>[\s\S]*<\/w:body>/, () => `<w:body>${body}${section}</w:body>`));
  // Strip old comment/footnote bodies (keeping required separators) and metadata, which may contain prior-case facts.
  for (const name of Object.keys(zip.files)) if (/^word\/(comments|footnotes|endnotes)[^/]*\.xml$/.test(name)) {
    const xml = zip.file(name)?.asText();
    if (xml) zip.file(name, xml
      .replace(/<w:comment\b[^>]*>[\s\S]*?<\/w:comment>/g, '')
      .replace(/<w:(footnote|endnote)\b(?![^>]*w:type="(?:separator|continuationSeparator|continuationNotice)")[^>]*>[\s\S]*?<\/w:\1>/g, ''));
  }
  // Replace instead of removing so relationships and content types stay valid.
  if (zip.file('docProps/core.xml')) zip.file('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/>');
  const custom = zip.file('docProps/custom.xml')?.asText();
  if (custom) zip.file('docProps/custom.xml', custom.replace(/<property\b[^>]*>[\s\S]*?<\/property>/g, ''));
  const app = zip.file('docProps/app.xml')?.asText();
  if (app) zip.file('docProps/app.xml', app.replace(/<(Company|Manager)>[\s\S]*?<\/\1>/g, '<$1></$1>'));
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export async function exportDocument(content: string, template?: Buffer, branding?: OfficeDocxBranding | null) {
  const blocks = markdownBlocks(content);
  return template ? injectIntoTemplate(blocks, template) : plainDocument(blocks, branding);
}

// ---- editor typography & upload validation ------------------------------------------------------

export type Typography = {
  fontFamily: string | null; fontSizePt: number | null; textAlign: 'left' | 'center' | 'right' | 'justify';
  lineHeight: number | null; firstLineIndentCm: number | null;
  pageWidthCm: number | null; marginLeftCm: number | null; marginRightCm: number | null;
};

const attr = (xml: string, name: string) => new RegExp(`w:${name}="([^"]*)"`).exec(xml)?.[1];
const twipsToCm = (value: string | undefined) => value && /^-?\d+$/.test(value) ? Math.round(Number(value) / 567 * 100) / 100 : null;

/**
 * What the editor needs to look like the exported Word file: the body paragraph's font, size,
 * alignment, line spacing and first-line indent, and the page's usable width. Read from the same
 * paragraphs (with `styles.xml` fallback) the export copies formatting from, so the two agree.
 */
export function templateTypography(documentXml: string, stylesXml = ''): Typography {
  const f = templateFormatting(documentXml, stylesXml);
  const sizeHalfPoints = Number(attr(f.sz, 'val'));
  const fontSizePt = Number.isFinite(sizeHalfPoints) && sizeHalfPoints > 0 ? sizeHalfPoints / 2 : null;
  const jc = attr(f.jc, 'val');
  const textAlign = jc === 'both' || jc === 'distribute' ? 'justify' : jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : 'left';
  const line = Number(attr(f.spacing, 'line'));
  const rule = attr(f.spacing, 'lineRule') ?? 'auto';
  const lineHeight = !Number.isFinite(line) || line <= 0 ? null
    : rule === 'auto' ? Math.round(line / 240 * 100) / 100
    : fontSizePt ? Math.round(line / 20 / fontSizePt * 100) / 100 : null;
  const section = documentXml.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g)?.at(-1) ?? '';
  const margins = element(section, 'pgMar');
  return {
    fontFamily: attr(f.rFonts, 'ascii') ?? attr(f.rFonts, 'hAnsi') ?? null,
    fontSizePt, textAlign, lineHeight,
    firstLineIndentCm: twipsToCm(attr(f.ind, 'firstLine')),
    pageWidthCm: twipsToCm(attr(element(section, 'pgSz'), 'w')),
    marginLeftCm: twipsToCm(attr(margins, 'left')), marginRightCm: twipsToCm(attr(margins, 'right')),
  };
}

export function docxTypography(template: Buffer): Typography | null {
  const zip = new PizZip(template);
  const documentXml = zip.file('word/document.xml')?.asText();
  if (!documentXml) return null;
  return templateTypography(documentXml, zip.file('word/styles.xml')?.asText() ?? '');
}

export type DocxTemplateInspection = {
  typography: Typography | null;
  warnings: string[];
};

/**
 * Inspects an uploaded `.docx` letterhead once on upload: extracts cached typography and detects
 * common layout pitfalls (missing header/footer parts or logo placed inside `<w:body>`).
 */
export function inspectDocxTemplate(template: Buffer): DocxTemplateInspection {
  const zip = new PizZip(template);
  const documentXml = zip.file('word/document.xml')?.asText();
  if (!documentXml || !/<w:body>[\s\S]*<\/w:body>/.test(documentXml)) {
    throw new Error('Modelo Word inválido.');
  }
  const stylesXml = zip.file('word/styles.xml')?.asText() ?? '';
  const typography = templateTypography(documentXml, stylesXml);
  const warnings: string[] = [];

  const headerFooterFiles = Object.keys(zip.files).filter(name => /^word\/(header|footer)\d*\.xml$/i.test(name));
  const hasHeaderOrFooterContent = headerFooterFiles.some(name => {
    const xml = zip.file(name)?.asText() ?? '';
    return /<w:t(?:\s[^>]*)?>[^<]/.test(xml) || /<w:drawing\b|<w:pict\b|<v:imagedata\b/.test(xml);
  });
  const bodyXml = documentXml.match(/<w:body>([\s\S]*)<\/w:body>/)?.[1] ?? '';
  const hasBodyImage = /<w:drawing\b|<w:pict\b|<v:imagedata\b/.test(bodyXml);

  if (!hasHeaderOrFooterContent && hasBodyImage) {
    warnings.push('A imagem deste Word está no corpo do documento, não no cabeçalho ou rodapé. Ao exportar, o corpo é substituído; mova a logo para o cabeçalho do Word ou envie a logo separadamente.');
  } else if (!hasHeaderOrFooterContent) {
    warnings.push('Este Word não tem cabeçalho nem rodapé preenchidos. A tipografia e as margens serão preservadas, mas sem cabeçalho visual.');
  }

  return { typography, warnings };
}
