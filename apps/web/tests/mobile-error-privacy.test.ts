import assert from 'node:assert/strict';
import test from 'node:test';
import { SERVER_TEXT, scrubBreadcrumb, scrubEvent, telemetryUrl } from '@k5/contracts/mobile-error-privacy';

// The site and the app resolve different patch versions of the SDK's types, so the report's type comes from the filter.
type Report = Parameters<typeof scrubEvent>[0];

const CASE_ID = '3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c';

/** An error report as the SDK hands it to the filter, carrying everything a phone could leak. */
function report(): Report {
  return {
    type: undefined,
    event_id: 'e1',
    platform: 'javascript',
    release: 'software.lume.app@0.1.0+7',
    environment: 'production',
    message: 'Cliente Maria Silva não encontrado',
    transaction: `/casos/${CASE_ID}`,
    server_name: 'iPhone de Maria',
    user: { id: 'u1', email: 'maria@exemplo.test', ip_address: '{{auto}}' },
    extra: { conversation: 'texto sigiloso' },
    request: { url: `https://lume.software/api/cases/${CASE_ID}?x=1`, headers: { cookie: 'session=abc' } },
    tags: { hermes: 'true' },
    sdk: { name: 'sentry.javascript.react-native', version: '8.28.0', settings: { infer_ip: 'auto' } },
    contexts: {
      device: { name: 'iPhone de Maria', model: 'iPhone17,3', family: 'iPhone', id: 'device-id', timezone: 'America/Sao_Paulo', simulator: false },
      os: { name: 'iOS', version: '26.1', kernel_version: 'Darwin' },
      app: { app_version: '0.1.0', app_build: '7', app_identifier: 'software.lume.app', device_app_hash: 'hash', in_foreground: true },
      react_native_context: { js_engine: 'hermes', fabric: true },
      trace: { trace_id: 't', span_id: 's', data: { 'http.url': 'https://lume.software/x?token=1' } },
      expo_constants: { extra: { anything: true } },
    },
    breadcrumbs: [
      { category: 'console', message: 'cliente Maria Silva' },
      { category: 'touch', message: 'Enviar para Maria' },
      { category: 'xhr', type: 'http', data: { url: `https://lume.software/api/clients/${CASE_ID}?cpf=12345678900`, method: 'GET', status_code: 404, body: 'texto sigiloso' } },
    ],
    exception: {
      values: [{
        type: 'Error',
        value: 'Cliente Maria Silva não encontrado',
        mechanism: { type: 'onunhandledrejection', handled: true },
        stacktrace: { frames: [{ filename: 'app:///index.android.bundle', function: 'load', lineno: 10, colno: 2, in_app: true, vars: { name: 'Maria' }, pre_context: ['a'], context_line: 'b', post_context: ['c'] }] },
      }],
    },
  };
}

test('a URL keeps its route and loses the query and every record id', () => {
  assert.equal(telemetryUrl(`https://lume.software/api/cases/${CASE_ID}/documents?search=Maria+Silva#x`), 'https://lume.software/api/cases/[id]/documents');
  assert.equal(telemetryUrl('/api/judicial/oab/123456/SP'), '/api/judicial/oab/[id]/[id]');
  assert.equal(telemetryUrl('/api/clients/maria@exemplo.test'), '/api/clients/[id]');
  assert.equal(telemetryUrl('http://localhost:64679/api/mobile/version'), 'http://localhost:64679/api/mobile/version');
  assert.equal(telemetryUrl('lume://notificacao/abc-123'), 'lume://notificacao/[id]');
  assert.equal(telemetryUrl('https://user:secret@host.test/api/x'), '[url]');
});

test('only requests and app lifecycle leave a trail, without text, bodies or ids', () => {
  assert.equal(scrubBreadcrumb({ category: 'console', message: 'cliente Maria Silva' }), null);
  assert.equal(scrubBreadcrumb({ category: 'touch', message: 'Enviar' }), null);
  assert.equal(scrubBreadcrumb({ message: 'no category' }), null);
  assert.deepEqual(
    scrubBreadcrumb({ category: 'fetch', type: 'http', timestamp: 1, level: 'info', message: 'Maria', data: { url: `https://lume.software/api/chat/${CASE_ID}?q=segredo`, method: 'POST', status_code: 500, body: 'texto da conversa' } }),
    { category: 'fetch', type: 'http', timestamp: 1, level: 'info', data: { url: 'https://lume.software/api/chat/[id]', method: 'POST', status_code: 500 } },
  );
  assert.deepEqual(
    scrubBreadcrumb({ category: 'app.lifecycle', timestamp: 2, level: 'info', data: { state: 'background', secret: 'x' } }),
    { category: 'app.lifecycle', type: undefined, timestamp: 2, level: 'info', data: { state: 'background' } },
  );
});

test('a report leaves without the person, the request, extra data or the device name', () => {
  const sent = scrubEvent(report(), { serverText: false });
  assert.equal('user' in sent || 'extra' in sent || 'request' in sent || 'server_name' in sent, false);
  assert.equal(sent.sdk?.settings?.infer_ip, 'never');
  assert.equal(sent.sdk?.version, '8.28.0');
  assert.equal(sent.transaction, '/casos/[id]');
  assert.deepEqual(sent.contexts, {
    device: { family: 'iPhone', model: 'iPhone17,3', simulator: false },
    os: { name: 'iOS', version: '26.1' },
    app: { app_version: '0.1.0', app_build: '7', app_identifier: 'software.lume.app', in_foreground: true },
    react_native_context: { js_engine: 'hermes', fabric: true },
    trace: { trace_id: 't', span_id: 's' },
  });
  assert.deepEqual(sent.breadcrumbs?.map(breadcrumb => breadcrumb.data), [{ url: 'https://lume.software/api/clients/[id]', method: 'GET', status_code: 404 }]);
  assert.deepEqual(sent.exception?.values?.[0].stacktrace?.frames, [{ filename: 'app:///index.android.bundle', function: 'load', lineno: 10, colno: 2, in_app: true }]);
  assert.equal(sent.release, 'software.lume.app@0.1.0+7');
  assert.deepEqual(sent.tags, { hermes: 'true' });
});

test('an ordinary error keeps its message; one written by the server is replaced', () => {
  assert.equal(scrubEvent(report(), { serverText: false }).exception?.values?.[0].value, 'Cliente Maria Silva não encontrado');
  const sent = scrubEvent(report(), { serverText: true });
  assert.equal(sent.exception?.values?.[0].value, SERVER_TEXT);
  assert.equal(sent.message, SERVER_TEXT);
  assert.deepEqual(sent.exception?.values?.[0].mechanism, { type: 'onunhandledrejection', handled: true });
});

test('nothing that names a person, a record or a device is left anywhere in a server-text report', () => {
  const sent = JSON.stringify(scrubEvent(report(), { serverText: true }));
  for (const leak of ['Maria', 'maria@', CASE_ID, 'cookie', 'sigiloso', 'cpf', '12345678900', 'device-id', 'Sao_Paulo', 'token=']) {
    assert.equal(sent.includes(leak), false, `"${leak}" must not leave the phone`);
  }
});

test('a report with almost nothing in it still gets the no-IP marker', () => {
  assert.deepEqual(scrubEvent({ type: undefined, event_id: 'e2' }, { serverText: false }),
    { type: undefined, event_id: 'e2', sdk: { settings: { infer_ip: 'never' } }, breadcrumbs: [], contexts: {} });
});
