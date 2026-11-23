import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterListing } from '../src/lib/drive-search.ts';

const listing = {
  folders: [{ name: 'Caso Petição Silva' }, { name: 'Silva' }, { name: 'Outros' }],
  items: [{ title: 'petição-inicial.pdf' }, { title: 'contrato.docx' }],
};

test('the Cofre search ignores case, accents and the spaces around it', () => {
  const found = filterListing(listing, '  PETICAO ');
  assert.deepEqual(found.folders.map(item => item.name), ['Caso Petição Silva']);
  assert.deepEqual(found.items.map(item => item.title), ['petição-inicial.pdf']);
});

test('the Cofre search narrows folders and items by name, and an empty one keeps everything', () => {
  assert.deepEqual(filterListing(listing, 'silva').folders.map(item => item.name), ['Caso Petição Silva', 'Silva']);
  assert.equal(filterListing(listing, 'silva').items.length, 0);
  assert.equal(filterListing(listing, '').items.length, 2);
  assert.equal(filterListing(listing, '   ').folders.length, 3);
});
