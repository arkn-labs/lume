import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { extractDocumentSections } from '../src/lib/document-extraction';
import type { WorkspaceContext } from '../src/lib/application/context';
import { createUploadRef } from '../src/lib/application/uploads-service';
import { addDocumentVersion, ingestUpload } from '../src/lib/application/vault-service';
import { getDocumentChunks, processDocument } from '../src/lib/vault';

const TEST_FONT = 'K5OcrTestSans';
const resolveModule = createRequire(import.meta.url);

/** Renders text onto a white PNG with a bundled TrueType font so minimal Linux CI runners without system sans-serif still draw glyphs. */
async function renderTextPng(width: number, height: number, text: string, x: number, y: number, fontSize: number) {
  const { createCanvas, GlobalFonts } = await import('@napi-rs/canvas');
  if (!GlobalFonts.has(TEST_FONT)) {
    GlobalFonts.registerFromPath(resolveModule.resolve('pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf'), TEST_FONT);
  }
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#111111';
  ctx.font = `${fontSize}px ${TEST_FONT}, sans-serif`;
  ctx.fillText(text, x, y);
  return canvas.toBuffer('image/png');
}

test('scanned PDF uses matching native PDF.js and OCR versions, then resumes from its checkpoint', async () => {
  const office = randomUUID(), user = randomUUID(), document = randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES (?,?)').run(office, 'OCR QA');
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES (?,?,?)').run(user, `${user}@example.test`, 'QA');
  await testDb.prepare(`INSERT INTO vault_document(id,office_id,scope,original_name,stored_name,mime_type,byte_size,sha256,created_by)
    VALUES (?,?,'library','ocr.pdf',?,'application/pdf',1,'qa',?)`).run(document, office, `${office}/${document}/ocr.pdf`, user);
  const pdf = await readFile(new URL('./fixtures/ocr-task-list.pdf', import.meta.url));
  const sections = await extractDocumentSections(pdf, 'application/pdf', 'ocr.pdf', document);
  assert.equal(sections.length, 1);
  assert.equal(sections[0].reference, 'página:1');
  assert.match(sections[0].content, /Revisar documentos em 25\/09\/2026/i);
  assert.match(sections[0].content, /Organizar arquivos em 26\/09\/2026/i);
  assert.deepEqual(await extractDocumentSections(pdf, 'application/pdf', 'ocr.pdf', document), sections);
  assert.equal((await testDb.prepare('SELECT count(*) AS total FROM vault_document_checkpoint WHERE document_id=?').get(document))!.total, 1);
});

test('a new version of a scanned PDF is read by OCR again, charged once per version, and search serves its text', async () => {
  const context = { officeId: randomUUID(), userId: randomUUID() } as WorkspaceContext;
  await testDb.prepare('INSERT INTO office(id,name) VALUES (?,?)').run(context.officeId, 'OCR versões');
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES (?,?,?)').run(context.userId, `${context.userId}@example.test`, 'QA');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES (?,?,?)').run(randomUUID(), context.officeId, context.userId);
  const ocrCharges = async () => (await testDb.prepare("SELECT count(*)::int AS total FROM credit_entry WHERE office_id=? AND kind='ocr'").get<{ total: number }>(context.officeId))!.total;

  const first = await createUploadRef(context, new File([await readFile(new URL('./fixtures/ocr-task-list.pdf', import.meta.url))], 'tarefas.pdf', { type: 'application/pdf' }));
  const documentId = (await ingestUpload(context, { uploadRef: first.id, scope: 'library' })).document.id;
  const text = async () => (await getDocumentChunks(context.officeId, context.userId, [documentId])).map(chunk => chunk.content).join('\n');
  await processDocument(documentId, context.officeId);
  assert.match(await text(), /Revisar documentos em 25\/09\/2026/i);
  assert.equal(await ocrCharges(), 1);

  // The second version is another scan: an image-only page with different words.
  const scanImage = await renderTextPng(1200, 200, 'Protocolar recurso em 30/10/2026', 30, 120, 48);
  const { PDFDocument } = await import('pdf-lib');
  const scan = await PDFDocument.create();
  scan.addPage([1200, 200]).drawImage(await scan.embedPng(scanImage), { x: 0, y: 0, width: 1200, height: 200 });
  const second = await createUploadRef(context, new File([Buffer.from(await scan.save())], 'tarefas.pdf', { type: 'application/pdf' }));
  assert.equal((await addDocumentVersion(context, { documentId, uploadRef: second.id })).version, 2);
  await processDocument(documentId, context.officeId);
  const replaced = await text();
  assert.match(replaced, /Protocolar recurso em 30\/10\/2026/i);
  assert.doesNotMatch(replaced, /Revisar documentos/i);
  assert.equal(await ocrCharges(), 2);

  // Reading the same version again resumes from its checkpoint and charges nothing.
  await processDocument(documentId, context.officeId);
  assert.match(await text(), /Protocolar recurso em 30\/10\/2026/i);
  assert.equal(await ocrCharges(), 2);
});

test('a Word guide made of screenshots is read by OCR in the Cofre, once, and only there', async () => {
  const office = randomUUID(), user = randomUUID(), document = randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES (?,?)').run(office, 'OCR DOCX');
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES (?,?,?)').run(user, `${user}@example.test`, 'QA');
  const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  await testDb.prepare(`INSERT INTO vault_document(id,office_id,scope,original_name,stored_name,mime_type,byte_size,sha256,created_by)
    VALUES (?,?,'library','guia.docx',?,?,1,'qa',?)`).run(document, office, `${office}/${document}/guia.docx`, mime, user);
  // A screenshot: dark text on white, the way a pasted system screen looks.
  const screenshot = await renderTextPng(900, 160, 'Prorrogar prazo em 30/09/2026', 30, 100, 48);
  const { Document, Packer, Paragraph, ImageRun } = await import('docx');
  const word = Buffer.from(await Packer.toBuffer(new Document({ sections: [{ children: [
    new Paragraph({ children: [new ImageRun({ type: 'png', data: screenshot, transformation: { width: 450, height: 80 } })] }),
  ] }] })));

  // The chat reads the pictures themselves, so it never pays for OCR.
  assert.deepEqual(await extractDocumentSections(word, mime, 'guia.docx', document), []);
  const sections = await extractDocumentSections(word, mime, 'guia.docx', document, { ocrImages: true });
  assert.equal(sections.length, 1);
  assert.equal(sections[0].reference, 'imagem:1');
  assert.match(sections[0].content, /Prorrogar prazo em 30\/09\/2026/i);
  // A retry resumes from the checkpoint instead of recognising the picture again.
  assert.deepEqual(await extractDocumentSections(word, mime, 'guia.docx', document, { ocrImages: true }), sections);
  assert.equal((await testDb.prepare('SELECT count(*) AS total FROM vault_document_checkpoint WHERE document_id=?').get(document))!.total, 1);
});

test('a phone scan with oversized pages is read at a reduced scale instead of refused', async () => {
  const office = randomUUID(), user = randomUUID(), document = randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES (?,?)').run(office, 'OCR scan');
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES (?,?,?)').run(user, `${user}@example.test`, 'QA');
  await testDb.prepare(`INSERT INTO vault_document(id,office_id,scope,original_name,stored_name,mime_type,byte_size,sha256,created_by)
    VALUES (?,?,'library','scan.pdf',?,'application/pdf',1,'qa',?)`).run(document, office, `${office}/${document}/scan.pdf`, user);
  // Scanner apps write one point per pixel of the photo: 3024 x 4032 is 27 million pixels at 1.5x.
  const photo = await renderTextPng(1512, 2016, 'Laudo pericial em 12/09/2026', 80, 300, 64);
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([3024, 4032]);
  page.drawImage(await pdf.embedPng(photo), { x: 0, y: 0, width: 3024, height: 4032 });
  const progress: number[] = [];
  const sections = await extractDocumentSections(Buffer.from(await pdf.save()), 'application/pdf', 'scan.pdf', document, { onProgress: done => { progress.push(done); } });
  assert.equal(sections.length, 1);
  assert.match(sections[0].content, /Laudo pericial em 12\/09\/2026/i);
  assert.deepEqual(progress, [1]);
});

test('the OCR scale keeps ordinary pages at 1.5x and shrinks oversized ones to the pixel budget', async () => {
  const { ocrViewport, MAX_OCR_PIXELS } = await import('../src/lib/ocr-worker');
  const page = (width: number, height: number) => ({ getViewport: ({ scale }: { scale: number }) => ({ width: width * scale, height: height * scale, scale }) });
  assert.equal(ocrViewport(page(595, 842)).scale, 1.5);
  const scan = ocrViewport(page(3024, 4032));
  assert.ok(scan.scale < 1);
  assert.ok(Math.ceil(scan.width) * Math.ceil(scan.height) <= MAX_OCR_PIXELS * 1.001);
});

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function createTestWorkbook() {
  const mod = await import('exceljs') as unknown as {
    Workbook?: new () => import('exceljs').Workbook;
    default?: { Workbook?: new () => import('exceljs').Workbook };
  };
  const Workbook = mod.Workbook ?? mod.default?.Workbook;
  assert.equal(typeof Workbook, 'function');
  return new Workbook!();
}

test('XLSX extraction reads financial sheets, cached formula results, rich text, links, merges and multiple sheets', async () => {
  const wb = await createTestWorkbook();

  // Empty sheet should not produce an empty section.
  wb.addWorksheet('Vazia');

  const sheet1 = wb.addWorksheet('Contas a receber');
  sheet1.mergeCells('A1:E1');
  sheet1.getCell('A1').value = 'Relatório financeiro';
  sheet1.addRow(['Título', 'Vencimento', 'Valor', 'Pago', 'Saldo']);
  sheet1.addRow(['FAT-103', new Date(Date.UTC(2026, 8, 15)), 18000, 7500, { formula: 'C3-D3', result: 10500 }]);
  sheet1.addRow(['FAT-104', new Date(Date.UTC(2026, 9, 15)), 18000, 18000, { formula: 'C4-D4', result: 0 }]);
  sheet1.addRow([
    { richText: [{ text: 'Norte ' }, { font: { bold: true }, text: 'Sul' }] },
    { text: 'Comprovante', hyperlink: 'https://example.test/doc' },
    { formula: 'SUM(C3:C4)' },
    { formula: 'C3/0', result: { error: '#DIV/0!' } },
    { sharedFormula: 'E3', result: 42 },
  ]);
  sheet1.addRow([
    { error: '#N/A' },
    { formula: 'IF(D4=C4,TRUE,FALSE)', result: true },
    { formula: 'IF(D4=0,TRUE,FALSE)', result: false },
    { formula: 'DATE(2026,11,1)', result: new Date(Date.UTC(2026, 10, 1)) },
    { shareType: 'array', ref: 'E6:E6', formula: 'SUM(C3:C4)', result: 36000 } as never,
  ]);
  sheet1.addRow([null, null, null, null, null]);

  const sheet2 = wb.addWorksheet('Resumo');
  sheet2.addRow(['Total', { formula: 'SUM(1,2)', result: 3 }]);

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  const sections = await extractDocumentSections(buffer, XLSX_MIME, 'contas.xlsx', null);

  assert.equal(sections.length, 2);
  assert.equal(sections[0].reference, 'aba:Contas a receber!A1:E6');
  assert.equal(sections[1].reference, 'aba:Resumo!A1:B1');

  const lines = sections[0].content.split('\n');
  assert.equal(lines.length, 6);
  // Merged cell emitted once at its master address only.
  assert.equal(lines[0], 'A1: Relatório financeiro');
  assert.equal(lines[1], 'A2: Título | B2: Vencimento | C2: Valor | D2: Pago | E2: Saldo');
  assert.equal(lines[2], 'A3: FAT-103 | B3: 2026-09-15 | C3: 18000 | D3: 7500 | E3: 10500');
  // Zero cached result is preserved; formula text is never emitted.
  assert.equal(lines[3], 'A4: FAT-104 | B4: 2026-10-15 | C4: 18000 | D4: 18000 | E4: 0');
  // Rich text, hyperlink text, omitted formula without result, omitted error result, shared formula result.
  assert.equal(lines[4], 'A5: Norte Sul | B5: Comprovante | E5: 42');
  // Standalone error omitted; boolean true/false, cached date, and array formula cached result preserved.
  assert.equal(lines[5], 'B6: true | C6: false | D6: 2026-11-01 | E6: 36000');

  assert.doesNotMatch(sections[0].content, /SUM\(|C3-D3|\[object Object\]|#DIV\/0!|#N\/A/);
  assert.equal(sections[1].content, 'A1: Total | B1: 3');
});

test('XLSX extraction rejects workbooks with no extractable cell values', async () => {
  const wb = await createTestWorkbook();
  const sheet = wb.addWorksheet('Só fórmulas');
  sheet.addRow([{ formula: 'SUM(1,2)' }, { error: '#REF!' }]);
  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  await assert.rejects(
    () => extractDocumentSections(buffer, XLSX_MIME, 'vazia.xlsx', null),
    /não contém células de texto ou valor extraíveis/,
  );
});
