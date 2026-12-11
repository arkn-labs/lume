import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateSync } from 'node:zlib';
import { getDocumentProxy } from 'unpdf';
import { logoBox, pdfChrome } from '../src/lib/document-pdfcn-model';
import { renderPdfcnDocument } from '../src/lib/document-pdfcn-node';
import { imageSize } from '../src/lib/image-signature';

function crc(bytes: Buffer) {
  let value = ~0;
  for (const byte of bytes) { value ^= byte; for (let bit = 0; bit < 8; bit += 1) value = (value >>> 1) ^ (0xedb88320 & -(value & 1)); }
  return ~value >>> 0;
}
function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
  return Buffer.concat([length, body, sum]);
}
/** A plain white PNG of the given size. */
function png(width: number, height: number) {
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  const rows = Buffer.alloc((width * 3 + 1) * height, 255);
  for (let row = 0; row < height; row += 1) rows[row * (width * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
const dataUri = (bytes: Buffer) => `data:image/png;base64,${bytes.toString('base64')}`;

async function firstPageText(bytes: Uint8Array) {
  const page = await (await getDocumentProxy(new Uint8Array(bytes))).getPage(1);
  const { items } = await page.getTextContent();
  return items.flatMap(item => 'str' in item && item.str.trim() ? [{ x: item.transform[4] as number, y: item.transform[5] as number, str: item.str }] : []);
}

test('a logo keeps its own proportions inside the header box', () => {
  assert.deepEqual(logoBox(undefined), { width: 42, height: 42 });
  assert.deepEqual(logoBox(1), { width: 42, height: 42 });
  assert.deepEqual(logoBox(3), { width: 126, height: 42 });
  // A very wide wordmark stops at the box's width and loses height instead of being squeezed.
  assert.deepEqual(logoBox(5), { width: 150, height: 30 });
  assert.deepEqual(logoBox(0.5), { width: 21, height: 42 });
});

test('the size of an image is read from its header', () => {
  assert.deepEqual(imageSize(png(100, 141), 'image/png'), { width: 100, height: 141 });
  assert.equal(imageSize(Buffer.from('not an image'), 'image/png'), null);
});

test('stationery that is not a PNG or JPEG data URI is dropped, and its margins are kept inside the page', () => {
  const branding = { officeName: 'FG Associados' };
  assert.equal(pdfChrome({ title: 'Minuta', branding: { ...branding, letterhead: { dataUri: 'https://example.com/a.png', top: 100, bottom: 80, side: 50 } } }).letterhead, undefined);
  assert.deepEqual(pdfChrome({ title: 'Minuta', branding: { ...branding, letterhead: { dataUri: dataUri(png(10, 14)), top: 9999, bottom: 0, side: 60 } } }).letterhead,
    { dataUri: dataUri(png(10, 14)), top: 320, bottom: 28, side: 60 });
});

test('on the office stationery the text stays inside the box and the generated header is left out', async () => {
  const content = '# Contrato de honorários\n\nAs partes ajustam o que segue.\n\n## Objeto\n\nPrestação de serviços advocatícios.';
  const branding = { officeName: 'FG Associados', address: 'Rua do Apolo, 245', brandColor: '#1452AE', letterhead: { dataUri: dataUri(png(100, 141)), top: 150, bottom: 100, side: 80 } };
  const withPaper = await firstPageText(await renderPdfcnDocument({ title: 'Contrato', content, branding }));
  assert.ok(withPaper.length > 0);
  assert.equal(withPaper.some(item => item.str.includes('FG Associados') || item.str.includes('Rua do Apolo')), false);
  const body = withPaper.filter(item => !/Página/.test(item.str));
  // A4 is 595 × 842 points; pdf.js measures y from the bottom edge.
  assert.ok(Math.min(...body.map(item => item.x)) >= 79, 'text starts at the side margin');
  assert.ok(Math.max(...body.map(item => item.y)) <= 842 - 150, 'text starts below the stationery header');

  const plain = await firstPageText(await renderPdfcnDocument({ title: 'Contrato', content, branding: { ...branding, letterhead: undefined } }));
  assert.ok(plain.some(item => item.str.includes('FG Associados')));
});
