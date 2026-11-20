import './server-only-fixture';
import assert from 'node:assert/strict';
import test from 'node:test';
import { moduleToolSelection } from '../src/lib/agent-tools/selection';
import { toolStatus } from '@k5/contracts/chat-status';
import { LEGISLATION_TOOL, legislationUrn, lookupLegislation, parseLexmlPage } from '../src/lib/research/legislation-lookup';
import { LEGISLATION_READ_TOOL } from '../src/lib/research/legislation-text';

const lawPage = `<html><head><title>Lei nº 13.709, de 14 de Agosto de 2018 - LGPD :: Legislação::Lei 13709/2018 (Federal - Brasil) :: </title></head>
<div><strong>Ementa</strong></div><div class="text-left"> Dispõe sobre a proteção de dados pessoais. </div>
<div><strong>Nome Uniforme</strong></div><div class="text-left">urn:lex:br:federal:lei:2018-08-14;13709</div>
<a href="http://legis.senado.leg.br/norma/27457334/publicacao/27457731">pub</a>
<a href="http://legis.senado.leg.br/norma/27457334">norma</a>
<a href="http://www2.camara.gov.br/legin/fed/lei/2018/lei-13709-14-agosto-2018-787077-norma-pl.html">câmara</a>
<a href="http://legislacao.planalto.gov.br/legisla/legislacao.nsf/websearch?openagent&amp;tipo=LEI&amp;codigo=13.709">planalto</a></html>`;

test('a URN sai só da espécie, do número e do ano', () => {
  assert.equal(legislationUrn({ kind: 'lei', number: 10406, year: 2002 }), 'urn:lex:br:federal:lei:2002;10406');
});

test('a página da norma vira nome, ementa e links oficiais', () => {
  const result = parseLexmlPage(lawPage);
  assert.equal(result.status, 'found');
  assert.equal(result.urn, 'urn:lex:br:federal:lei:2018-08-14;13709');
  assert.equal(result.title, 'Lei nº 13.709, de 14 de Agosto de 2018 - LGPD');
  assert.equal(result.summary, 'Dispõe sobre a proteção de dados pessoais.');
  assert.deepEqual(result.links.find(link => link.source === 'Senado Federal')?.url, 'https://legis.senado.leg.br/norma/27457334');
  assert.ok(result.links.find(link => link.source === 'Planalto')?.url.includes('tipo=LEI&codigo=13.709'));
});

test('a tela de segurança e a URN inexistente nunca viram resultado', () => {
  assert.equal(parseLexmlPage('<title>Verificação de segurança — Senado Federal</title>').status, 'unavailable');
  assert.equal(parseLexmlPage('<title>Resolver de URN :: urn não encontrada</title>').status, 'not_found');
});

test('a consulta lê a resposta em UTF-8, com acentos e URN inexistente reconhecida', async () => {
  const answer = (body: string) => (async () => new Response(new TextEncoder().encode(body), { headers: { 'content-type': 'text/html;charset=UTF-8' } })) as typeof fetch;
  const found = await lookupLegislation({ kind: 'lei', number: 13709, year: 2018 }, undefined, answer(lawPage));
  assert.equal(found.summary, 'Dispõe sobre a proteção de dados pessoais.');
  const missing = await lookupLegislation({ kind: 'lei', number: 99999, year: 2099 }, undefined, answer('<title>Resolver de URN :: urn não encontrada</title>'));
  assert.equal(missing.status, 'not_found');
});

test('erro de rede vira indisponível, sem inventar a norma', async () => {
  const result = await lookupLegislation({ kind: 'lei', number: 1, year: 2000 }, undefined, (async () => { throw new Error('reset'); }) as typeof fetch);
  assert.equal(result.status, 'unavailable');
  assert.equal(result.urn, null);
});

test('as ferramentas de legislação ficam disponíveis antes de qualquer módulo ser escolhido', () => {
  const active = moduleToolSelection(new Set([LEGISLATION_TOOL, LEGISLATION_READ_TOOL])).activeFor([]);
  assert.ok(active.includes(LEGISLATION_TOOL));
  assert.ok(active.includes(LEGISLATION_READ_TOOL));
  assert.equal(toolStatus(LEGISLATION_TOOL, 'read'), 'Consultando a legislação…');
  assert.equal(toolStatus(LEGISLATION_READ_TOOL, 'read'), 'Lendo o texto da lei…');
});
