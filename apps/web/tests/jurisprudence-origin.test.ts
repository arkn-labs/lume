import './server-only-fixture';
import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyJurisprudenceOrigin, jurisprudenceVerdict } from '../src/lib/research/jurisprudence-score';
import type { Reliability, SourceOrigin } from '../src/lib/research/jurisprudence-score-contract';

const originCases: ReadonlyArray<[string, SourceOrigin]> = [
  // Brazilian courts (.jus.br)
  ['https://portal.stf.jus.br/tema/1102/', 'tribunal_brasileiro'],
  ['https://scon.stj.jus.br/SCON/pesquisar.jsp', 'tribunal_brasileiro'],
  ['https://www.tst.jus.br/jurisprudencia', 'tribunal_brasileiro'],
  ['https://esaj.tjsp.jus.br/cjsg/consultaCompleta.do', 'tribunal_brasileiro'],
  ['https://pesquisajuris.tjdft.jus.br/IndexadorAcordaos-web/', 'tribunal_brasileiro'],
  ['https://trf3.jus.br/decisao', 'tribunal_brasileiro'],
  ['https://STJ.JUS.BR./acordao', 'tribunal_brasileiro'],
  ['portal.stf.jus.br', 'tribunal_brasileiro'],

  // Other official Brazilian sites (.gov.br, .leg.br)
  ['https://www.planalto.gov.br/ccivil_03/leis/2002/l10406compilada.htm', 'oficial_brasileiro'],
  ['https://www.lexml.gov.br/urn/urn:lex:br:federal:lei:2018-08-14;13709', 'oficial_brasileiro'],
  ['https://www2.camara.leg.br/legin/fed/lei/2018/lei-13709.html', 'oficial_brasileiro'],
  ['https://legis.senado.leg.br/norma/27457334', 'oficial_brasileiro'],

  // Foreign sources (Portuguese courts and other non-.br official/country hosts)
  ['https://www.dgsi.pt/jstj.nsf/954f0ce6ad9dd8b980256b5f003fa814/123', 'estrangeira'],
  ['https://tribunais.org.pt/decisao', 'estrangeira'],
  ['https://www.stj.pt/?p=12345', 'estrangeira'],
  ['https://www.tribunalconstitucional.pt/tc/acordaos/20250001.html', 'estrangeira'],
  ['https://www.poderjudicial.es/search/indexAN.jsp', 'estrangeira'],
  ['https://www.csjn.gov.ar/sentencias', 'estrangeira'],
  ['https://www.supremecourt.uk/cases/uksc-2024-0001.html', 'estrangeira'],
  ['https://www.legifrance.gouv.fr/juri/id/1', 'estrangeira'],
  ['https://curia.europa.eu/juris/document/document.jsf', 'estrangeira'],
  ['https://www.supremecourt.gov/opinions/24pdf/23-123.pdf', 'estrangeira'],
  ['https://www.corteconstitucional.gov.co/relatoria/2025/t-001-25.htm', 'estrangeira'],

  // Secondary sources (Brazilian portals, news, blogs, spoofed or invalid hosts)
  ['https://www.jusbrasil.com.br/jurisprudencia/stj/12345', 'secundaria'],
  ['https://www.conjur.com.br/2025-mar-10/stj-decide-caso/', 'secundaria'],
  ['https://www.migalhas.com.br/quentes/400000/decisao', 'secundaria'],
  ['https://www.jota.info/justica/stf-julga-tema', 'secundaria'],
  ['https://blog.example.com/revisao', 'secundaria'],
  ['https://juris.example.io/artigo', 'secundaria'],
  ['https://resumo.example.ai/decisao', 'secundaria'],
  ['https://portal.example.co/noticias', 'secundaria'],
  ['https://evil-jus.br/falso', 'secundaria'],
  ['https://stj.jus.br.evil.com/falso', 'secundaria'],
  ['https://127.0.0.1/local', 'secundaria'],
  ['', 'secundaria'],
  ['nao-e-url', 'secundaria'],
];

test('classifyJurisprudenceOrigin classifies Brazilian courts, official BR, foreign, and secondary hosts', () => {
  for (const [input, expected] of originCases) {
    assert.equal(classifyJurisprudenceOrigin(input), expected, `origin for ${input}`);
  }
});

test('jurisprudenceVerdict caps reliability by origin without discarding items', () => {
  const cases: ReadonlyArray<{
    name: string;
    linkFound: boolean;
    origin: SourceOrigin;
    score: number | null;
    isDecision: number | null;
    reliability: Reliability;
    reasonMatch: RegExp;
  }> = [
    {
      name: 'Brazilian court with high fit gets alta',
      linkFound: true, origin: 'tribunal_brasileiro', score: 3.8, isDecision: 0.95,
      reliability: 'alta', reasonMatch: /fatos equivalentes/i,
    },
    {
      name: 'secondary source with high fit is capped at média and asks to confirm on court site',
      linkFound: true, origin: 'secundaria', score: 4.0, isDecision: 0.98,
      reliability: 'média', reasonMatch: /fonte secundária.*site do tribunal/i,
    },
    {
      name: 'secondary source with medium fit stays média and asks to confirm on court site',
      linkFound: true, origin: 'secundaria', score: 2.8, isDecision: 0.9,
      reliability: 'média', reasonMatch: /fonte secundária.*site do tribunal/i,
    },
    {
      name: 'official Brazilian non-court site with high fit is capped at média',
      linkFound: true, origin: 'oficial_brasileiro', score: 3.9, isDecision: 0.95,
      reliability: 'média', reasonMatch: /site do tribunal/i,
    },
    {
      name: 'foreign source is always baixa even with top score',
      linkFound: true, origin: 'estrangeira', score: 4.0, isDecision: 0.99,
      reliability: 'baixa', reasonMatch: /estrangeira.*jurisprudência brasileira/i,
    },
    {
      name: 'foreign source is baixa even when Jev did not evaluate',
      linkFound: true, origin: 'estrangeira', score: null, isDecision: null,
      reliability: 'baixa', reasonMatch: /estrangeira.*jurisprudência brasileira/i,
    },
    {
      name: 'unconsulted link is always baixa even for a Brazilian court',
      linkFound: false, origin: 'tribunal_brasileiro', score: 4.0, isDecision: 0.99,
      reliability: 'baixa', reasonMatch: /não veio de uma busca/i,
    },
    {
      name: 'non-decision page on a Brazilian court site is baixa',
      linkFound: true, origin: 'tribunal_brasileiro', score: 3.8, isDecision: 0.2,
      reliability: 'baixa', reasonMatch: /não parece ser uma decisão judicial/i,
    },
    {
      name: 'Brazilian court without Jev evaluation stays não avaliada',
      linkFound: true, origin: 'tribunal_brasileiro', score: null, isDecision: null,
      reliability: 'não avaliada', reasonMatch: /Jev não avaliou/i,
    },
    {
      name: 'secondary source without Jev evaluation stays não avaliada with court confirmation note',
      linkFound: true, origin: 'secundaria', score: null, isDecision: null,
      reliability: 'não avaliada', reasonMatch: /fonte secundária.*site do tribunal/i,
    },
  ];

  for (const tc of cases) {
    const result = jurisprudenceVerdict(tc.linkFound, tc.origin, tc.score, tc.isDecision);
    assert.equal(result.reliability, tc.reliability, tc.name);
    assert.match(result.reason, tc.reasonMatch, tc.name);
  }
});
