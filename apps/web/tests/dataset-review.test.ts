import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { exampleSchema, saveReviewSchema } from '../src/lib/dataset-review/contracts';

const datasetExamples = exampleSchema.array().parse(
  JSON.parse(readFileSync(new URL('../src/lib/dataset-review/examples.json', import.meta.url), 'utf8')),
);

const valid = {
  exampleId: 'gerar-001',
  verdict: 'approved_with_corrections',
  scores: { legal: 5, fidelity: 4, structure: 5, writing: 4, usefulness: 5 },
  issueTags: ['missing_element'],
  thinkRating: 'adequate',
  confidence: 'high',
  correctedAssistant: 'texto corrigido',
  comments: 'faltou um pedido',
};

test('dataset review: os 45 gold seeds carregam com ids unicos e tarefas validas', () => {
  assert.equal(datasetExamples.length, 45);
  assert.equal(new Set(datasetExamples.map(item => item.id)).size, 45);
  assert.deepEqual([...new Set(datasetExamples.map(item => item.task))].sort(), ['GERAR', 'RESUMIR', 'REVISAR']);
  for (const item of datasetExamples) assert.ok(item.user.length > 0 && item.assistant.length > 0, item.id);
});

test('dataset review: salvar exige o formulario completo e recusa identidade do cliente', () => {
  assert.equal(saveReviewSchema.parse(valid).exampleId, 'gerar-001');
  assert.throws(() => saveReviewSchema.parse({ ...valid, scores: { ...valid.scores, legal: 6 } }));
  assert.throws(() => saveReviewSchema.parse({ ...valid, verdict: 'talvez' }));
  assert.throws(() => saveReviewSchema.parse({ ...valid, userId: 'outra-pessoa' }));
  assert.throws(() => saveReviewSchema.parse({ ...valid, officeId: 'outro-escritorio' }));
});
