import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeCommunications, plainTextFromGazette } from '../src/lib/judicial/connectors/djen';
import { decodeHtmlEntities, gazetteParagraphs, gazettePreview } from '../src/lib/judicial/normalization/gazette-text';

test('Portuguese entities, numeric references and Windows-1252 codes read as their characters', () => {
  assert.equal(decodeHtmlEntities('Intima&ccedil;&atilde;o da r&eacute; &agrave;s 10h, 2&ordf; Vara, n&ordm; 5, &sect; 1&ordm;'), 'Intimação da ré às 10h, 2ª Vara, nº 5, § 1º');
  assert.equal(decodeHtmlEntities('&Aacute;REA &Ecirc;XITO &Otilde;ES &Uuml; &#231;&#xE3;&#XE9; &#150; &#8220;x&#8221;'), 'ÁREA ÊXITO ÕES Ü çãé – “x”');
  assert.equal(decodeHtmlEntities('&amp;lt;b&amp;gt; &NBSP; &desconhecida; &#0; &#xD800;'), '&lt;b&gt;   &desconhecida;  &#xD800;');
});

test('gazette markup becomes paragraphs, lines and table rows of plain text', () => {
  const html = `<div><p style="text-align:justify">PODER JUDICI&Aacute;RIO</p>
    <p>Intimem-se as partes.<br>Prazo: 15 dias.</p>
    <table><tr><td>Processo:</td><td>0001130-82.2026.8.17.0001</td></tr><tr><td>Autor</td><td>Fulano</td><td>Réu</td></tr></table>
    <ul><li>Item um</li><li>Item dois</li></ul><h2>Decis&atilde;o</h2><div>Linha&nbsp;1</div><div>Linha 2</div><p></p><p></p><p>Fim.</p></div>`;
  assert.equal(plainTextFromGazette(html), [
    'PODER JUDICIÁRIO', '', 'Intimem-se as partes.', 'Prazo: 15 dias.', '',
    'Processo: 0001130-82.2026.8.17.0001', 'Autor · Fulano · Réu', '',
    'Item um', 'Item dois', '', 'Decisão', '', 'Linha 1', 'Linha 2', '', 'Fim.',
  ].join('\n'));
});

test('the cleaner keeps the author breaks of plain text and never lets markup through', () => {
  assert.equal(plainTextFromGazette('Primeira linha\r\nSegunda   linha\n\n\n\nTerceira'), 'Primeira linha\nSegunda linha\n\nTerceira');
  assert.equal(plainTextFromGazette('<script>alert(1)</script><style>p{}</style><!-- nota --><p>Texto&nbsp;&amp;&nbsp;mais</p>'), 'Texto & mais');
  // An escaped tag is the court's text, so it stays as text instead of being stripped.
  assert.equal(plainTextFromGazette('<p>Use &lt;b&gt;negrito&lt;/b&gt;</p>'), 'Use <b>negrito</b>');
  assert.equal(plainTextFromGazette('a <b>negrito</b> e <a href="x">link</a>'), 'a negrito e link');
});

test('the body reads in paragraphs, and closed it shows its first words on one line', () => {
  assert.deepEqual(gazetteParagraphs('Um\nainda um\n\n  \nDois &eacute;\n\n'), ['Um\nainda um', 'Dois é']);
  assert.equal(gazettePreview('Intima&ccedil;&atilde;o\n\nde   Fulano'), 'Intimação de Fulano');
  assert.equal(gazettePreview('a'.repeat(30), 10), `${'a'.repeat(10)}…`);
});

test('DJEN recipients are kept with their side, once each, and the lawyers are left out', () => {
  const page = JSON.stringify({ items: [{
    id: 1, texto: '<p>Texto</p>', numero_processo: '00011308220268170001',
    destinatarios: [{ nome: 'MARIA DA SILVA', polo: 'A' }, { nome: ' maria da silva ', polo: 'A' }, { nome: 'BANCO DO BRASIL S/A', polo: 'P' }, { nome: 'PERITO', polo: null }, { polo: 'A' }],
    destinatarioadvogados: [{ advogado: { nome: 'ADVOGADA DO ESCRITÓRIO', numero_oab: '1', uf_oab: 'PE' } }],
  }, { id: 2, texto: 'Sem destinatários' }] });
  const [first, second] = normalizeCommunications(page).items;
  assert.deepEqual(first.parties, [
    { name: 'MARIA DA SILVA', pole: 'active' }, { name: 'BANCO DO BRASIL S/A', pole: 'passive' }, { name: 'PERITO', pole: null },
  ]);
  assert.deepEqual(second.parties, []);
});
