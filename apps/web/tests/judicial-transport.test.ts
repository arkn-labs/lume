import assert from 'node:assert/strict';
import https from 'node:https';
import { PassThrough, Readable } from 'node:stream';
import test from 'node:test';
import { installationRefSchema } from '../src/lib/judicial/contracts';
import { ConnectorError } from '../src/lib/judicial/contracts';
import { fixtureKey, fixtureTransport, liveTransport } from '../src/lib/judicial/connectors/transport';

test('judicial transport sends a JSON content type so the source applies the thematic query', async t => {
  let receivedBody = '';
  t.mock.method(https, 'request', (options: https.RequestOptions) => {
    const request = new PassThrough();
    request.on('data', chunk => { receivedBody += chunk.toString(); });
    request.on('finish', () => {
      const headers = options.headers as Record<string, string>;
      // Emulate a source that ignores an undeclared JSON body and returns its default feed.
      const query = headers['content-type']?.includes('application/json')
        ? JSON.parse(receivedBody).query : null;
      const response = Object.assign(Readable.from([Buffer.from(JSON.stringify({ query }))]), {
        statusCode: 200, headers: { 'content-type': 'application/json' },
      });
      request.emit('response', response);
    });
    return request;
  });
  const installation = installationRefSchema.parse({
    id:'transport-test',kind:'jurisprudence_api',courtCode:'TJDFT',courtName:'TJDFT',
    degree:'second',system:'proprietary',purpose:'jurisprudence',authKind:'none',
    discoveryStatus:'pilot',baseUrl:'https://8.8.8.8/',allowedHosts:['8.8.8.8'],
    enabled:true,liveTransportEnabled:true,
    contractVersion:null,rateLimitPerMinute:5,dailyRequestBudget:100,coverage:{from:null,to:null},
    permissions:{query:'permitido',cache:'permitido',documents:'permitido',redistribution:'permitido',ai:'nao_esclarecido'},
  });
  const body = { query: 'guarda de criança por avós', pagina: 0, tamanho: 20 };
  const response = await liveTransport.request(installation, '/api/v1/pesquisa', { method:'POST', body });
  assert.deepEqual(JSON.parse(receivedBody), body);
  assert.equal(JSON.parse(response.body).query, body.query);
});

function soapInstallation(baseUrl: string) {
  return installationRefSchema.parse({
    id:'transport-soap',kind:'mni',courtCode:'TJXX',courtName:'TJXX',
    degree:'first',system:'pje',purpose:'case_tracking',authKind:'none',
    discoveryStatus:'pilot',baseUrl,allowedHosts:['8.8.8.8'],
    enabled:true,liveTransportEnabled:true,
    contractVersion:null,rateLimitPerMinute:5,dailyRequestBudget:100,coverage:{from:null,to:null},
    permissions:{query:'permitido',cache:'permitido',documents:'nao_esclarecido',redistribution:'nao_esclarecido',ai:'nao_esclarecido'},
  });
}

test('judicial transport sends a raw body with the caller content type to the base address itself', async t => {
  const seen: Array<{ path: string; headers: Record<string, string>; body: string }> = [];
  const xop = 'multipart/related; type="application/xop+xml"; boundary="uuid:t"; start="<root>"';
  const answer = '\r\n--uuid:t\r\nContent-ID: <root>\r\n\r\n<ok/>\r\n--uuid:t--';
  t.mock.method(https, 'request', (options: https.RequestOptions) => {
    const request = new PassThrough();
    let body = '';
    request.on('data', chunk => { body += chunk.toString(); });
    request.on('finish', () => {
      seen.push({ path: String(options.path), headers: options.headers as Record<string, string>, body });
      request.emit('response', Object.assign(Readable.from([Buffer.from(answer)]), {
        statusCode: 200, headers: { 'content-type': xop },
      }));
    });
    return request;
  });
  const envelope = '<?xml version="1.0" encoding="UTF-8"?>\n<e>"ação" & co</e>';
  const init = { method: 'POST' as const, body: envelope, contentType: 'text/xml; charset=UTF-8', headers: { SOAPAction: '"urn:op"' }, operationKey: 'op:1' };

  const response = await liveTransport.request(soapInstallation('https://8.8.8.8/1g/servico-intercomunicacao-2.2.2'), '', init);
  assert.equal(seen[0].path, '/1g/servico-intercomunicacao-2.2.2', 'an empty path adds no trailing slash');
  assert.equal(seen[0].body, envelope, 'the string goes out as written, not JSON-encoded');
  assert.equal(seen[0].headers['content-type'], 'text/xml; charset=UTF-8');
  assert.equal(seen[0].headers.SOAPAction, '"urn:op"');
  assert.ok(!JSON.stringify(seen[0]).includes('op:1'), 'the fixture discriminator never reaches the source');
  // multipart/related is an accepted answer, handed over untouched for the connector to unpack.
  assert.equal(response.contentType, xop);
  assert.equal(response.body, answer);
  assert.equal(response.url, 'https://8.8.8.8/1g/servico-intercomunicacao-2.2.2');

  // A base that was registered with a trailing slash keeps it; nothing is rewritten.
  await liveTransport.request(soapInstallation('https://8.8.8.8/svc/'), '', init);
  assert.equal(seen[1].path, '/svc/');

  // Without a declared content type a string is still JSON, as it always was.
  await liveTransport.request(soapInstallation('https://8.8.8.8/svc'), 'x', { method: 'POST', body: 'texto' });
  assert.equal(seen[2].path, '/svc/x');
  assert.equal(seen[2].body, '"texto"');
  assert.equal(seen[2].headers['content-type'], 'application/json; charset=utf-8');

  await assert.rejects(
    liveTransport.request(soapInstallation('https://8.8.8.8/svc'), '', { method: 'POST', body: { a: 1 }, contentType: 'text/xml' }),
    (error: unknown) => error instanceof ConnectorError && error.code === 'unsupported',
  );
  assert.equal(seen.length, 3, 'a declared content type with a non-string body never leaves');
});

test('fixture transport tells SOAP operations on one path apart, and old keys are unchanged', async () => {
  // Byte-identical to the keys existing fixtures were recorded with.
  assert.equal(fixtureKey('inst', 'GET', 'api/v1/comunicacao'), 'inst|GET|api/v1/comunicacao');
  assert.equal(fixtureKey('inst', 'GET', 'api/v1/comunicacao', { pagina: 1, b: undefined, a: 'x' }), 'inst|GET|api/v1/comunicacao?a=x&pagina=1');
  assert.equal(fixtureKey('inst', 'POST', '', undefined, 'consultarProcesso:1'), 'inst|POST|#consultarProcesso:1');
  assert.equal(fixtureKey('inst', 'POST', 'p', { a: 1 }, 'op'), 'inst|POST|p?a=1#op');

  const installation = soapInstallation('https://8.8.8.8/svc');
  const transport = fixtureTransport(new Map([
    [fixtureKey(installation.id, 'POST', '', undefined, 'consultarProcesso:1'), { contentType: 'text/xml', body: '<um/>' }],
    [fixtureKey(installation.id, 'POST', '', undefined, 'consultarProcesso:2'), { contentType: 'text/xml', body: '<dois/>' }],
    [fixtureKey(installation.id, 'GET', 'legado', { pagina: 1 }), { body: '{}' }],
  ]));
  assert.equal((await transport.request(installation, '', { method: 'POST', body: 'a', contentType: 'text/xml', operationKey: 'consultarProcesso:1' })).body, '<um/>');
  assert.equal((await transport.request(installation, '', { method: 'POST', body: 'b', contentType: 'text/xml', operationKey: 'consultarProcesso:2' })).body, '<dois/>');
  assert.equal((await transport.request(installation, 'legado', { query: { pagina: 1 } })).body, '{}');
  // A request without the discriminator does not fall back to a keyed fixture, nor the reverse.
  await assert.rejects(transport.request(installation, '', { method: 'POST', body: 'a', contentType: 'text/xml' }),
    (error: unknown) => error instanceof ConnectorError && error.code === 'not_found_in_source');
  await assert.rejects(transport.request(installation, 'legado', { query: { pagina: 1 }, operationKey: 'x' }),
    (error: unknown) => error instanceof ConnectorError && error.code === 'not_found_in_source');
});
