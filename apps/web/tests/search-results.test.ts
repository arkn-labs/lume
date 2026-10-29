import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_TAB_CONVERSATIONS, kindLabel, matchConversations, matchScore, moveActive, moveTab, rowDetail, rowLabel, rowsForTab, searchTabs, type SearchRow,
} from '../src/components/shell/search-results';

const hit = (kind: 'client' | 'associate' | 'case' | 'task', label: string): SearchRow => ({ type: 'hit', hit: { kind, id: label, label, href: `/x/${label}` } });
const proc = (label: string): SearchRow => ({ type: 'hit', hit: { kind: 'process', id: label, label, caseId: 'case', caseName: 'Caso', href: `/p/${label}` } });
const doc = (documentKind: 'file' | 'page' | 'draft', label: string): SearchRow => ({ type: 'hit', hit: { kind: 'document', documentKind, id: label, label, href: `/d/${label}` } });
const labels = (rows: readonly SearchRow[]) => rows.map(rowLabel);

test('Processos and Tarefas join the fixed tabs only while they have hits', () => {
  assert.deepEqual(searchTabs([hit('case', 'Silva')]), ['all', 'cases', 'documents', 'conversations', 'people']);
  assert.deepEqual(searchTabs([proc('0000001-05.2025.8.26.0100')]), ['all', 'cases', 'processes', 'documents', 'conversations', 'people']);
  assert.deepEqual(searchTabs([hit('task', 'Prazo')]), ['all', 'cases', 'documents', 'conversations', 'people', 'tasks']);
});

test('each tab holds its kinds: Pessoas holds clients and associates, pages show under Todos only', () => {
  const rows: SearchRow[] = [hit('client', 'Ana'), hit('associate', 'Bruno'), hit('case', 'Caso'), proc('0000001-05.2025.8.26.0100'), doc('file', 'Contrato'), hit('task', 'Tarefa'),
    { type: 'module', href: '/app/calendar', label: 'Calendário' }, { type: 'conversation', id: 'c', label: 'Conversa', updatedAt: '2026-01-01T00:00:00Z' }];
  assert.deepEqual(labels(rowsForTab(rows, 'people', 'a')), ['Ana', 'Bruno']);
  assert.deepEqual(labels(rowsForTab(rows, 'cases', 'a')), ['Caso']);
  assert.deepEqual(labels(rowsForTab(rows, 'processes', 'a')), ['0000001-05.2025.8.26.0100']);
  assert.deepEqual(labels(rowsForTab(rows, 'documents', 'a')), ['Contrato']);
  assert.deepEqual(labels(rowsForTab(rows, 'tasks', 'a')), ['Tarefa']);
  assert.deepEqual(labels(rowsForTab(rows, 'conversations', 'a')), ['Conversa']);
  assert.equal(rowsForTab(rows, 'all', 'a').length, rows.length);
});

test('Todos puts the closest names first, then orders by kind, keeping the server order on ties', () => {
  const rows = [hit('client', 'Maria Souza'), doc('draft', 'Petição Souza'), hit('case', 'Souza'), hit('case', 'Inventário Souza'), hit('associate', 'Souzana')];
  assert.deepEqual(labels(rowsForTab(rows, 'all', 'souza')), ['Souza', 'Souzana', 'Inventário Souza', 'Petição Souza', 'Maria Souza']);
  // A number typed without punctuation is not in the formatted label; the process still sits between cases and documents.
  const numbered = [hit('task', 'Prazo'), doc('file', 'Contrato'), proc('0001130-82.2026.8.26.0100'), hit('case', 'Silva')];
  assert.deepEqual(labels(rowsForTab(numbered, 'all', '0001130822026')), ['Silva', '0001130-82.2026.8.26.0100', 'Contrato', 'Prazo']);
});

test('matching ignores accents and case', () => {
  assert.equal(matchScore('Petição Inicial', 'peticao'), 1);
  assert.equal(matchScore('Ação de cobrança', 'COBRANCA'), 2);
  assert.equal(matchScore('Recobrança', 'cobranca'), 3);
  assert.equal(matchScore('Outro', 'cobranca'), 4);
});

test('conversations match every word of the title, newest first, and Todos holds only the newest few', () => {
  const list = Array.from({ length: 7 }, (_, n) => ({ id: String(n), title: `Contrato ${n}`, updatedAt: `2026-01-0${n + 1}T00:00:00Z` }));
  const all = matchConversations([...list, { id: 'x', title: 'Outro assunto', updatedAt: '2026-02-01T00:00:00Z' }], 'contrato');
  assert.deepEqual(all.map(row => row.type === 'conversation' && row.id), ['6', '5', '4', '3', '2', '1', '0']);
  assert.equal(rowsForTab(all, 'conversations', 'contrato').length, 7);
  assert.equal(rowsForTab(all, 'all', 'contrato').length, ALL_TAB_CONVERSATIONS);
  assert.deepEqual(labels(matchConversations([{ id: 'a', title: 'Revisão do contrato', updatedAt: '2026-01-01T00:00:00Z' }], 'contrato revisao')), ['Revisão do contrato']);
  assert.deepEqual(labels(matchConversations([{ id: 'a', title: '', updatedAt: '2026-01-01T00:00:00Z' }], 'nova')), ['Nova conversa']);
});

test('arrows wrap around tabs and rows', () => {
  const tabs = searchTabs([]);
  assert.equal(moveTab(tabs, 'all', -1), 'people');
  assert.equal(moveTab(tabs, 'people', 1), 'all');
  assert.equal(moveTab(tabs, 'tasks', 1), 'all');
  assert.equal(moveActive(2, 1, 3), 0);
  assert.equal(moveActive(0, -1, 3), 2);
  assert.equal(moveActive(0, 1, 0), -1);
});

test('the kind label names what a row opens', () => {
  assert.deepEqual([doc('file', 'a'), doc('page', 'b'), doc('draft', 'c'), hit('associate', 'd'), proc('e')].map(kindLabel), ['Arquivo', 'Página do caso', 'Documento', 'Associado', 'Processo']);
});

test('a process row shows its number in mono and its case after it; other rows show only their name', () => {
  assert.deepEqual(rowDetail(proc('0000001-05.2025.8.26.0100')), { mono: true, detail: 'Caso' });
  assert.deepEqual(rowDetail(hit('case', 'Silva')), { mono: false, detail: null });
  assert.deepEqual(rowDetail({ type: 'conversation', id: 'c', label: 'Conversa', updatedAt: '2026-01-01T00:00:00Z' }), { mono: false, detail: null });
});
