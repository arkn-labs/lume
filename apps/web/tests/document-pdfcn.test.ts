import assert from 'node:assert/strict';
import test from 'node:test';
import { marked, type Tokens } from 'marked';
import { PDFDocument } from 'pdf-lib';
import { extractText, getDocumentProxy } from 'unpdf';
import { keyValueFromList, letteredListFromParagraph, planBlocks } from '../src/lib/document-pdfcn-model';
import { renderPdfcnDocument } from '../src/lib/document-pdfcn-node';

type PositionedText = { x: number; y: number; str: string };

async function extractPagePositions(bytes: Uint8Array): Promise<PositionedText[][]> {
  const doc = await getDocumentProxy(new Uint8Array(bytes));
  const pages: PositionedText[][] = [];
  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items: PositionedText[] = [];
    for (const raw of content.items) {
      if (!('str' in raw) || typeof raw.str !== 'string' || !raw.str.trim()) continue;
      items.push({ x: raw.transform[4], y: raw.transform[5], str: raw.str });
    }
    pages.push(items);
  }
  return pages;
}

function assertPagesWithinBox(pages: PositionedText[][], context: string) {
  assert.ok(pages.length >= 1, `${context}: pelo menos 1 página`);
  pages.forEach((items, index) => {
    const footer = items.find(item => /^Página \d+ de \d+$/.test(item.str));
    assert.ok(footer, `${context} p${index + 1}: rodapé ausente`);
    assert.ok(Number.isFinite(footer.y) && footer.y > 0, `${context} p${index + 1}: rodapé com y inválido (${footer.y})`);
    for (const item of items) {
      assert.ok(Number.isFinite(item.x) && Number.isFinite(item.y), `${context} p${index + 1}: coordenada não finita em ${JSON.stringify(item.str)}`);
      assert.ok(item.x >= 0 && item.x <= 596, `${context} p${index + 1}: x fora da página (${item.x}) em ${JSON.stringify(item.str)}`);
      assert.ok(item.y >= footer.y - 2 && item.y <= 842, `${context} p${index + 1}: y fora da área útil (${item.y}, rodapé=${footer.y}) em ${JSON.stringify(item.str)}`);
    }
  });
}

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

test('lista quebrando entre páginas não corrompe posições nem perde o conteúdo final (n=0..34)', async () => {
  const list = `e. a produção de todos os meios de prova em direito admitidos, especialmente:

- prova **documental**, consistente nos documentos que instruem esta inicial, sem prejuízo da juntada de outros que se fizerem necessários;
- **depoimento pessoal** do representante legal da Ré, sob pena de confissão;
- prova **testemunhal**, indicando-se desde logo Lucas Brandão, gerente de implantação, e Renata Lins, analista financeira, com rol a ser apresentado oportunamente;
- prova **pericial técnica**, caso a Ré venha a controverter a correção do defeito objeto do chamado NS-184.

`;
  const tail = `## VI – DO VALOR DA CAUSA

Dá-se à causa o valor de **R$ 29.688,00 (vinte e nove mil, seiscentos e oitenta e oito reais)** [atualizar com IPCA até a data da propositura].

Nestes termos, pede deferimento.

Recife/PE, [data].

**[NOME DO(A) ADVOGADO(A)]**
OAB/PE [número]

## ROL DE DOCUMENTOS

- **Doc. 01:** Procuração e atos constitutivos da Autora [pendentes]
- **Doc. 02:** Contrato de Implantação de Sistema de Gestão nº AS-2026-041, de 06/04/2026
- **Doc. 03:** Aditivo nº 01, de 02/06/2026
- **Doc. 04:** Faturas comerciais FAT-103 e FAT-104, emitidas em 01/06/2026
- **Doc. 05:** Termo de aceite operacional com ressalva, de 28/08/2026
- **Doc. 06:** Histórico técnico do chamado NS-184
- **Doc. 07:** Comprovante de transferência de 15/09/2026 (R$ 7.500,00)
- **Doc. 08:** Notificação extrajudicial de 03/11/2026 e confirmação de recebimento de 04/11/2026
- **Doc. 09:** Resposta da Ré de 10/11/2026 e anexos
- **Doc. 10:** Memória de cálculo atualizada [pendente – atualizar com IPCA]
- **Doc. 11:** Guia de recolhimento de custas [pendente]
`;

  for (let n = 0; n <= 34; n += 1) {
    const filler = n === 0
      ? ''
      : `${Array.from({ length: n }, (_, i) => `Linha de preenchimento número ${i + 1} para empurrar o conteúdo pela página.`).join('\n\n')}\n\n`;
    const bytes = await renderPdfcnDocument({ title: 'Petição Inicial', content: filler + list + tail, officeName: 'FG Associados' });
    const pages = await extractPagePositions(bytes);
    assertPagesWithinBox(pages, `filler n=${n}`);
    const fullText = pages.flat().map(item => item.str).join(' ');
    assert.match(fullText, /VI – DO VALOR DA CAUSA/, `n=${n}: título VI ausente`);
    assert.match(fullText, /ROL DE DOCUMENTOS/, `n=${n}: ROL DE DOCUMENTOS ausente`);
    assert.match(fullText, /Doc\. 11/, `n=${n}: Doc. 11 ausente`);
    assert.match(fullText, /\[NOME DO\(A\) ADVOGADO\(A\)\]/, `n=${n}: linha do advogado ausente`);
    assert.match(fullText, /OAB\/PE \[número\]/, `n=${n}: OAB ausente`);
    // The heading stays on the page of the block it introduces.
    const headingPage = pages.findIndex(page => page.some(item => item.str === 'ROL DE DOCUMENTOS'));
    assert.equal(headingPage, pages.findIndex(page => page.some(item => item.str === 'Doc. 01')), `n=${n}: título do rol separado da lista`);
  }
});

test('células de tabela preservam negrito/itálico e tabelas largas mantêm valores monetários íntegros', async () => {
  const content = `| Parcela | Principal | Subtotal |
|---|---|---|
| P4 | R$ 18.000,00 | R$ 18.684,00 |
| **Total** | **R$ 28.500,00** | **R$ 29.688,00** |
| Validação | Validação pela Ré: *"lote reprocessado"* | fim |

## Memória de cálculo

| Parcela | Vencimento | Principal | Juros (1% a.m.) | Multa (2%) | Correção IPCA | Subtotal |
|---|---|---:|---:|---:|---:|---:|
| P1 | 01/05/2026 | R$ 5.000,00 | R$ 150,00 | R$ 100,00 | R$ 45,00 | R$ 5.295,00 |
| P4 | 01/06/2026 | R$ 18.000,00 | R$ 360,00 | R$ 324,00 | R$ 0,00 | R$ 18.684,00 |
| **Total** | — | **R$ 28.500,00** | **R$ 510,00** | **R$ 424,00** | **R$ 254,00** | **R$ 29.688,00** |
`;
  const bytes = await renderPdfcnDocument({ title: 'Tabela', content, officeName: 'FG Associados' });
  const pages = await extractPagePositions(bytes);
  assertPagesWithinBox(pages, 'tabelas');
  const items = pages.flat();
  const fullText = items.map(item => item.str).join(' ');
  assert.match(fullText, /\bTotal\b/);
  assert.match(fullText, /R\$[\s\u00a0]28\.500,00/);
  assert.match(fullText, /R\$[\s\u00a0]29\.688,00/);
  assert.match(fullText, /"lote reprocessado"/);

  // In the 7-column table, each currency figure must stay intact in a single line item.
  const wideRowY = items.find(item => item.str === '01/06/2026')?.y;
  assert.ok(wideRowY !== undefined, 'linha P4 da tabela de 7 colunas ausente');
  const p4Line = items.filter(item => Math.abs(item.y - wideRowY) <= 1).map(item => item.str);
  assert.ok(p4Line.some(str => /R\$[\s\u00a0]18\.684,00/.test(str)), `R$ 18.684,00 quebrou: ${JSON.stringify(p4Line)}`);
  const wideTotalY = items.find(item => item.str === '—')?.y;
  assert.ok(wideTotalY !== undefined, 'linha Total da tabela de 7 colunas ausente');
  const totalLine = items.filter(item => Math.abs(item.y - wideTotalY) <= 1).map(item => item.str);
  assert.ok(totalLine.some(str => /R\$[\s\u00a0]29\.688,00/.test(str)), `R$ 29.688,00 quebrou: ${JSON.stringify(totalLine)}`);
});

test('entidades HTML são decodificadas e parágrafos só com &nbsp; não imprimem texto literal', async () => {
  const content = `Parágrafo com Silva &amp; Costa, &lt;cláusula&gt;, &quot;aspas&quot;, &#39;apóstrofo&#39; e traço &#8212; fim.

&nbsp;

| Empresa | Nota |
|---|---|
| A &amp; B | &nbsp; |
`;
  const bytes = await renderPdfcnDocument({ title: 'Entidades', content, officeName: 'FG Associados' });
  const pages = await extractPagePositions(bytes);
  assertPagesWithinBox(pages, 'entidades');
  const fullText = pages.flat().map(item => item.str).join(' ');
  assert.doesNotMatch(fullText, /&nbsp;|&amp;|&lt;|&gt;|&quot;|&#39;|&#8212;/);
  assert.match(fullText, /Silva & Costa/);
  assert.match(fullText, /<cláusula>/);
  assert.match(fullText, /"aspas"/);
  assert.match(fullText, /'apóstrofo'/);
  assert.match(fullText, /A & B/);
});

test('keyValueFromList aceita dados curtos e mantém argumentos jurídicos longos como lista comum', async () => {
  const shortTokens = marked.lexer('- **Doc. 01:** Procuração e atos constitutivos\n- **Doc. 02:** Contrato nº AS-2026-041');
  assert.equal(planBlocks(shortTokens)[0]?.kind, 'keyValue');
  assert.ok(keyValueFromList(shortTokens[0] as Extract<(typeof shortTokens)[number], { type: 'list' }>));

  const longArgMd = [
    '- **Inadimplemento contratual absoluto:** Nos termos dos artigos 389, 395 e 397 do Código Civil, o descumprimento de obrigação positiva e líquida no seu termo constitui de pleno direito em mora o devedor, independentemente de interpelação judicial ou extrajudicial.',
    '- **Responsabilidade civil e lucros cessantes:** A paralisação parcial do sistema corporativo comprometeu a operação financeira da Autora por mais de noventa dias consecutivos, conforme demonstram os registros técnicos juntados aos autos.',
  ].join('\n');
  const longTokens = marked.lexer(longArgMd);
  assert.equal(planBlocks(longTokens)[0]?.kind, 'token');
  assert.equal(keyValueFromList(longTokens[0] as Extract<(typeof longTokens)[number], { type: 'list' }>), null);

  // Also ensure long bullets with bold spans do not overlap lines when crossing a page break.
  const filler = Array.from({ length: 22 }, (_, i) => `Parágrafo de preenchimento ${i + 1} para aproximar do fim da página.`).join('\n\n');
  const bytes = await renderPdfcnDocument({ title: 'Argumentos', content: `${filler}\n\n${longArgMd}\n\nParágrafo posterior.`, officeName: 'FG Associados' });
  const pages = await extractPagePositions(bytes);
  assertPagesWithinBox(pages, 'argumentos-longos');
  const fullText = pages.flat().map(item => item.str).join(' ');
  assert.match(fullText, /•/);
  assert.match(fullText, /Inadimplemento contratual absoluto/);
  assert.match(fullText, /Parágrafo posterior/);
});

test('itens alfabéticos e romanos consecutivos viram lista com recuo pendente; listas aninhadas e citações seguem válidas', async () => {
  const md = `Requer-se:

a. a citação da Ré, com **advertência** legal;
b. a condenação ao pagamento do principal e *juros*;
c. a inversão do ônus da prova.

i) primeiro inciso;
ii) segundo inciso;
iii) terceiro inciso.

e. item isolado que permanece parágrafo único.

> Citação com lista:
> - ponto citado 1
> - ponto citado 2

1. Item principal:
   - subitem A
   - subitem B
`;
  const tokens = marked.lexer(md);
  const plan = planBlocks(tokens);
  const letteredBlocks = plan.filter(block => block.kind === 'letteredList');
  assert.equal(letteredBlocks.length, 2);
  assert.deepEqual(letteredBlocks[0].items.map(i => i.marker), ['a.', 'b.', 'c.']);
  assert.deepEqual(letteredBlocks[1].items.map(i => i.marker), ['i)', 'ii)', 'iii)']);

  const singlePara = tokens.find((t): t is Tokens.Paragraph => t.type === 'paragraph' && t.text.startsWith('e.'));
  assert.ok(singlePara);
  assert.equal(letteredListFromParagraph(singlePara), null);

  const bytes = await renderPdfcnDocument({ title: 'Pedidos', content: md, officeName: 'FG Associados' });
  const pages = await extractPagePositions(bytes);
  assertPagesWithinBox(pages, 'itens-alfabeticos');
  const items = pages.flat();

  const markerA = items.find(item => item.str === 'a.');
  const markerB = items.find(item => item.str === 'b.');
  const markerC = items.find(item => item.str === 'c.');
  const bodyA = items.find(item => item.str.includes('a citação da Ré'));
  assert.ok(markerA && markerB && markerC && bodyA, 'marcadores a., b., c. ou corpo ausentes');
  assert.ok(markerA.y > markerB.y && markerB.y > markerC.y, 'itens a., b., c. devem ocupar linhas distintas');
  assert.ok(Math.abs(bodyA.y - markerA.y) <= 1 && bodyA.x > markerA.x, 'recuo pendente esperado para item a.');

  const markerI = items.find(item => item.str === 'i)');
  const markerII = items.find(item => item.str === 'ii)');
  const markerIII = items.find(item => item.str === 'iii)');
  assert.ok(markerI && markerII && markerIII, 'marcadores romanos ausentes');
  assert.ok(markerI.y > markerII.y && markerII.y > markerIII.y, 'itens romanos devem ocupar linhas distintas');

  const fullText = items.map(item => item.str).join(' ');
  assert.match(fullText, /advertência/);
  assert.match(fullText, /ponto citado 2/);
  assert.match(fullText, /subitem B/);
});

test('itens longos, listas aninhadas e listas em citação atravessam a página sem sobrepor o que vem depois', async () => {
  const longItem = Array.from({ length: 40 }, (_, i) => `trecho ${i + 1} do **argumento extenso** que não cabe numa única linha da página`).join(', ');
  assert.ok(longItem.length > 2000);
  const body = `1. Primeiro pedido, com fundamento nos documentos anexos e nos artigos 389 e 395 do Código Civil, a ser acolhido integralmente:
   - subitem com **negrito** e texto suficiente para ocupar mais de uma linha dentro da lista aninhada do pedido;
   - segundo subitem da lista aninhada.
2. ${longItem}.
3. Terceiro pedido.

> Trecho citado:
> - ponto citado com texto suficiente para quebrar a linha dentro da citação e ainda seguir adiante;
> - segundo ponto citado.

a) primeira alínea com texto que
continua na linha seguinte do Markdown;
b) segunda alínea.

FIM DO DOCUMENTO`;

  for (let n = 0; n <= 36; n += 2) {
    const filler = Array.from({ length: n }, (_, i) => `Parágrafo de preenchimento ${i + 1}.`).join('\n\n');
    const bytes = await renderPdfcnDocument({ title: 'Pedidos', content: `${filler}\n\n${body}`, officeName: 'FG Associados' });
    const pages = await extractPagePositions(bytes);
    assertPagesWithinBox(pages, `aninhadas n=${n}`);
    const fullText = pages.flat().map(item => item.str).join(' ');
    for (const expected of [/segundo subitem da lista aninhada/, /trecho 40 do/, /Terceiro pedido/, /segundo ponto citado/, /continua na linha seguinte/, /segunda alínea/]) {
      assert.match(fullText, expected, `n=${n}`);
    }
    const last = pages[pages.length - 1];
    const end = last.find(item => item.str === 'FIM DO DOCUMENTO');
    assert.ok(end, `n=${n}: fim do documento ausente da última página`);
    const footer = last.find(item => /^Página \d+ de \d+$/.test(item.str));
    for (const item of last) {
      if (item === end || (footer && item.y <= footer.y + 6)) continue;
      assert.ok(item.y > end.y, `n=${n}: ${JSON.stringify(item.str)} sobrepõe ou passa do fim do documento`);
    }
  }
});
