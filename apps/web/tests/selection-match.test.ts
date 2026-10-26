import { test } from 'node:test';
import assert from 'node:assert/strict';
import { petitionCatalog } from '../src/lib/petition-models/catalog';
import { selectionInSource } from '../src/lib/documents/selection-match';

const template = petitionCatalog.find(model => model.id === 'contestacao-civel')!.content;
/** What the editor saves after any edit: brackets escaped and `&` encoded in the text. */
const saved = template.replaceAll('&', '&amp;').replaceAll('[', '\\[').replaceAll(']', '\\]');
/** What the editor hands over for a selection across blocks: plain text, one line per block. */
const acrossBlocks = 'Contestação cível\n[Juízo ou órgão destinatário]\nProcesso nº [número do processo]';

test('selection: a passage across a heading and paragraphs matches the template as created and as saved by the editor', () => {
  for (const content of [template, saved]) {
    assert.equal(selectionInSource(content, acrossBlocks), true);
    assert.equal(selectionInSource(content, 'Síntese da demanda\n[Identifique os pedidos e as alegações que precisam de resposta'), true);
    assert.equal(selectionInSource(content, 'Requer [resultado pretendido para cada questão processual e pedido de mérito], pelas razões expostas.'), true);
  }
});

test('selection: a passage that is not in the saved version, or an empty one, does not match', () => {
  assert.equal(selectionInSource(saved, 'Apresenta réplica à contestação'), false);
  assert.equal(selectionInSource(saved, ' \n '), false);
});

test('selection: list items, bold, entities and spacing compare as the editor shows them', () => {
  const content = '- Primeiro item com **negrito**\n- Segundo item &amp;amp; mais\n\n| Parte | Papel |\n| --- | --- |\n| Ana | Autora |';
  assert.equal(selectionInSource(content, 'Primeiro item com negrito\nSegundo item & mais'), true);
  assert.equal(selectionInSource(content, 'Ana\nAutora'), true);
  assert.equal(selectionInSource('Texto com espaço  duplo.', 'Texto com espaço duplo.'), true);
});
