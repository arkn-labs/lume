import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { extractText } from 'unpdf';
import { renderPdfcnDocument } from '../src/lib/document-pdfcn-node';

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
