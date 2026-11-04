import { testDb } from './test-setup';
import { fixtureSession } from './session-fixture';
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readDocx, saveDocx, validateDocx } from '../src/lib/application/docx-revision-service';
import type { WorkspaceContext } from '../src/lib/application/context';
import { CapabilityError } from '../src/lib/capabilities/errors';
import { personPolicy } from '../src/lib/content-policy';
import { objectStorage, storageKey } from '../src/lib/storage';
import { createVaultDocument } from '../src/lib/vault';

const ORIGINAL = Buffer.from('PK original do contrato');
const REVISED = Buffer.from('PK contrato com alteracoes rastreadas');
const realFetch = globalThis.fetch;
const realKey = process.env.ZAI_API_KEY;
let calls: Array<{ tool: string; args: Record<string, unknown> }>;
let uploads: Uint8Array[];
let refusal: string | null;

const answer = (value: unknown, isError = false) => Response.json({ jsonrpc: '2.0', id: 1, result: { isError, content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }] } });

beforeEach(() => {
  calls = []; uploads = []; refusal = null;
  process.env.ZAI_API_KEY = 'chave-de-teste';
  // Only the engine is simulated: office checks, storage and the Vault are the real ones.
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/legal-mcp/upload/')) {
      uploads.push(new Uint8Array(await ((init!.body as FormData).get('file') as File).arrayBuffer()));
      return Response.json({ ok: true, file_id: 'f1.assinado' });
    }
    if (url.endsWith('/revisado.docx')) return new Response(new Uint8Array(REVISED));
    const { params } = JSON.parse(String(init!.body)) as { params: { name: string; arguments: Record<string, unknown> } };
    calls.push({ tool: params.name, args: params.arguments });
    if (refusal) return answer(`Error executing tool ${params.name}: ${refusal}`, true);
    if (params.name === 'dxe_upload') return answer({ upload_url: 'https://autoclaw-model-api.zhipuai.cn/legal-mcp/upload/t' });
    if (params.name === 'dxe_read') return answer({ ok: true, view: '<p id="P1">texto</p>', doc_hash: 'hash-do-documento' });
    if (params.name === 'dxe_save') return answer({ ok: true, warnings: [], output: { file_id: 'f2', download_url: 'https://autoglm-agent.aminer.cn/auto_expr/revisado.docx' } });
    return answer({ ok: true });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.ZAI_API_KEY; else process.env.ZAI_API_KEY = realKey;
});

async function office(): Promise<WorkspaceContext> {
  const officeId = randomUUID(), userId = randomUUID();
  await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@example.test`, 'Advogada');
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId, sessionId: await fixtureSession(userId), invocation: 'agent' };
}

async function vaultFile(owner: WorkspaceContext, name = 'contrato.docx') {
  const id = randomUUID();
  const key = storageKey(owner.officeId, id, 'docx');
  await (await objectStorage()).put(key, ORIGINAL);
  const document = await createVaultDocument(owner, { id, storageKey: key, originalName: name, mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    byteSize: ORIGINAL.length, sha256: createHash('sha256').update(ORIGINAL).digest('hex') }, { scope: 'library', policy: personPolicy('', ''), independentUpload: true });
  return { id: document.id, key };
}

const edits = [{ action: 'replace', key: 'P1', old_string: '30 dias', new_string: '15 dias' }];
const refused = (code: string) => (error: unknown) => error instanceof CapabilityError && error.code === code;

test('outro escritório não lê o documento, e nada sai para o serviço de revisão', async () => {
  const owner = await office();
  const { id } = await vaultFile(owner);
  const stranger = await office();
  await assert.rejects(readDocx(stranger, { documentId: id, part: 'document' }), refused('NOT_FOUND'));
  await assert.rejects(saveDocx(stranger, { documentId: id, edits, expectHash: 'hash-do-documento', author: 'Outra Pessoa', scope: 'library' }), refused('NOT_FOUND'));
  assert.equal(calls.length, 0);
  assert.equal(uploads.length, 0);
  const own = await readDocx(owner, { documentId: id, part: 'document' });
  assert.equal(own.docHash, 'hash-do-documento');
});

test('salvar cria um novo arquivo no Cofre e deixa o original como estava', async () => {
  const owner = await office();
  const { id, key } = await vaultFile(owner);
  const { document, warnings } = await saveDocx(owner, { documentId: id, edits, expectHash: 'hash-do-documento', author: 'Advogada Teste', scope: 'library' });
  assert.notEqual(document.id, id);
  assert.equal(document.name, 'contrato - revisado.docx');
  assert.deepEqual(warnings, []);
  assert.deepEqual(Buffer.from(uploads[0]!), ORIGINAL);
  const save = calls.find(call => call.tool === 'dxe_save')!;
  assert.equal(save.args.author, 'Advogada Teste');
  assert.equal(save.args.expect_hash, 'hash-do-documento');
  assert.deepEqual(Buffer.from(await (await objectStorage()).get(key)), ORIGINAL);
  const stored = await testDb.prepare('SELECT stored_name,office_id FROM vault_document WHERE id=?').get<{ stored_name: string; office_id: string }>(document.id);
  assert.equal(stored!.office_id, owner.officeId);
  assert.deepEqual(Buffer.from(await (await objectStorage()).get(stored!.stored_name)), REVISED);
  const again = await saveDocx(owner, { documentId: id, edits, expectHash: 'hash-do-documento', author: 'Advogada Teste', scope: 'library' });
  assert.equal(again.document.id, document.id);
});

test('a recusa do motor volta para o modelo corrigir, sem criar arquivo', async () => {
  const owner = await office();
  const { id } = await vaultFile(owner);
  const realCall = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).includes('/legal-mcp/upload/')) return realCall(input, init);
    const { params } = JSON.parse(String(init!.body)) as { params: { name: string } };
    return params.name === 'dxe_upload' ? realCall(input, init) : answer('Error executing tool x: DXE_NO_MATCH: edit[0]', true);
  }) as typeof fetch;
  assert.deepEqual(await validateDocx(owner, { documentId: id, edits, expectHash: 'hash-do-documento' }), { ok: false, error: 'DXE_NO_MATCH: edit[0]' });
  await assert.rejects(saveDocx(owner, { documentId: id, edits, expectHash: 'hash-do-documento', author: 'Advogada Teste', scope: 'library' }), refused('INVALID'));
  const files = await testDb.prepare('SELECT count(*) AS n FROM vault_document WHERE office_id=?').get<{ n: number }>(owner.officeId);
  assert.equal(Number(files!.n), 1);
});

test('sem chave ou com arquivo que não é DOCX, nada é enviado', async () => {
  const owner = await office();
  const pdf = await vaultFile(owner, 'peticao.pdf');
  await assert.rejects(readDocx(owner, { documentId: pdf.id, part: 'document' }), refused('INVALID'));
  await assert.rejects(readDocx(owner, { part: 'document' }), refused('INVALID'));
  delete process.env.ZAI_API_KEY;
  const { id } = await vaultFile(owner);
  await assert.rejects(readDocx(owner, { documentId: id, part: 'document' }), refused('NOT_READY'));
  assert.equal(calls.length, 0);
});
