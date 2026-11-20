import './server-only-fixture';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { candidateSources } from '../src/lib/citations/detect';
import { legislationSources, normalizeArticleNumber, parseNormasDocument, readLegislation } from '../src/lib/research/legislation-text';

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`./fixtures/normas/${name}.json`, import.meta.url), 'utf8')) as unknown;
}
const civilDocument = fixture('codigo-civil');
const lcDocument = fixture('lc-182');
const cltDocument = fixture('clt');
const civilInput = { kind: 'lei' as const, number: 10406, year: 2002 };
const lcInput = { kind: 'lei.complementar' as const, number: 182, year: 2021 };

const answer = (document: unknown, onCall?: () => void) => (async () => {
  onCall?.();
  return new Response(JSON.stringify(document), { headers: { 'content-type': 'application/ld+json' } });
}) as typeof fetch;

test('o Código Civil usa o texto vigente, mantém revogados e omite o dispositivo suprimido', () => {
  const document = parseNormasDocument(civilDocument);
  assert.equal(document.urn, 'urn:lex:br:federal:lei:2002-01-10;10406');
  assert.equal(document.popularName, 'Código Civil (2002) (CC)');
  assert.equal(document.compiledAt, '2024-06-28');
  // The Constitution only carries a catalogue code, which is not a name.
  assert.equal(parseNormasDocument({ headline: 'Constituição da República Federativa do Brasil', alternateName: 'CON-1988-10-05' }).popularName, null);

  const article1052 = document.articles['1052']!;
  assert.match(article1052.text, /^Art\. 1\.052\. Na sociedade limitada/);
  assert.match(article1052.text, /\n§ 1º A sociedade limitada/);
  assert.match(article1052.text, /\n§ 2º Se for unipessoal/);
  assert.doesNotMatch(article1052.text, /Parágrafo único/);
  assert.doesNotMatch(article1052.text, /Suprimido/);

  const article1015 = document.articles['1015']!;
  assert.match(article1015.text, /Parágrafo único\. \(Revogado\)/);
  assert.match(article1015.text, /\nI – \(Revogado\)/);
  assert.match(article1015.text, /\nIII – \(Revogado\)/);

  const article980A = document.articles['980-A']!;
  assert.equal(article980A.revoked, true);
  assert.equal(article980A.courtDecision, true);
  assert.match(article980A.text, /^Art\. 980-A\. \(Revogado\)/);
  assert.match(article980A.url, /!art980-1$/);

  const article4 = document.articles['4']!;
  assert.match(article4.text, /II – os ébrios habituais e os viciados em tóxico;/);
  assert.doesNotMatch(article4.text, /por deficiência mental/);
});

test('os números de artigo aceitam pontuação, ordinal e letras', async () => {
  assert.equal(normalizeArticleNumber('980 A'), '980-A');
  for (const article of ['1.057', '1057', '1.057º']) {
    const result = await readLegislation({ ...civilInput, articles: [article] }, undefined, answer(civilDocument));
    assert.equal(result.status, 'found');
    assert.equal(result.articles[0]!.article, '1057');
    assert.equal(result.articles[0]!.label, 'Art. 1.057.');
  }
  for (const article of ['980-A', '980 A']) {
    const result = await readLegislation({ ...civilInput, articles: [article] }, undefined, answer(civilDocument));
    assert.equal(result.status, 'found');
    assert.equal(result.articles[0]!.article, '980-A');
    assert.equal(result.articles[0]!.revoked, true);
  }
});

test('a LC 182 traz o artigo completo e remove os spans HTML das remissões', () => {
  const document = parseNormasDocument(lcDocument);
  const article = document.articles['5']!;
  assert.match(article.text, /^Art\. 5º As startups poderão admitir aporte de capital/);
  assert.match(article.text, /III – debênture conversível emitida pela empresa nos termos da Lei nº 6\.404/);
  assert.doesNotMatch(article.text, /<\/?span|xlink:href/);
});

test('norma sem artigos estruturados responde no_text, com nome e links, sem fingir leitura', async () => {
  const result = await readLegislation({ kind: 'decreto.lei', number: 5452, year: 1943, articles: ['1'] }, undefined, answer(cltDocument));
  assert.equal(result.status, 'no_text');
  assert.equal(result.title, 'Decreto-Lei nº 5.452, de 01 de maio de 1943');
  assert.equal(result.popularName, 'Consolidação das Leis do Trabalho (CLT)');
  assert.deepEqual(result.articles, []);
  assert.ok(result.links.some(link => link.source === 'Normas.leg.br'));
  assert.match(result.note, /não devem ser apresentados como conferidos/);
  assert.deepEqual(legislationSources(result), []);
});

test('a leitura informa artigos ausentes e distingue norma estruturada sem o artigo', async () => {
  const partial = await readLegislation({ ...civilInput, articles: ['1057', '9999'] }, undefined, answer(civilDocument));
  assert.equal(partial.status, 'found');
  assert.equal(partial.articles.length, 1);
  assert.deepEqual(partial.missing, ['9999']);

  const missing = await readLegislation({ ...civilInput, articles: ['9999'] }, undefined, answer(civilDocument));
  assert.equal(missing.status, 'not_found');
  assert.deepEqual(missing.missing, ['9999']);
  assert.deepEqual(missing.articles, []);
});

test('HTTP sem sucesso e erro de rede viram unavailable', async () => {
  const nonOk = await readLegislation({ kind: 'lei', number: 1, year: 1903, articles: ['1'] }, undefined,
    (async () => new Response('erro', { status: 503 })) as typeof fetch);
  assert.equal(nonOk.status, 'unavailable');
  const network = await readLegislation({ kind: 'lei', number: 1, year: 1904, articles: ['1'] }, undefined,
    (async () => { throw new Error('reset'); }) as typeof fetch);
  assert.equal(network.status, 'unavailable');
  assert.deepEqual(legislationSources(network), []);
});

test('o cancelamento do chamador se propaga', async () => {
  const controller = new AbortController();
  controller.abort(new Error('cancelado'));
  await assert.rejects(
    readLegislation({ kind: 'lei', number: 1, year: 1905, articles: ['1'] }, controller.signal, answer(civilDocument)),
    /cancelado/,
  );
});

test('o memo evita baixar e interpretar de novo a mesma norma', async () => {
  let calls = 0;
  const fetcher = answer(civilDocument, () => { calls += 1; });
  const input = { kind: 'lei' as const, number: 10406, year: 1906 };
  assert.equal((await readLegislation({ ...input, articles: ['1057'] }, undefined, fetcher)).status, 'found');
  assert.equal((await readLegislation({ ...input, articles: ['4'] }, undefined, fetcher)).status, 'found');
  assert.equal(calls, 1);
});

test('chamadas concorrentes para a mesma URN dividem uma única leitura', async () => {
  let calls = 0;
  let release!: (response: Response) => void;
  const pending = new Promise<Response>(resolve => { release = resolve; });
  const fetcher = (async () => { calls += 1; return pending; }) as typeof fetch;
  const input = { kind: 'lei' as const, number: 10406, year: 1907, articles: ['1057'] };
  const first = readLegislation(input, undefined, fetcher);
  const second = readLegislation(input, undefined, fetcher);
  assert.equal(calls, 1);
  release(new Response(JSON.stringify(civilDocument)));
  assert.deepEqual((await Promise.all([first, second])).map(result => result.status), ['found', 'found']);
  assert.equal(calls, 1);
});

test('os artigos lidos viram fontes que a conferência encontra para o Código Civil e a LC 182', async () => {
  const civil = await readLegislation({ ...civilInput, articles: ['1057'] }, undefined, answer(civilDocument));
  const cited = ['463', '464'].map(article => ({
    ...civil.articles[0]!, article, label: `Art. ${article}.`, text: `Art. ${article}. Texto do dispositivo.`,
    url: `https://normas.leg.br/?urn=${civil.urn}!art${article}`,
  }));
  const civilSources = legislationSources({ ...civil, articles: [...cited, ...civil.articles] })
    .map((source, index) => ({ ...source, id: `civil-${index}` }));
  assert.equal(civilSources.at(-1)!.title, 'Art. 1.057. — Código Civil (Lei nº 10.406/2002)');
  assert.match(civilSources.at(-1)!.text, /^Lei nº 10\.406, de 10 de janeiro de 2002\n/);
  assert.ok(candidateSources('Arts. 463, 464 e 1.057 do Código Civil', civilSources).some(source => source.id === 'civil-0'));

  const lc = await readLegislation({ ...lcInput, articles: ['5'] }, undefined, answer(lcDocument));
  const lcSources = legislationSources(lc).map((source, index) => ({ ...source, id: `lc-${index}` }));
  assert.match(lcSources[0]!.title, /^Art\. 5º — Marco Legal das Startups/);
  assert.match(lcSources[0]!.title, /Lei Complementar nº 182\/2021/);
  assert.equal(candidateSources('Art. 5º da LC 182/2021', lcSources)[0]?.id, 'lc-0');
});
