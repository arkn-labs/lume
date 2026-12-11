import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FOLD_DROP, FOLD_FROM, FOLD_TO, foldSearchText } from '../src/lib/search-fold';

test('search text folds accents and case, typed composed or decomposed', () => {
  assert.equal(foldSearchText('Contestação'), 'contestacao');
  assert.equal(foldSearchText('CONTESTAÇÃO'), 'contestacao');
  assert.equal(foldSearchText('Contestação'), 'contestacao');
  assert.equal(foldSearchText('Petição Inicial — João Ávila'), 'peticao inicial — joao avila');
  assert.equal(foldSearchText('0001130-82.2026'), '0001130-82.2026');
});

test('every accented letter maps to its plain letter, one for one', () => {
  assert.equal([...FOLD_FROM].length, [...FOLD_TO].length);
  [...FOLD_FROM].forEach((letter, index) => assert.equal(letter.normalize('NFD')[0].toLowerCase(), FOLD_TO[index], letter));
  assert.ok([...FOLD_DROP].every(mark => /\p{M}/u.test(mark)));
});

test('lume_fold in PostgreSQL translates the same letters and drops the same marks', () => {
  const sql = readFileSync(new URL('../db/postgres/0150_client_registry_case_meetings_search_fold.sql', import.meta.url), 'utf8');
  assert.ok(sql.includes(`'${FOLD_FROM}'`));
  assert.ok(sql.includes(`'${FOLD_TO}'`));
  const escaped = `U&'${[...FOLD_DROP].map(mark => `\\${mark.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`).join('')}'`;
  assert.ok(sql.includes(escaped), escaped);
});
