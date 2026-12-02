import './server-only-fixture';
import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleDocumentForStyle, sanitizeSentEmailBody } from '../src/lib/style-extraction';

test('sanitizeSentEmailBody strips quoted reply chains and redacts CPF, CNPJ, CNJ numbers, and emails', () => {
  const raw = [
    'Prezado cliente,',
    '',
    'Segue atualização do processo 0001234-56.2026.8.26.0100 referente ao CPF 123.456.789-01 e empresa 12.345.678/0001-99.',
    'Qualquer dúvida, responda para contato@escritorio.adv.br.',
    '',
    'Atenciosamente,',
    'Dra. Maria',
    '',
    'Em ter., 2 de dez. de 2026 às 10:00, Cliente <cliente@exemplo.com> escreveu:',
    '> Texto antigo que não deve entrar na amostra de estilo.',
  ].join('\n');

  const cleaned = sanitizeSentEmailBody(raw);
  assert.match(cleaned, /^Prezado cliente,/);
  assert.match(cleaned, /Atenciosamente,/);
  assert.doesNotMatch(cleaned, /Texto antigo/);
  assert.doesNotMatch(cleaned, /123\.456\.789-01/);
  assert.doesNotMatch(cleaned, /12\.345\.678\/0001-99/);
  assert.doesNotMatch(cleaned, /0001234-56\.2026\.8\.26\.0100/);
  assert.doesNotMatch(cleaned, /contato@escritorio\.adv\.br/);
  assert.match(cleaned, /\[PROCESSO\]/);
  assert.match(cleaned, /\[CPF\]/);
  assert.match(cleaned, /\[CNPJ\]/);
  assert.match(cleaned, /\[EMAIL\]/);
});

test('sampleDocumentForStyle preserves opening, middle, and closing sections within budget', () => {
  const head = 'EXCELENTÍSSIMO SENHOR DOUTOR JUIZ DE DIREITO DA 1ª VARA CÍVEL\n' + 'A'.repeat(4000);
  const mid = '\n\nDA FUNDAMENTAÇÃO JURÍDICA\n' + 'B'.repeat(4000);
  const tail = '\n\n' + 'C'.repeat(4000) + '\nNestes termos, pede deferimento.\nOAB/SP 123456';
  const sampled = sampleDocumentForStyle(head + mid + tail, 3000);
  assert.ok(sampled.length <= 3100);
  assert.match(sampled, /EXCELENTÍSSIMO SENHOR DOUTOR JUIZ/);
  assert.match(sampled, /Nestes termos, pede deferimento/);
  assert.match(sampled, /trecho intermediário/);
});
