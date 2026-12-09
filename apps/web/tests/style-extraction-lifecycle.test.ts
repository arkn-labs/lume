import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { z } from 'zod';
import { fixtureSession } from './session-fixture';
import type { WorkspaceContext } from '../src/lib/application/context';
import type { generateStructured, StructuredOptions } from '../src/lib/ai-runtime';
import { BackgroundWork, withBackgroundWork } from '../src/lib/background-work';
import {
  enqueueDocumentStyleExtraction,
  getStyleExtractionJob,
  listStyleExtractionJobs,
  onVaultDocumentSettled,
  processNextReadyStyleJob,
  recoverStuckStyleJobs,
} from '../src/lib/style-extraction';

type GeneratedCall = { task: string; prompt: string };

function fakeGenerator(
  output: { summary: string; documentNotes: Array<{ documentId: string; note: string }> },
  calls: GeneratedCall[],
  hook?: () => Promise<void>,
): typeof generateStructured {
  return (async (
    _officeId: string,
    _userId: string,
    task: string,
    prompt: string,
    schema: z.ZodType,
    options: StructuredOptions,
  ) => {
    await options.admission.admit();
    if (hook) await hook();
    calls.push({ task, prompt });
    return schema.parse(output);
  }) as unknown as typeof generateStructured;
}

async function setupOffice() {
  const officeId = randomUUID();
  const userId = randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório Estilo');
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@style.test`, 'Dra. Clara');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  const sessionId = await fixtureSession(userId);
  const context: WorkspaceContext = { officeId, userId, sessionId };
  const owner = { officeId, userId };

  const insertDoc = async (name: string, status: 'queued' | 'processing' | 'ready' | 'failed', content?: string) => {
    const id = randomUUID();
    const text = content ?? '';
    await testDb.prepare(`
      INSERT INTO vault_document (id, office_id, scope, original_name, stored_name, mime_type, byte_size, sha256, status, extracted_characters, created_by)
      VALUES (?, ?, 'library', ?, ?, 'text/plain', 100, 'sha-style', ?, ?, ?)
    `).run(id, officeId, name, `stored-${id}`, status, text.length, userId);
    await testDb.prepare(`
      INSERT INTO vault_document_version (id, office_id, document_id, version, original_name, stored_name, mime_type, byte_size, sha256, created_by, is_active)
      SELECT ?, office_id, id, 1, original_name, stored_name, mime_type, byte_size, sha256, created_by, 1
      FROM vault_document WHERE id = ?
    `).run(randomUUID(), id);
    if (status === 'ready' && text) {
      await markReady(id, text);
    }
    return id;
  };

  const markReady = async (documentId: string, text: string) => {
    await testDb.prepare('DELETE FROM vault_document_chunk WHERE document_id = ?').run(documentId);
    await testDb.prepare(
      'INSERT INTO vault_document_chunk (id, document_id, office_id, ordinal, stable_reference, content) VALUES (?, ?, ?, 0, ?, ?)',
    ).run(randomUUID(), documentId, officeId, 'parágrafo:1', text);
    await testDb.prepare(
      "UPDATE vault_document SET status = 'ready', extracted_characters = ?, extracted_version = 1, extracted_sha256 = sha256 WHERE id = ?",
    ).run(text.length, documentId);
  };

  const markFailed = async (documentId: string, message = 'Erro de leitura no Cofre.') => {
    await testDb.prepare("UPDATE vault_document SET status = 'failed', error_message = ? WHERE id = ?").run(message, documentId);
  };

  return { officeId, userId, sessionId, context, owner, insertDoc, markReady, markFailed };
}

test('style extraction stays queued until the last document settles, then extracts and saves the guide', async () => {
  const env = await setupOffice();
  const doc1 = await env.insertDoc('peticao-1.docx', 'queued');
  const doc2 = await env.insertDoc('peticao-2.docx', 'processing');

  const calls: GeneratedCall[] = [];
  const generate = fakeGenerator({
    summary: 'Usa endereçamento formal em caixa alta, parágrafos objetivos na 3ª pessoa e fecho clássico com "Nestes termos, pede deferimento."',
    documentNotes: [{ documentId: doc1, note: 'Usar como modelo de petição inicial cível.' }],
  }, calls);

  const job = await enqueueDocumentStyleExtraction(env.context, [doc1, doc2], { generate });
  assert.equal(job.status, 'queued');
  assert.deepEqual(job.sourceDocumentIds, [doc1, doc2]);
  assert.equal(calls.length, 0);

  // First document becomes ready while the second is still processing: job stays queued.
  await env.markReady(doc1, 'EXCELENTÍSSIMO SENHOR DOUTOR JUIZ DE DIREITO. Petição inicial modelo.');
  assert.equal(await onVaultDocumentSettled(env.officeId, doc1, { generate }), 0);
  assert.equal((await getStyleExtractionJob(env.owner, job.id))?.status, 'queued');
  assert.equal(calls.length, 0);

  // Second document becomes ready: job runs with reconstructed session authority and completes.
  await env.markReady(doc2, 'DOS FATOS E DO DIREITO. Nestes termos, pede deferimento.');
  assert.equal(await onVaultDocumentSettled(env.officeId, doc2, { generate }), 1);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].task, 'extraction.writing_style');
  assert.match(calls[0].prompt, /peticao-1\.docx/);
  assert.match(calls[0].prompt, /peticao-2\.docx/);

  const done = await getStyleExtractionJob(env.owner, job.id);
  assert.equal(done?.status, 'completed');
  assert.ok(done?.resultInstructionId);
  assert.equal(done?.errorMessage, null);

  const instruction = await testDb.prepare(
    "SELECT id, title, origin, review_status FROM agent_instruction WHERE office_id = ? AND user_id = ? AND origin = 'extracted_docs'",
  ).get<{ id: string; title: string; origin: string; review_status: string }>(env.officeId, env.userId);
  assert.equal(instruction?.id, done?.resultInstructionId);
  assert.equal(instruction?.title, 'Guia de estilo de peças e minutas');
  assert.equal(instruction?.review_status, 'pending_review');

  const noteRow = await testDb.prepare(
    'SELECT note FROM agent_knowledge WHERE office_id = ? AND user_id = ? AND document_id = ?',
  ).get<{ note: string }>(env.officeId, env.userId, doc1);
  assert.equal(noteRow?.note, 'Usar como modelo de petição inicial cível.');
});

test('style extraction extracts from ready documents when another source document failed', async () => {
  const env = await setupOffice();
  const doc1 = await env.insertDoc('modelo-ok.docx', 'queued');
  const doc2 = await env.insertDoc('modelo-corrompido.pdf', 'queued');

  const calls: GeneratedCall[] = [];
  const generate = fakeGenerator({
    summary: 'Redação direta em 1ª pessoa do plural, tópicos numerados em algarismos romanos e citações curtas de súmulas.',
    documentNotes: [],
  }, calls);

  const job = await enqueueDocumentStyleExtraction(env.context, [doc1, doc2], { generate });
  await env.markReady(doc1, 'I - DOS FATOS. Requeremos a procedência integral do pedido.');
  assert.equal(await onVaultDocumentSettled(env.officeId, doc1, { generate }), 0);

  await env.markFailed(doc2);
  assert.equal(await onVaultDocumentSettled(env.officeId, doc2, { generate }), 1);

  assert.equal(calls.length, 1);
  assert.match(calls[0].prompt, /modelo-ok\.docx/);
  assert.doesNotMatch(calls[0].prompt, /modelo-corrompido\.pdf/);

  const done = await getStyleExtractionJob(env.owner, job.id);
  assert.equal(done?.status, 'completed');
  assert.ok(done?.resultInstructionId);
});

test('style extraction marks the job failed with a clear message when all documents fail', async () => {
  const env = await setupOffice();
  const doc1 = await env.insertDoc('falha-1.pdf', 'queued');
  const doc2 = await env.insertDoc('falha-2.pdf', 'queued');

  const calls: GeneratedCall[] = [];
  const generate = fakeGenerator({
    summary: 'Nunca deve ser chamado quando todos os documentos falham.',
    documentNotes: [],
  }, calls);

  const job = await enqueueDocumentStyleExtraction(env.context, [doc1, doc2], { generate });
  await env.markFailed(doc1);
  assert.equal(await onVaultDocumentSettled(env.officeId, doc1, { generate }), 0);

  await env.markFailed(doc2);
  assert.equal(await onVaultDocumentSettled(env.officeId, doc2, { generate }), 1);

  assert.equal(calls.length, 0);
  const failed = await getStyleExtractionJob(env.owner, job.id);
  assert.equal(failed?.status, 'failed');
  assert.match(failed?.errorMessage ?? '', /falharam no processamento do Cofre/i);
});

test('concurrent document settlements never execute the same style job twice', async () => {
  const env = await setupOffice();
  const doc1 = await env.insertDoc('concorrente-1.docx', 'queued');
  const doc2 = await env.insertDoc('concorrente-2.docx', 'queued');

  const calls: GeneratedCall[] = [];
  const gate = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const generate = fakeGenerator({
    summary: 'Estilo técnico e enxuto, com pedidos enumerados em alíneas e cabeçalho institucional padrão.',
    documentNotes: [],
  }, calls, async () => {
    started.resolve();
    await gate.promise;
  });

  const job = await enqueueDocumentStyleExtraction(env.context, [doc1, doc2], { generate });
  await env.markReady(doc1, 'Texto modelo 1 para teste de concorrência.');
  await env.markReady(doc2, 'Texto modelo 2 para teste de concorrência.');

  const both = Promise.all([
    onVaultDocumentSettled(env.officeId, doc1, { generate }),
    onVaultDocumentSettled(env.officeId, doc2, { generate }),
  ]);
  await started.promise;
  gate.resolve();
  const [firstCount, secondCount] = await both;

  assert.equal(firstCount + secondCount, 1);
  assert.equal(calls.length, 1);
  assert.equal((await getStyleExtractionJob(env.owner, job.id))?.status, 'completed');
});

test('stuck running jobs are retried once and marked failed if stuck again', async () => {
  const env = await setupOffice();
  const doc = await env.insertDoc('recuperacao.docx', 'ready', 'Modelo de contrato com cláusulas numeradas em ordem crescente.');

  const calls: GeneratedCall[] = [];
  const generate = fakeGenerator({
    summary: 'Contratos estruturados em cláusulas numeradas, definição prévia das partes e foro de eleição ao final.',
    documentNotes: [],
  }, calls);

  // First stuck attempt (attempts = 1): recovered to queued and completed on retry.
  const firstId = randomUUID();
  await testDb.prepare(`
    INSERT INTO office_style_extraction_job (id, office_id, user_id, session_id, source_kind, source_document_ids, status, attempts, updated_at)
    VALUES (?, ?, ?, ?, 'documents', ?::jsonb, 'running', 1, CURRENT_TIMESTAMP - INTERVAL '15 minutes')
  `).run(firstId, env.officeId, env.userId, env.sessionId, JSON.stringify([doc]));

  assert.equal(await processNextReadyStyleJob({ generate }), true);
  assert.equal(calls.length, 1);
  assert.equal((await getStyleExtractionJob(env.owner, firstId))?.status, 'completed');

  // Second stuck attempt (attempts = 2): marked failed instead of retrying forever.
  const secondId = randomUUID();
  await testDb.prepare(`
    INSERT INTO office_style_extraction_job (id, office_id, user_id, session_id, source_kind, source_document_ids, status, attempts, updated_at)
    VALUES (?, ?, ?, ?, 'documents', ?::jsonb, 'running', 2, CURRENT_TIMESTAMP - INTERVAL '15 minutes')
  `).run(secondId, env.officeId, env.userId, env.sessionId, JSON.stringify([doc]));

  const jobs = await listStyleExtractionJobs(env.owner);
  const failed = jobs.find(item => item.id === secondId);
  assert.equal(failed?.status, 'failed');
  assert.match(failed?.errorMessage ?? '', /excedeu o tempo limite/i);
  assert.deepEqual(await recoverStuckStyleJobs({ officeId: env.officeId }), { requeued: 0, failed: 0 });
});

test('enqueue runs immediately when source documents are already ready', async () => {
  const env = await setupOffice();
  const doc = await env.insertDoc('pronto.docx', 'ready', 'EXCELENTÍSSIMO SENHOR JUIZ. Minuta já processada no Cofre.');

  const calls: GeneratedCall[] = [];
  const generate = fakeGenerator({
    summary: 'Linguagem objetiva, citações legais integradas ao parágrafo e requerimentos finais em lista.',
    documentNotes: [],
  }, calls);

  const bg = new BackgroundWork();
  const job = await withBackgroundWork(bg.keep, () => enqueueDocumentStyleExtraction(env.context, [doc], { generate }));
  await bg.settled();

  assert.equal(calls.length, 1);
  assert.equal((await getStyleExtractionJob(env.owner, job.id))?.status, 'completed');
});
