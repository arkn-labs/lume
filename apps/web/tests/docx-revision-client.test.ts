import './server-only-fixture';
import assert from 'node:assert/strict';
import test from 'node:test';
import { callDxe, downloadFromDxe, DxeToolError, uploadToDxe } from '../src/lib/docx-revision/dxe-client';

const rpc = (result: unknown) => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), { headers: { 'content-type': 'application/json' } });
const text = (value: unknown, isError = false) => rpc({ isError, content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }] });
const noDelay = async () => undefined;

test('repete quando o z.ai responde limite de uso com 500 e entende resposta em SSE', async () => {
  let calls = 0;
  const fetcher = (async () => {
    calls += 1;
    if (calls < 3) return new Response('rate limited', { status: 500 });
    return new Response(`event: message\ndata: ${JSON.stringify({ result: { content: [{ text: '{"doc_hash":"abc"}' }] } })}\n\n`);
  }) as typeof fetch;
  assert.deepEqual(await callDxe('dxe_read', {}, { apiKey: 'k', fetcher, delay: noDelay }), { doc_hash: 'abc' });
  assert.equal(calls, 3);
});

test('desiste depois das tentativas, sem expor a resposta do serviço', async () => {
  let calls = 0;
  const fetcher = (async () => { calls += 1; return new Response('segredo interno', { status: 500 }); }) as typeof fetch;
  await assert.rejects(callDxe('dxe_read', {}, { apiKey: 'k', fetcher, delay: noDelay }), (error: Error) => !error.message.includes('segredo'));
  assert.equal(calls, 4);
});

test('a recusa do motor volta como erro legível, sem repetir', async () => {
  let calls = 0;
  const fetcher = (async () => { calls += 1; return text('Error executing tool dxe_validate: DXE_NO_MATCH: edit[0]', true); }) as typeof fetch;
  await assert.rejects(callDxe('dxe_validate', {}, { apiKey: 'k', fetcher }), (error: Error) => error instanceof DxeToolError && error.message === 'DXE_NO_MATCH: edit[0]');
  assert.equal(calls, 1);
});

test('envia com a chave só na chamada MCP e sem o nome real do arquivo', async () => {
  const seen: Array<{ auth: string | null; body: BodyInit | null | undefined }> = [];
  const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
    seen.push({ auth: new Headers(init?.headers).get('authorization'), body: init?.body });
    return seen.length === 1 ? text({ upload_url: 'https://autoclaw-model-api.zhipuai.cn/legal-mcp/upload/t' }) : Response.json({ ok: true, file_id: 'f1' });
  }) as typeof fetch;
  assert.equal(await uploadToDxe(new Uint8Array([1, 2]), { apiKey: 'chave', fetcher }), 'f1');
  assert.equal(seen[0]!.auth, 'Bearer chave');
  assert.equal(seen[1]!.auth, null);
  assert.equal(((seen[1]!.body as FormData).get('file') as File).name, 'documento.docx');
});

test('recusa endereço de arquivo fora dos hosts conhecidos, sem buscá-lo', async () => {
  let fetched = false;
  const fetcher = (async () => { fetched = true; return new Response('PK'); }) as typeof fetch;
  await assert.rejects(downloadFromDxe({ download_url: 'https://evil.example/x.docx' }, { apiKey: 'k', fetcher }));
  await assert.rejects(downloadFromDxe({ download_url: 'http://autoglm-agent.aminer.cn/x.docx' }, { apiKey: 'k', fetcher }));
  await assert.rejects(downloadFromDxe({ download_url: 'https://aminer.cn.evil.example/x.docx' }, { apiKey: 'k', fetcher }));
  assert.equal(fetched, false);
});

test('página de erro no download nunca vira documento', async () => {
  const fetcher = (async () => new Response('<html>erro</html>')) as typeof fetch;
  await assert.rejects(downloadFromDxe({ download_url: 'https://autoglm-agent.aminer.cn/x.docx' }, { apiKey: 'k', fetcher }));
  const good = (async () => new Response(new Uint8Array([0x50, 0x4b, 3, 4]))) as typeof fetch;
  assert.equal((await downloadFromDxe({ download_url: 'https://autoglm-agent.aminer.cn/x.docx' }, { apiKey: 'k', fetcher: good })).length, 4);
});
