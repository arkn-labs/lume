import assert from 'node:assert/strict';
import test from 'node:test';
import { findCitationSpans } from '../src/lib/citations/detect';
import { citationCounts, citationGroups, citationLabel, citationName, citationRows, savedCitationLabel } from '../src/lib/citations/labels';
import { lawForCitation, lawHref } from '../src/lib/citations/laws';
import type { CitationItem } from '../src/lib/citations/verdict';

const answer = [
  'A empresa é controladora (art. 5º, VI, da LGPD).',
  '',
  'Base legal: legítimo interesse, art. 7º, IX, com teste de balanceamento (art. 10). Se o lead pediu orçamento, art. 7º, V.',
  '',
  'A responsabilidade segue o art. 186 do Código Civil, e o art. 7º volta a valer para o lead.',
].join('\n');

test('um artigo sem a lei herda a última lei citada antes dele e o link vai ao artigo no Planalto', () => {
  const spans = findCitationSpans(answer);
  const law = (text: string) => spans.find(span => span.text.startsWith(text))?.law?.label;
  assert.equal(law('art. 5º'), 'LGPD');
  assert.equal(law('art. 7º'), 'LGPD');
  assert.equal(law('art. 10'), 'LGPD');
  assert.equal(law('art. 186'), 'Código Civil');
  assert.equal(spans.at(-1)?.law?.label, 'Código Civil');
  const lgpd = spans.find(span => span.text.startsWith('art. 10'))!.law!;
  assert.equal(lawHref(lgpd, 'art. 10'), 'https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm#art10');
  assert.match(lawHref(lgpd, 'arts. 1.238 a 1.244'), /#art1238$/);
});

test('sem lei nomeada antes, vale a única lei da resposta; com várias, fica sem lei', () => {
  assert.equal(lawForCitation('art. 7º', 'Veja o art. 7º. Tudo conforme a Lei 13.709/2018.', 7)?.id, 'lgpd');
  assert.equal(lawForCitation('art. 7º', 'Veja o art. 7º. Compare CLT e CDC.', 7), null);
  assert.equal(lawForCitation('art. 7º', 'Cf. o art. 7º acima.', 4), null);
});

test('a lista agrupa por lei, mostra cada citação uma vez com o pior estado e deixa julgados por último', () => {
  const item = (id: string, text: string, status: CitationItem['status'], law: CitationItem['law'] = null): CitationItem =>
    ({ id, text, paragraph: '', kind: 'statute', status, confidence: null, source: null, law });
  const lgpd = findCitationSpans(answer)[0]!.law!;
  const groups = citationGroups([
    item('a', 'Súmula 54 do STJ', 'no_source'),
    item('b', 'art. 7º', 'weak', lgpd),
    item('c', 'art. 7°', 'no_source', lgpd),
    item('d', 'art. 10', 'no_source', lgpd),
  ]);
  assert.deepEqual(groups.map(group => group.law?.id ?? null), ['lgpd', null]);
  const seventh = groups[0]!.items[0]!;
  assert.equal(seventh.count, 2);
  assert.equal(seventh.status, 'no_source');
  assert.match(seventh.href!, /#art7$/);
  assert.equal(citationLabel(seventh), 'Não conferida; leia o artigo no texto oficial');
  assert.equal(groups[1]!.items[0]!.href, null);
  assert.equal(citationLabel(groups[1]!.items[0]!), 'Fonte não encontrada');
  // The reworded label must not change the key that saved replies hang on.
  assert.equal(savedCitationLabel(groups[1]!.items[0]!), 'Fonte correspondente não identificada');
  assert.equal(savedCitationLabel(seventh), 'Não conferida; leia o artigo no texto oficial');
});

test('as citações se contam uma vez, na ordem da barra, e a pior vem primeiro na lista', () => {
  const item = (id: string, text: string, status: CitationItem['status']): CitationItem => ({ id, text, paragraph: '', kind: 'statute', status, confidence: null, source: null, law: null });
  const items = [item('a', 'art. 350 do CPC', 'verified'), item('b', 'art. 427 do CC', 'verified'), item('c', 'REsp 1', 'contradicted'), item('d', 'Tema 123', 'weak'), item('e', 'tema 123', 'weak'), item('f', 'Súmula 54', 'no_source')];
  assert.deepEqual(citationCounts(items).map(row => [row.label, row.tone]), [['2 conferem', 'success'], ['1 em parte', 'warning'], ['1 sem fonte', 'warning'], ['1 contradiz', 'danger']]);
  assert.deepEqual(citationRows(items).map(row => row.text), ['REsp 1', 'Súmula 54', 'Tema 123', 'art. 350 do CPC', 'art. 427 do CC']);
  const law = { id: 'lgpd', label: 'LGPD', url: 'https://x' };
  assert.equal(citationName({ text: 'art. 7º', law }), 'art. 7º, LGPD');
  assert.equal(citationName({ text: 'art. 7º da LGPD', law }), 'art. 7º da LGPD');
});
