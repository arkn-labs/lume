
import './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { exaSearch, webSearchFor } from '../src/lib/agent-web-search';
import { beforeSendSpan } from '../src/lib/observability/privacy';

test('web search: provider search for OpenAI and Anthropic, Exa for the others when configured', async () => {
  const previous = process.env.EXA_API_KEY;
  try {
    Reflect.deleteProperty(process.env, 'EXA_API_KEY');
    assert.ok(webSearchFor('openai').web_search);
    assert.deepEqual(webSearchFor('google'), {});
    process.env.EXA_API_KEY = 'exa-test-key';
    const tool = webSearchFor('google').web_search as { id?: string };
    assert.equal(tool.id, 'web_search');
    assert.notEqual(webSearchFor('anthropic').web_search, tool, 'native search keeps priority');
  } finally {
    if (previous === undefined) Reflect.deleteProperty(process.env, 'EXA_API_KEY'); else process.env.EXA_API_KEY = previous;
  }
});

test('Exa search sends only the query and keeps http(s) pages', async () => {
  let sent: { url: string; init: RequestInit } | undefined;
  const fakeFetch = (async (url: string, init: RequestInit) => {
    sent = { url, init };
    return Response.json({ results: [
      { title: 'Lei 14.905/2024', url: 'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2024/lei/l14905.htm', publishedDate: '2024-06-28', text: 'Altera o Código Civil.' },
      { title: null, url: 'javascript:alert(1)', text: 'x' },
      { url: 'https://example.test/sem-titulo' },
    ] });
  }) as unknown as typeof fetch;
  const pages = await exaSearch('correção monetária lei 14.905', { apiKey: 'exa-test-key', fetch: fakeFetch });
  assert.equal(sent?.url, 'https://api.exa.ai/search');
  assert.equal((sent?.init.headers as Record<string, string>)['x-api-key'], 'exa-test-key');
  assert.deepEqual(JSON.parse(String(sent?.init.body)), { query: 'correção monetária lei 14.905', type: 'auto', numResults: 6, contents: { text: { maxCharacters: 2500 } } });
  assert.deepEqual(pages, [
    { title: 'Lei 14.905/2024', url: 'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2024/lei/l14905.htm', publishedDate: '2024-06-28', text: 'Altera o Código Civil.' },
    { title: 'https://example.test/sem-titulo', url: 'https://example.test/sem-titulo', publishedDate: null, text: '' },
  ]);
  const failing = (async () => new Response('quota: correção monetária', { status: 429 })) as unknown as typeof fetch;
  await assert.rejects(exaSearch('consulta', { apiKey: 'k', fetch: failing }), (error: Error) => !error.message.includes('correção'));
});

test('agent spans keep tool names and counts, never content', () => {
  const span = beforeSendSpan({
    span_id: '1', trace_id: '2', start_timestamp: 0, op: 'gen_ai.execute_tool', description: 'execute_tool k5_docs_read',
    data: {
      'gen_ai.tool.name': 'k5_docs_read', 'gen_ai.agent.name': 'Lume', 'lume.task': 'chat', 'lume.outcome': 'completed',
      'lume.tool_calls': 3, 'gen_ai.usage.input_tokens': 120, 'gen_ai.prompt': 'segredo do cliente', 'lume.query': 'segredo',
    },
  } as never);
  assert.deepEqual(span.data, {
    'gen_ai.tool.name': 'k5_docs_read', 'gen_ai.agent.name': 'Lume', 'lume.task': 'chat', 'lume.outcome': 'completed',
    'lume.tool_calls': 3, 'gen_ai.usage.input_tokens': 120,
  });
});
