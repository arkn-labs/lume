import assert from 'node:assert/strict';
import test from 'node:test';
import PizZip from 'pizzip';
import { exportDocument, inspectDocxTemplate } from '../src/lib/document-export';
import { pdfChrome } from '../src/lib/document-pdfcn-model';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function makeMinimalDocx(options: { bodyXml?: string; stylesXml?: string; headerXml?: string }) {
  const zip = new PizZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${options.bodyXml ?? '<w:p/>'}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:left="1701" w:right="1134"/></w:sectPr></w:body></w:document>`,
  );
  if (options.stylesXml) zip.file('word/styles.xml', options.stylesXml);
  if (options.headerXml) zip.file('word/header1.xml', options.headerXml);
  return zip.generate({ type: 'nodebuffer' });
}

test('DOCX export preserves markdown signature lines in both plain and template modes', async () => {
  const markdown = [
    '# Petição Inicial',
    '',
    'Nestes termos, pede deferimento.',
    '',
    '______________________',
    'Dra. Ana Souza',
    'OAB/SP 123.456',
  ].join('\n');

  const plain = await exportDocument(markdown);
  const plainXml = new PizZip(plain).file('word/document.xml')?.asText() ?? '';
  assert.match(plainXml, /________________________________________/);
  assert.match(plainXml, /Dra\. Ana Souza/);
  assert.match(plainXml, /OAB\/SP 123\.456/);

  const template = makeMinimalDocx({
    headerXml: '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>Souza Advocacia</w:t></w:r></w:p></w:hdr>',
  });
  const injected = await exportDocument(markdown, template);
  const injectedXml = new PizZip(injected).file('word/document.xml')?.asText() ?? '';
  assert.match(injectedXml, /________________________________________/);
  assert.match(injectedXml, /Dra\. Ana Souza/);
  assert.match(injectedXml, /OAB\/SP 123\.456/);
});

test('plain DOCX embeds office branding header, logo, and footer when configured', async () => {
  const buf = await exportDocument('Texto da minuta.', undefined, {
    officeName: 'Silva & Costa Advogados',
    subtitle: 'OAB/PE 4567',
    address: 'Av. Boa Viagem, 1000',
    phone: '(81) 3333-4444',
    email: 'contato@silvacosta.adv.br',
    footerText: 'Confidencial - Silva & Costa',
    logo: { bytes: TINY_PNG, type: 'image/png' },
  });
  const zip = new PizZip(buf);
  const headers = Object.keys(zip.files).filter(name => /^word\/header\d*\.xml$/.test(name));
  const footers = Object.keys(zip.files).filter(name => /^word\/footer\d*\.xml$/.test(name));
  const media = Object.keys(zip.files).filter(name => name.startsWith('word/media/'));
  assert.ok(headers.length > 0, 'expected native DOCX header');
  assert.ok(footers.length > 0, 'expected native DOCX footer');
  assert.ok(media.length > 0, 'expected embedded logo image');
  const headerXml = zip.file(headers[0])?.asText() ?? '';
  const footerXml = zip.file(footers[0])?.asText() ?? '';
  assert.match(headerXml, /Silva &amp; Costa Advogados/);
  assert.match(footerXml, /Confidencial - Silva &amp; Costa/);
});

test('inspectDocxTemplate resolves styles.xml defaults on blank letterheads and warns about body-only logos', () => {
  const blankStyled = makeMinimalDocx({
    bodyXml: '<w:p><w:r><w:drawing/></w:r></w:p>',
    stylesXml: `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia"/><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults>
      <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:pPr><w:jc w:val="both"/><w:spacing w:line="360" w:lineRule="auto"/></w:pPr></w:style>
    </w:styles>`,
  });
  const result = inspectDocxTemplate(blankStyled);
  assert.equal(result.typography?.fontFamily, 'Georgia');
  assert.equal(result.typography?.fontSizePt, 12);
  assert.equal(result.typography?.textAlign, 'justify');
  assert.equal(result.typography?.lineHeight, 1.5);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /corpo do documento/i);
});

test('pdfChrome selects logo-left with logo, two-column with contacts, and preserves custom footer', () => {
  const withLogo = pdfChrome({
    title: 'Contestação',
    branding: {
      officeName: 'Mendes Advocacia',
      subtitle: 'OAB/SP 999',
      phone: '(11) 99999-0000',
      footerText: 'Mendes Advocacia · São Paulo',
      logoDataUri: `data:image/png;base64,${TINY_PNG.toString('base64')}`,
      brandColor: '#1452AE',
    },
  });
  assert.equal(withLogo.variant, 'logo-left');
  assert.equal(withLogo.header, 'Mendes Advocacia');
  assert.equal(withLogo.footerTitle, 'Mendes Advocacia · São Paulo');
  assert.equal(withLogo.brandColor, '#1452AE');
  assert.ok(withLogo.logoDataUri?.startsWith('data:image/png;base64,'));

  const contactOnly = pdfChrome({
    title: 'Parecer',
    branding: {
      officeName: 'Mendes Advocacia',
      address: 'Av. Paulista, 100',
      variant: 'logo-left',
    },
  });
  assert.equal(contactOnly.variant, 'two-column');
  assert.equal(contactOnly.footerTitle, 'Parecer');
});
