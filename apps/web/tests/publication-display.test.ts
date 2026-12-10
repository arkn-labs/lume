import assert from 'node:assert/strict';
import test from 'node:test';
import { actLabel, courtLine, formatCnj, oabAlertSummary, partiesTitle, processTitle, readable, readableName } from '../src/lib/judicial/publication-display';

const facts = { id: 'p', cnjNumber: null, courtAcronym: null, organName: null, className: null, communicationKind: null, documentKind: null };

test('the act reads as the court named it, without the source codes around it', () => {
  assert.equal(actLabel({ documentKind: 'Despacho_Intimação_Intimação (Outros)', communicationKind: 'Intimação' }), 'Despacho');
  assert.equal(actLabel({ documentKind: null, communicationKind: 'LISTA DE DISTRIBUIÇÃO' }), 'Lista de distribuição');
  assert.equal(actLabel({ documentKind: ' ', communicationKind: null }), 'Publicação');
});

test('a proceeding without case, class or number still has a name', () => {
  assert.equal(processTitle({ ...facts, cnjNumber: '00006147020265190056' }), 'Processo 0000614-70.2026.5.19.0056');
  assert.equal(processTitle(facts), 'Processo não informado pela fonte');
});

test('the OAB alert says what was published, where and for which proceeding', () => {
  assert.equal(oabAlertSummary({ ...facts, cnjNumber: '00006147020265190056', courtAcronym: 'TRT19', organName: 'Vara do Trabalho de São Luís do Quitunde', documentKind: 'Notificação' }, { oabNumber: '32303', uf: 'PE' }),
    'Notificação no TRT19 (Vara do Trabalho de São Luís do Quitunde), processo 0000614-70.2026.5.19.0056. Publicação no DJEN para OAB 32303/PE.');
  assert.equal(oabAlertSummary(facts, { oabNumber: '1', uf: 'SP' }), 'Publicação no DJEN para OAB 1/SP.');
});

test('capitals become sentence or title case, and acronyms and roman numerals stay as they are', () => {
  assert.equal(readable('EXECUÇÃO FISCAL - IPTU E TAXAS'), 'Execução fiscal - IPTU e taxas');
  assert.equal(readable('AçãO PREVIDENCIáRIA CONTRA O INSS - FGTS, ICMS, ISS, CLT, CPC, CDC'), 'Ação previdenciária contra o INSS - FGTS, ICMS, ISS, CLT, CPC, CDC');
  assert.equal(readable('Procedimento do Juizado Especial Cível'), 'Procedimento do Juizado Especial Cível', 'mixed case is kept as written');
  assert.equal(readableName('JUÍZO DE DIREITO DA 2ª VARA CÍVEL DA COMARCA DE SÃO PAULO'), 'Juízo de Direito da 2ª Vara Cível da Comarca de São Paulo');
  assert.equal(readableName('3ª TURMA RECURSAL II DO TJPE - OAB/PE'), '3ª Turma Recursal II do TJPE - OAB/PE');
  assert.equal(readableName('VARA DO TRABALHO DE ARACAJU - SE'), 'Vara do Trabalho de Aracaju - SE');
  assert.equal(readableName('SE ACASO A EMPRESA ME'), 'Se Acaso a Empresa ME');
  assert.equal(readableName("BANCO BRADESCO S.A. E COMERCIAL D'OESTE LTDA. - MEI"), "Banco Bradesco S.A. e Comercial D'Oeste LTDA. - MEI");
  assert.equal(courtLine({ courtAcronym: 'TRT6', organName: 'CEJUSC OLINDA' }), 'TRT6 · CEJUSC Olinda');
});

test('a proceeding not linked to a case reads by its parties, one side against the other', () => {
  const parties = [
    { name: 'MARIA DA SILVA', pole: 'active' as const }, { name: 'JOÃO DOS SANTOS', pole: 'active' as const },
    { name: 'José Souza', pole: 'active' as const }, { name: 'BANCO DO BRASIL S/A', pole: 'passive' as const },
  ];
  assert.equal(partiesTitle(parties), 'Maria da Silva e outros x Banco do Brasil S/A');
  assert.equal(partiesTitle(parties.slice(1)), 'João dos Santos e José Souza x Banco do Brasil S/A');
  assert.equal(partiesTitle([{ name: 'ESTADO DE PERNAMBUCO', pole: null }, { name: 'estado de pernambuco', pole: 'passive' }]), 'Estado de Pernambuco');
  assert.equal(processTitle({ ...facts, className: 'PROCEDIMENTO COMUM CÍVEL', parties }), 'Maria da Silva e outros x Banco do Brasil S/A');
  assert.equal(processTitle({ ...facts, className: 'PROCEDIMENTO COMUM CÍVEL', parties: null }), 'Procedimento comum cível', 'rows collected before the parties fall back to the class');
  assert.equal(processTitle({ ...facts, caseName: 'Silva x Banco', parties }), 'Silva x Banco');
});

test('a CNJ number reads with its mask', () => {
  assert.equal(formatCnj('00011308220268170001'), '0001130-82.2026.8.17.0001');
  assert.equal(formatCnj('123'), '123');
  assert.equal(formatCnj(null), null);
});
