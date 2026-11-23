import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEADING, resolveFont, SANS, SANS_ITALIC } from '../src/lib/typography.ts';

const top = { header: false, nested: false };

test('each weight gets its own DM Sans family, with the weight itself back to normal', () => {
  assert.deepEqual(resolveFont({}, top), { fontFamily: SANS['400'], fontWeight: 'normal', fontStyle: 'normal' });
  assert.equal(resolveFont({ fontWeight: '500' }, top)?.fontFamily, SANS['500']);
  assert.equal(resolveFont({ fontWeight: '600' }, top)?.fontFamily, SANS['600']);
  assert.equal(resolveFont({ fontWeight: 'bold' }, top)?.fontFamily, SANS['700']);
  assert.equal(resolveFont({ fontWeight: 'normal' }, top)?.fontFamily, SANS['400']);
  assert.equal(resolveFont({ fontWeight: 300 }, top)?.fontFamily, SANS['400']);
  assert.equal(resolveFont({ fontWeight: '900' }, top)?.fontFamily, SANS['700']);
});

test('italic text gets the italic family of its weight', () => {
  assert.equal(resolveFont({ fontStyle: 'italic' }, top)?.fontFamily, SANS_ITALIC['400']);
  assert.equal(resolveFont({ fontStyle: 'italic', fontWeight: '600' }, top)?.fontFamily, SANS_ITALIC['600']);
});

test('a heading from 17 px up is Lora at a normal weight; a smaller one stays a DM Sans label', () => {
  assert.deepEqual(resolveFont({ fontSize: 22, fontWeight: '600' }, { header: true, nested: false }), { fontFamily: HEADING, fontWeight: 'normal' });
  assert.deepEqual(resolveFont({ fontSize: 17, fontWeight: '600' }, { header: true, nested: false })?.fontFamily, HEADING);
  assert.equal(resolveFont({ fontSize: 13, fontWeight: '600' }, { header: true, nested: false })?.fontFamily, SANS['600']);
  assert.equal(resolveFont({ fontSize: 22, fontWeight: '600' }, top)?.fontFamily, SANS['600']);
});

test('text inside text inherits the outer font unless it sets a weight or style of its own', () => {
  const inner = { header: false, nested: true };
  assert.equal(resolveFont({ color: 'red' } as never, inner), null);
  assert.equal(resolveFont({ fontWeight: '500' }, inner)?.fontFamily, SANS['500']);
  assert.equal(resolveFont({ fontStyle: 'italic' }, inner)?.fontFamily, SANS_ITALIC['400']);
});

test('a family the screen chose itself is kept', () => {
  assert.equal(resolveFont({ fontFamily: 'monospace', fontWeight: '600' }, top), null);
  assert.equal(resolveFont({ fontFamily: 'serif', fontSize: 22 }, { header: true, nested: false }), null);
});
