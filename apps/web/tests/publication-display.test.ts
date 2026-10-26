import assert from 'node:assert/strict';
import test from 'node:test';
import { actLabel, oabAlertSummary, processTitle } from '../src/lib/judicial/publication-display';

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
