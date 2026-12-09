
import './server-only-fixture';
import test from 'node:test';
import assert from 'node:assert/strict';
import { BRAZILIAN_COURT_DOMAINS, EXA_JURISPRUDENCE_DOMAINS, exaSearch, exaWebSearchTool, webSearchFor } from '../src/lib/agent-web-search';
import { beforeSendSpan } from '../src/lib/observability/privacy';

test('web search: provider search for OpenAI and Anthropic biased to BR, Exa for the others when configured', async () => {
  const previous = process.env.EXA_API_KEY;
  try {
    Reflect.deleteProperty(process.env, 'EXA_API_KEY');
    const openaiSearch = webSearchFor('openai').web_search as { type?: string; id?: string; args?: Record<string, unknown> };
    assert.equal(openaiSearch.type, 'provider');
    assert.equal(openaiSearch.id, 'openai.web_search');
    assert.deepEqual(openaiSearch.args, { userLocation: { type: 'approximate', country: 'BR' } });

    const anthropicSearch = webSearchFor('anthropic').web_search as { type?: string; id?: string; args?: Record<string, unknown> };
    assert.equal(anthropicSearch.type, 'provider');
    assert.equal(anthropicSearch.id, 'anthropic.web_search_20250305');
    assert.deepEqual(anthropicSearch.args, { userLocation: { type: 'approximate', country: 'BR' } });

    assert.deepEqual(webSearchFor('google'), {});
    process.env.EXA_API_KEY = 'exa-test-key';
    const tool = webSearchFor('google').web_search as { id?: string };
    assert.equal(tool.id, 'web_search');
    assert.notEqual(webSearchFor('anthropic').web_search, tool, 'native search keeps priority');
  } finally {
    if (previous === undefined) Reflect.deleteProperty(process.env, 'EXA_API_KEY'); else process.env.EXA_API_KEY = previous;
  }
});

test('Exa search sends only the query with BR userLocation by default and keeps http(s) pages', async () => {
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
  assert.deepEqual(JSON.parse(String(sent?.init.body)), {
    query: 'correção monetária lei 14.905',
    type: 'auto',
    numResults: 6,
    userLocation: 'BR',
    contents: { text: { maxCharacters: 2500 } },
  });
  assert.deepEqual(pages, [
    { title: 'Lei 14.905/2024', url: 'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2024/lei/l14905.htm', publishedDate: '2024-06-28', text: 'Altera o Código Civil.' },
    { title: 'https://example.test/sem-titulo', url: 'https://example.test/sem-titulo', publishedDate: null, text: '' },
  ]);
  const failing = (async () => new Response('quota: correção monetária', { status: 429 })) as unknown as typeof fetch;
  await assert.rejects(exaSearch('consulta', { apiKey: 'k', fetch: failing }), (error: Error) => !error.message.includes('correção'));
});

test('Exa search restricts includeDomains to official Brazilian courts in jurisprudencia mode', async () => {
  const bodies: Record<string, unknown>[] = [];
  const fakeFetch = (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return Response.json({ results: [
      { title: 'REsp 1.234.567', url: 'https://scon.stj.jus.br/SCON/pesquisar.jsp', publishedDate: '2025-02-10', text: 'Ementa.' },
    ] });
  }) as unknown as typeof fetch;

  await exaSearch('dano moral atraso voo', { apiKey: 'exa-test-key', foco: 'geral', fetch: fakeFetch });
  await exaSearch('dano moral atraso voo', { apiKey: 'exa-test-key', foco: 'jurisprudencia', fetch: fakeFetch });

  assert.equal('includeDomains' in bodies[0], false);
  assert.equal(bodies[0].userLocation, 'BR');

  assert.equal(bodies[1].userLocation, 'BR');
  assert.deepEqual(bodies[1].includeDomains, EXA_JURISPRUDENCE_DOMAINS);
  assert.ok(EXA_JURISPRUDENCE_DOMAINS.length <= 1200, 'stays within Exa includeDomains limit');
  for (const court of ['stf.jus.br', 'stj.jus.br', 'tst.jus.br', 'tse.jus.br', 'stm.jus.br', 'cjf.jus.br', 'cnj.jus.br', 'trf3.jus.br', 'trt2.jus.br', 'tjsp.jus.br', 'tjdft.jus.br']) {
    assert.ok((BRAZILIAN_COURT_DOMAINS as readonly string[]).includes(court), `missing ${court}`);
    assert.ok(EXA_JURISPRUDENCE_DOMAINS.includes(court), `missing apex ${court}`);
    assert.ok(EXA_JURISPRUDENCE_DOMAINS.includes(`*.${court}`), `missing wildcard *.${court}`);
  }

  // Mastra types the schema as a Standard Schema; at runtime it is the zod object the tool was given.
  const schema = exaWebSearchTool('exa-test-key').inputSchema as unknown as { parse(value: unknown): unknown };
  assert.deepEqual(schema.parse({ query: 'dano moral' }), { query: 'dano moral', foco: 'geral' });
  assert.deepEqual(schema.parse({ query: 'dano moral', foco: 'jurisprudencia' }), { query: 'dano moral', foco: 'jurisprudencia' });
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
