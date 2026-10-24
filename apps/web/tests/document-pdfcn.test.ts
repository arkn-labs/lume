import assert from 'node:assert/strict';
import test from 'node:test';
import { marked, type Tokens } from 'marked';
import { PDFDocument } from 'pdf-lib';
import { extractText } from 'unpdf';
import { MAX_KEEP_PARAGRAPH, keyValueFromList, pdfChrome, planBlocks, signerFromLines, truncate } from '../src/lib/document-pdfcn-model';
import { renderPdfcnDocument } from '../src/lib/document-pdfcn-node';

const plan = (markdown: string) => planBlocks(marked.lexer(markdown));
const kinds = (markdown: string) => plan(markdown).map(block => block.kind);

test('uma linha de underscores com nome e OAB vira assinatura, duas seguidas dividem a linha', () => {
  const blocks = plan('Local e data.\n\n______________________\nMaria Souza\nOAB/SP 123.456\n\n______________________\nJoão Lima\n\n______________________\nTestemunha 1');
  assert.deepEqual(blocks.map(block => block.kind), ['signatures']);
  const [signatures] = blocks;
  assert.ok(signatures.kind === 'signatures');
  assert.deepEqual(signatures.rows, [
    [{ name: 'Maria Souza', title: 'OAB/SP 123.456' }, { name: 'João Lima' }],
    [{ name: 'Testemunha 1' }],
  ]);
  assert.equal(signatures.lead?.type, 'paragraph', 'o parágrafo de fecho acompanha as assinaturas na mesma página');
});

test('o papel antes dos dois pontos fica acima da linha de assinatura', () => {
  assert.deepEqual(signerFromLines(['CONTRATANTE: José da Silva', 'CPF 000.000.000-00']), { label: 'CONTRATANTE', name: 'José da Silva', title: 'CPF 000.000.000-00' });
  assert.deepEqual(signerFromLines(['Nota: texto comum']), { name: 'Nota: texto comum' });
});

test('uma linha divisória comum não vira assinatura', () => {
  assert.deepEqual(kinds('Antes.\n\n---\n\nDepois.'), ['token', 'token', 'token']);
  assert.deepEqual(kinds('Antes.\n\n______________________\n\nDepois.'), ['token', 'token', 'token']);
  const longParagraph = `${'Texto corrido do contrato. '.repeat(20)}\nsegunda linha\nterceira\nquarta\nquinta`;
  assert.deepEqual(kinds(`______________________\n${longParagraph}`), ['token', 'token']);
  assert.equal(signerFromLines([]), null);
});

test('lista de rótulos em negrito vira quadro de dados e lista comum continua lista', () => {
  const [block] = plan('- **Nome:** José da Silva\n- **CPF**: 000.000.000-00\n- **Prazo:** 15 *dias* corridos');
  assert.ok(block.kind === 'keyValue');
  assert.deepEqual(block.items, [{ key: 'Nome', value: 'José da Silva' }, { key: 'CPF', value: '000.000.000-00' }, { key: 'Prazo', value: '15 dias corridos' }]);
  assert.deepEqual(kinds('- **Nome:** José\n- apenas um item comum'), ['token']);
  assert.deepEqual(kinds('1. **Nome:** José\n2. **CPF:** 1'), ['token']);
  assert.deepEqual(kinds('- **Nome:** José'), ['token'], 'um item só não forma quadro');
  assert.deepEqual(kinds('- **Nome:**\n- **CPF:** 1'), ['token'], 'sem valor não é dado');
  const nested = marked.lexer('- **Partes:** duas\n  - filha\n- **Prazo:** 15')[0] as Tokens.List;
  assert.equal(keyValueFromList(nested), null);
});

test('título fica junto do parágrafo curto ou da tabela pequena que o segue, mas não de texto longo', () => {
  assert.deepEqual(plan('## Cláusula 1\n\nObjeto do contrato.\n\nOutro.').map(block => block.kind), ['keep', 'token']);
  assert.deepEqual(kinds('## Partes\n\n| A | B |\n| - | - |\n| 1 | 2 |'), ['keep']);
  assert.deepEqual(kinds(`## Fatos\n\n${'x'.repeat(MAX_KEEP_PARAGRAPH + 1)}`), ['token', 'token']);
  assert.deepEqual(kinds(`## Tabela\n\n| A |\n| - |\n${Array.from({ length: 9 }, () => '| 1 |').join('\n')}`), ['token', 'token']);
  assert.deepEqual(kinds('## Sozinho'), ['token']);
});

test('cabeçalho e rodapé usam o escritório da sessão e encurtam nomes longos', () => {
  assert.deepEqual(pdfChrome({ title: 'Contrato', officeName: '  Souza   Advocacia ' }), { header: 'Souza Advocacia', footerTitle: 'Contrato', pageFormat: 'Página {page} de {total}' });
  assert.equal(pdfChrome({ title: 'Contrato' }).header, null);
  assert.equal(pdfChrome({ title: 'Contrato', officeName: '   ' }).header, null);
  assert.equal(truncate('a'.repeat(100), 10), `${'a'.repeat(9)}…`);
});

test('o PDF traz cabeçalho do escritório, paginação, quadro de dados e assinaturas', async () => {
  const clauses = Array.from({ length: 70 }, (_, i) => `Cláusula ${i + 1}. Responsabilidade e condições para conferência do advogado.`).join('\n\n');
  const content = `# Contrato de honorários\n\n- **Contratante:** José da Silva\n- **Contratada:** Souza Advocacia\n\n${clauses}\n\nE por estarem justas, assinam.\n\n______________________\nCONTRATANTE: José da Silva\n\n______________________\nMaria Souza\nOAB/SP 123.456`;
  const bytes = await renderPdfcnDocument({ title: 'Contrato de honorários', content, officeName: 'Souza Advocacia' });
  const document = await PDFDocument.load(bytes);
  const pages = document.getPageCount();
  assert.ok(pages > 1);
  const { text } = await extractText(new Uint8Array(bytes), { mergePages: false });
  assert.equal(text.length, pages);
  text.forEach((page, index) => {
    assert.match(page, /Souza Advocacia/, `cabeçalho na página ${index + 1}`);
    assert.match(page, new RegExp(`Página ${index + 1} de ${pages}`), `rodapé na página ${index + 1}`);
  });
  assert.match(text[0], /Contratante/);
  assert.match(text[0], /José da Silva/);
  const last = text.at(-1) ?? '';
  assert.match(last, /E por estarem justas/);
  assert.match(last, /CONTRATANTE/);
  assert.match(last, /OAB\/SP 123\.456/);
});

test('sem nome de escritório o PDF mantém a paginação e sem assinaturas não inventa linhas', async () => {
  const bytes = await renderPdfcnDocument({ title: 'Nota', content: 'Texto simples.\n\n---\n\nFim.' });
  const { text } = await extractText(new Uint8Array(bytes), { mergePages: true });
  assert.match(text, /Página 1 de 1/);
  assert.doesNotMatch(text, /CONTRATANTE|Signature/);
});
