import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { marked } from 'marked';
import { planBlocks } from '../src/lib/document-pdfcn-model';
import { oabCatalog } from '../src/lib/honorarios/catalog';
import { feeQuoteDto, priceFees } from '../src/lib/honorarios/pricing';
import { feeQuoteContent, feeQuoteFileName, feeQuoteMarkdown } from '../src/lib/honorarios/quote-document';

const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const reference = oabCatalog.find(item => item.uf === 'PE')!;

function quote(overrides: { justification?: string; scope?: string; clientNotes?: string; validUntil?: string | null } = {}) {
  const pricing = priceFees({
    uf: 'PE', referenceId: reference.id, serviceOn: '2026-12-01',
    scope: overrides.scope ?? 'Ação de cobrança contra a Construtora Alfa, do ajuizamento ao trânsito em julgado.',
    paymentTerms: 'Entrada na assinatura e o restante em três parcelas mensais.', justification: overrides.justification ?? '',
    components: [
      { kind: 'fixed', label: 'Entrada', due: 'contract', condition: '', amountCents: 300_000 },
      { kind: 'percentage', label: 'Êxito | proveito', due: 'success', condition: 'No recebimento do crédito pelo cliente.', baseCents: 10_000_000, percent: '20' },
    ],
    allocations: [{ name: 'Dra. Parceira', percent: '30' }], calculation: null,
    ...(overrides.clientNotes !== undefined ? { clientNotes: overrides.clientNotes } : {}),
    ...(overrides.validUntil !== undefined ? { validUntil: overrides.validUntil } : {}),
  });
  return feeQuoteDto.parse({
    id: randomUUID(), title: 'Proposta de honorários, cobrança Silva', clientId: randomUUID(), caseId: randomUUID(),
    version: 2, latestVersion: 2, pricing, createdAt: '2026-12-10T12:00:00.000Z', billed: [],
  });
}

test('a proposal PDF names the client and case and prints no internal id', () => {
  const value = quote();
  const markdown = feeQuoteMarkdown(value, { client: 'Maria da Silva', caseName: 'Cobrança Silva', issuedAt: value.createdAt });
  assert.doesNotMatch(markdown, uuid);
  for (const id of [value.id, value.clientId, value.caseId!]) assert.ok(!markdown.includes(id));
  for (const text of ['# Proposta de honorários, cobrança Silva', 'Maria da Silva', 'Cobrança Silva', '10/12/2026, versão 2',
    '## Escopo', '## Condições de pagamento', '## Referência e observações', `item ${reference.code}`]) assert.ok(markdown.includes(text), text);
  // The service date picks the OAB table's edition: the lawyer's parameter, not something the client reads.
  assert.ok(!markdown.includes('01/12/2026'));
  assert.ok(!markdown.includes('Dra. Parceira'), 'the allocation between professionals stays in the office');
  // The pricing's warnings speak to the lawyer and stay out of the client's copy.
  for (const warning of value.pricing.warnings) assert.ok(!markdown.includes(warning));
  assert.equal(feeQuoteFileName(value), 'Proposta de honorários, cobrança Silva.pdf');
});

test('the composition is a table with each value, and the client signs at the end', () => {
  const value = quote({ justification: 'Valor ajustado à complexidade da causa.' });
  const markdown = feeQuoteMarkdown(value, { client: 'Maria da Silva', issuedAt: value.createdAt });
  const blocks = planBlocks(marked.lexer(markdown));
  const tables = blocks.flatMap(block => block.kind === 'token' ? [block.token] : block.kind === 'keep' ? block.tokens : []).filter(token => token.type === 'table');
  assert.equal(tables.length, 1);
  const table = tables[0] as import('marked').Tokens.Table;
  assert.deepEqual(table.header.map(cell => cell.text), ['Componente', 'Cálculo', 'Devido', 'Valor']);
  const rows = table.rows.map(row => row.map(cell => cell.text));
  assert.deepEqual(rows[0], ['Entrada', 'Valor fixo', 'Na contratação', 'R$ 3.000,00']);
  assert.equal(rows[1][0], 'Êxito | proveito', 'a pipe in a label stays in its cell');
  assert.equal(rows[1][1], '20% sobre R$ 100.000,00', 'the method reads with thousands separators');
  assert.equal(rows[1].at(-1), 'R$ 20.000,00');
  assert.ok(rows.some(row => row[0] === '**Total estimado**' && row.at(-1) === '**R$ 23.000,00**'), 'the estimated total');
  assert.ok(markdown.includes('Valor ajustado à complexidade da causa.'));
  assert.ok(!markdown.includes('**Caso:**'), 'no case line without a case');
  const signatures = blocks.find(block => block.kind === 'signatures');
  assert.ok(signatures && signatures.kind === 'signatures');
  assert.equal(signatures.rows[0][0].name, 'Maria da Silva');
});

test('text the lawyer wrote stays text, not Markdown structure', () => {
  const value = quote({ scope: '# Não é um título\n- nem um item\nTexto comum.' });
  const markdown = feeQuoteMarkdown(value, { client: 'Maria', issuedAt: value.createdAt });
  const tokens = marked.lexer(markdown);
  assert.equal(tokens.filter(token => token.type === 'heading' && token.depth === 1).length, 1, 'only the title is a level-one heading');
  assert.ok(!tokens.some(token => token.type === 'list' && token.raw.includes('nem um item')));
});

test('a saved validity prints as "Válida até", and a proposal without one prints none', () => {
  const dated = quote({ validUntil: '2026-12-24' });
  assert.ok(feeQuoteMarkdown(dated, { client: 'Maria', issuedAt: dated.createdAt }).includes('- **Válida até:** 24/12/2026'));
  const open = quote();
  assert.ok(!feeQuoteMarkdown(open, { client: 'Maria', issuedAt: open.createdAt }).includes('Válida até'));
});

test('the notes for the client print; the internal justification does not, except on proposals saved before the notes existed', () => {
  const both = quote({ clientNotes: 'Despesas de cartório por conta do cliente.', justification: 'Abaixo da tabela por ser cliente antigo.' });
  const markdown = feeQuoteMarkdown(both, { client: 'Maria', issuedAt: both.createdAt });
  assert.ok(markdown.includes('Despesas de cartório por conta do cliente.'));
  assert.ok(!markdown.includes('Abaixo da tabela'), 'the justification is the office\'s own');
  const legacy = quote({ justification: 'Valor ajustado à complexidade da causa.' });
  assert.equal(legacy.pricing.terms.clientNotes, undefined);
  assert.ok(feeQuoteMarkdown(legacy, { client: 'Maria', issuedAt: legacy.createdAt }).includes('Valor ajustado à complexidade da causa.'));
});

test('the client\'s copy carries what the client reads and nothing of the office\'s own', () => {
  const value = quote({ clientNotes: 'Observação ao cliente.', justification: 'Nota interna.', validUntil: '2026-12-24' });
  const content = feeQuoteContent(value, { client: 'Maria da Silva', caseName: 'Cobrança Silva', issuedAt: value.createdAt });
  assert.deepEqual(Object.keys(content).sort(), ['caseName', 'clientName', 'components', 'contingentCents', 'contractedCents', 'issuedOn', 'notes', 'paymentTerms', 'reference', 'scope', 'title', 'totalCents', 'validUntil', 'version']);
  const text = JSON.stringify(content);
  for (const secret of ['Nota interna.', 'Dra. Parceira', value.id, value.clientId, value.caseId!, ...value.pricing.warnings]) assert.ok(!text.includes(secret), secret);
  assert.equal(content.totalCents, value.pricing.totalCents);
  assert.equal(content.validUntil, '2026-12-24');
  assert.equal(content.notes, 'Observação ao cliente.');
});
