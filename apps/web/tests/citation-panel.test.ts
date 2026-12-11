import './server-only-fixture';
import assert from 'node:assert/strict';
import test from 'node:test';
import { candidateSources, findCitationSpans, type CitationSource } from '../src/lib/citations/detect';
import { citationCounts, citationKey, citationLabel, citationRows } from '../src/lib/citations/labels';
import { composeCitation, type CitationItem } from '../src/lib/citations/verdict';
import { dropPartialMark, plainMarks, splitMarks } from '../src/lib/citations/marks';
import { capabilities } from '../src/lib/capabilities/contracts';
import { hasToolLabel, toolLabel } from '../src/lib/agent-tools/step-labels';
import { titleFromRequest } from '../src/lib/conversation-title';

const ART_335 = 'https://normas.leg.br/?urn=urn:lex:br:federal:lei:2015-03-16;13105!art335';
// What legislationSources records for an article k5_legislation_read returned.
const official: CitationSource = {
  id: 's1', kind: 'web', url: ART_335, title: 'Art. 335. — Código de Processo Civil (Lei nº 13.105/2015)',
  text: 'Lei nº 13.105, de 16 de março de 2015\nArt. 335. O réu poderá oferecer contestação, por petição, no prazo de 15 (quinze) dias...',
};
const answer = [
  'O prazo para contestar é de 15 dias úteis, conforme o art. 335 do CPC [conferido dez/2026] ([texto oficial](' + ART_335 + ')).',
  '',
  'Pelo Art. 335, CPC, o prazo corre da audiência. O artigo 335 do Código de Processo Civil vale também aqui; a Súmula 54 do STJ [verificar].',
].join('\n');
const choice = (value: string, confidence: number) => ({ type: 'choice' as const, choice: value, confidence, probabilities: { [value]: confidence } });
const noul = (value: number) => ({ type: 'noul' as const, noul: value });

test('o endereço de um link não vira citação e o artigo herda a lei', () => {
  const spans = findCitationSpans(answer);
  assert.ok(!spans.some(span => /art335/i.test(span.text)), spans.map(span => span.text).join(' | '));
  assert.deepEqual(spans.filter(span => span.anchor === 'article').map(span => span.law?.id), ['cpc', 'cpc', 'cpc']);
});

test('o texto oficial do artigo lido na conversa é a fonte, mesmo escrito por extenso, e vem primeiro', () => {
  const web: CitationSource = { id: 's2', kind: 'web', url: 'https://blog.example/prazo', title: 'Prazo do art. 335 do CPC', text: 'Comentário ao art. 335 do CPC.' };
  const found = candidateSources('art. 335 do CPC', [web, official]);
  assert.deepEqual(found.map(source => [source.id, Boolean(source.official)]), [['s1', true], ['s2', false]]);
  // Another article of the same law is not this article's official text.
  assert.equal(candidateSources('art. 336 do CPC', [official]).length, 0);
  assert.equal(candidateSources('art. 335 do CPC', [{ ...official, url: `${ART_335.slice(0, -3)}336` }])[0]?.official, undefined);
});

test('um artigo conferido no texto oficial aparece conferido, com a fonte; o que não foi lido continua a conferir', () => {
  const span = findCitationSpans(answer)[0]!;
  const read = composeCitation(span, candidateSources(span.text, [official]))!;
  assert.equal(read.status, 'verified');
  assert.equal(read.source?.official, true);
  assert.equal(citationLabel(read), 'Conferida no texto oficial');
  assert.equal(citationRows([read])[0]!.href, ART_335);
  // Jev still judges the paragraph: an official text that says otherwise is a contradiction.
  const contradicted = composeCitation(span, [{ ...official, official: true }], { kind: choice('statute', 0.9), candidates: [{ match: noul(0.1), support: choice('contradicts', 0.9) }] })!;
  assert.equal(contradicted.status, 'contradicted');
  const backed = composeCitation(span, [{ ...official, official: true }], { kind: choice('statute', 0.9), candidates: [{ match: noul(0.2), support: choice('supports', 0.95) }] })!;
  assert.equal(citationLabel(backed), 'Confere com o texto oficial');
  // A source that is not the official text, with Jev silent, stays unchecked; with nothing consulted, no source.
  assert.equal(composeCitation(span, [{ ...official, url: 'https://blog.example/x' }])!.status, 'unchecked');
  const memory = composeCitation(span, [])!;
  assert.equal(memory.status, 'no_source');
  assert.equal(citationLabel(memory), 'Não conferida; leia o artigo no texto oficial');
});

test('o mesmo dispositivo aparece uma vez, como quer que tenha sido escrito, e as contagens batem com a lista', () => {
  const cpc = { id: 'cpc', label: 'CPC', url: 'https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2015/lei/l13105.htm' };
  const item = (id: string, text: string, status: CitationItem['status'], law: CitationItem['law'] = cpc): CitationItem =>
    ({ id, text, paragraph: '', kind: 'statute', status, confidence: null, source: null, law });
  const spellings = ['art335', 'Art. 335', 'art. 335 do CPC', 'artigo 335 do Código de Processo Civil', 'ART.  335,  CPC'];
  assert.equal(new Set(spellings.map(text => citationKey({ text, law: cpc }))).size, 1);
  assert.notEqual(citationKey({ text: 'art. 335, I, do CPC', law: cpc }), citationKey({ text: 'art. 335 do CPC', law: cpc }));
  assert.notEqual(citationKey({ text: 'art. 335, § 1º, do CPC', law: cpc }), citationKey({ text: 'art. 335 do CPC', law: cpc }));
  assert.notEqual(citationKey({ text: 'art. 336 do CPC', law: cpc }), citationKey({ text: 'art. 335 do CPC', law: cpc }));
  assert.equal(citationKey({ text: 'Lei 8.078/90', law: null }), citationKey({ text: 'Lei nº 8.078/1990', law: null }));
  assert.equal(citationKey({ text: 'Súmula 54 do STJ', law: null }), citationKey({ text: 'Súmula nº 54, STJ', law: null }));

  const items = [
    ...spellings.map((text, index) => item(`a${index}`, text, index ? 'no_source' : 'verified')),
    item('b', 'art. 336 do CPC', 'no_source'), item('c', 'Súmula 54 do STJ', 'unchecked', null),
  ];
  const rows = citationRows(items);
  // The row shows the spelling that got the worst status.
  assert.deepEqual(rows.map(row => [row.text, row.count, row.status]), [['Art. 335', 5, 'no_source'], ['art. 336 do CPC', 1, 'no_source'], ['Súmula 54 do STJ', 1, 'unchecked']]);
  const counts = citationCounts(items);
  assert.deepEqual(counts.map(row => row.label), ['2 sem fonte', '1 a conferir']);
  assert.equal(counts.reduce((sum, row) => sum + row.count, 0), rows.length);
});

test('as marcas de conferência viram palavras coloridas, somem enquanto são escritas e viram texto ao copiar', () => {
  assert.deepEqual(splitMarks('art. 335 do CPC [conferido dez/2026]. Ver Súmula 54 [verificar].'), [
    { text: 'art. 335 do CPC.' }, { text: 'conferido dez/2026', mark: 'success' }, { text: ' Ver Súmula 54.' }, { text: 'a verificar', mark: 'warning' },
  ]);
  assert.deepEqual(splitMarks('§ 2º [verificar-dispositivo]').map(part => part.mark), [undefined, 'warning']);
  assert.deepEqual(splitMarks('Veja [o anexo]. Fim.'), [{ text: 'Veja [o anexo]. Fim.' }]);
  assert.equal(plainMarks('art. 335 [conferido dez/2026] e [verificar]'), 'art. 335 (conferido dez/2026) e (a verificar)');
  for (const partial of ['[', '[confer', '[conferido de', '[conferido dez/20', '[verif', '[verificar-disp', '[consol']) {
    assert.equal(dropPartialMark(`o prazo é de 15 dias ${partial}`), 'o prazo é de 15 dias', partial);
  }
  assert.equal(dropPartialMark('veja [o anexo'), 'veja [o anexo');
  assert.equal(dropPartialMark('pronto [verificar]'), 'pronto [verificar]');
});

test('cada ferramenta da Justisia tem o seu rótulo, e uma desconhecida ganha um rótulo legível', () => {
  const tools = [...Object.keys(capabilities), 'k5_tools_select_modules', 'k5_playbooks_load', 'k5_skills_load', 'k5_legislation_lookup',
    'k5_legislation_read', 'web_search', 'updateWorkingMemory', 'k5_delegation_wait_for_person', 'k5_platform_list_connections'];
  assert.deepEqual(tools.filter(name => !hasToolLabel(name)), []);
  assert.equal(toolLabel('k5_knowledge_search'), 'Buscou trechos nos documentos');
  assert.equal(toolLabel('k5_research_list_novidades'), 'Consultou a Pesquisa');
  assert.equal(toolLabel('k5_vault_merge_cases'), 'Alterou o Cofre');
  assert.equal(toolLabel('k5_vault_merge_cases', 'read'), 'Consultou o Cofre');
  assert.equal(toolLabel('browser_fill_form'), 'Usou a ferramenta “browser fill form”');
  assert.ok(tools.every(name => !/Executou uma operação/.test(toolLabel(name))));
});

test('o título da conversa corta numa palavra, nunca no meio dela', () => {
  assert.equal(titleFromRequest('  Qual o prazo\n\npara contestar?  '), 'Qual o prazo para contestar?');
  const long = 'Preciso de um resumo do caso da cliente Maria e a fundamentação para a contestação trabalhista urgente';
  const title = titleFromRequest(long);
  assert.ok(title.length <= 80, title);
  assert.ok(title.endsWith('…'));
  assert.ok(long.startsWith(title.slice(0, -1)));
  assert.match(long.slice(title.length - 1), /^\s/);
  assert.equal(titleFromRequest(''), 'Nova conversa');
  assert.equal(titleFromRequest('x'.repeat(100)).length, 80);
});
