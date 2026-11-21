// Port of SignuDoc's src/lib/services/pdf-fonts.test.ts (base 1df503d).
// Signum changes: text is read back with PDF.js 6 through
// tests/support/sign-pdf-text.ts; the mixed-script line is in pt-BR. Coverage
// is Latin, Greek and Cyrillic. Signum ships without the upstream CJK font, so
// Chinese, Japanese and Korean become U+FFFD like other unsupported scripts.
import assert from 'node:assert/strict';
import test from 'node:test';

import { PDFDocument } from 'pdf-lib';

import { collectCodePoints, embedTextFaces, toDrawableText } from '../src/lib/sign/engine/pdf-fonts';
import { extractPdfText } from './support/sign-pdf-text';

const extractText = (pdfBytes: Uint8Array) => extractPdfText(pdfBytes, '');

test('toDrawableText keeps one line of visible characters', () => {
  assert.equal(toDrawableText('a\tb\nc\r\nd'), 'a b c  d');
  assert.equal(toDrawableText('9:41 AM'), '9:41 AM');
  assert.equal(toDrawableText('zero​width﻿'), 'zerowidth');
  // Decomposed "é" is drawn as the single composed character.
  assert.equal(toDrawableText('Café'), 'Café');
  assert.equal(toDrawableText('\ud800'), '');
});

test('collectCodePoints walks every string in a value', () => {
  const codePoints = collectCodePoints([{ name: 'Ab', nested: { value: 'c' } }, null, 7, ['山']]);

  assert.deepEqual([...codePoints].sort((left, right) => left - right), [0x41, 0x62, 0x63, 0x5c71]);
});

test('text outside Windows-1252 is drawn and can be read back', async () => {
  const lines = [
    'Zażółć gęślą jaźń Łukasz',
    'Привет мир Ελληνικά Việt',
  ];
  const pdfDocument = await PDFDocument.create();
  const faces = await embedTextFaces(pdfDocument, lines, { bold: true, certificate: true, signature: true });
  const page = pdfDocument.addPage([612, 400]);

  lines.forEach((line, index) => {
    faces.regular.drawText(page, line, { size: 12, x: 40, y: 340 - index * 30 });
    faces.bold.drawText(page, line, { size: 12, x: 40, y: 240 - index * 30 });
  });
  faces.signature.drawText(page, 'Łukasz Żółć', { size: 24, x: 40, y: 100 });

  const pdfBytes = await pdfDocument.save();
  const text = await extractText(pdfBytes);

  for (const line of lines) {
    assert.ok(text.includes(line), `missing: ${line}`);
  }

  assert.ok(text.includes('Łukasz Żółć'));
  // Two subset fonts plus the whole script font.
  assert.ok(pdfBytes.byteLength < 700_000, `PDF is ${String(pdfBytes.byteLength)} bytes`);
});

test('a CJK name is drawn as U+FFFD in one run, without failing', async () => {
  const pdfDocument = await PDFDocument.create();
  const faces = await embedTextFaces(pdfDocument, ['Assinado por 山田 太郎 hoje']);
  const runs = faces.regular.runs('Assinado por 山田 太郎 hoje');

  assert.deepEqual(runs.map((run) => run.text), ['Assinado por �� �� hoje']);
  assert.ok(faces.regular.widthOfTextAtSize('山田', 10) > 0);
});

test('a character no font has becomes U+FFFD instead of failing', async () => {
  const pdfDocument = await PDFDocument.create();
  const faces = await embedTextFaces(pdfDocument, ['مرحبا שלום 😀 ok']);
  const page = pdfDocument.addPage([400, 100]);

  assert.doesNotThrow(() => {
    faces.regular.drawText(page, 'مرحبا שלום 😀 ok', { size: 12, x: 10, y: 50 });
    // Text that was never announced to embedTextFaces is replaced too.
    faces.regular.drawText(page, '山', { size: 12, x: 10, y: 20 });
  });

  const text = await extractText(await pdfDocument.save());

  assert.match(text, /�+ �+ � ok/);
});

test('without a subsetter whole Latin fonts are embedded', async (t) => {
  t.mock.method(console, 'error', () => {});

  const pdfDocument = await PDFDocument.create();
  const faces = await embedTextFaces(pdfDocument, ['Łukasz 山田'], {
    subset: () => {
      throw new Error('no subsetter');
    },
  });
  const page = pdfDocument.addPage([400, 100]);

  faces.regular.drawText(page, 'Łukasz 山田', { size: 12, x: 10, y: 50 });

  const text = await extractText(await pdfDocument.save());

  assert.ok(text.includes('Łukasz'));
  assert.ok(!text.includes('山田'));
});
