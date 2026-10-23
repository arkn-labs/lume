import assert from 'node:assert/strict';
import test from 'node:test';
import { Schema } from '@tiptap/pm/model';
import { blockTexts, changedBlocks } from '../src/components/document/change-blocks';
import { findQuote } from '../src/components/document/comment-marks';

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'text*' },
    list: { group: 'block', content: 'paragraph+' },
    text: {},
  },
});
const paragraph = (text: string) => schema.node('paragraph', null, text ? [schema.text(text)] : []);
const doc = (...blocks: ReturnType<typeof paragraph>[]) => schema.node('doc', null, blocks);

test('document panel: only reworded or new blocks are marked, nested ones included', () => {
  const before = doc(paragraph('Prezado senhor,'), paragraph('O aluguel está   atrasado.'), schema.node('list', null, [paragraph('Item um')]));
  assert.deepEqual(blockTexts(before), ['Prezado senhor,', 'O aluguel está atrasado.', 'Item um']);

  const after = doc(paragraph('Prezado senhor,'), paragraph('O aluguel está atrasado há 40 dias.'), schema.node('list', null, [paragraph('Item um'), paragraph('Item dois')]), paragraph(''));
  const changed = changedBlocks(after, blockTexts(before)).map(({ from, to }) => after.textBetween(from, to));
  assert.deepEqual(changed, ['O aluguel está atrasado há 40 dias.', 'Item dois']);
  // Whitespace alone is not a change, and an empty paragraph is never marked.
  assert.deepEqual(changedBlocks(before, blockTexts(before)), []);
});

test('document panel: a comment finds its quote, exactly first and then ignoring case and spacing', () => {
  const text = 'Com base no art. 98   do CPC, pede gratuidade.';
  const document = doc(paragraph('Dos fatos.'), paragraph(text));
  const at = (quote: string) => { const range = findQuote(document, quote); return range && document.textBetween(range.from, range.to); };
  assert.equal(at('pede gratuidade'), 'pede gratuidade');
  assert.equal(at('ART. 98 DO CPC'), 'art. 98   do CPC');
  assert.equal(at('Dos fatos. Com base'), null);
  assert.equal(at('   '), null);
});
