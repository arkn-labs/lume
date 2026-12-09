import './server-only-fixture';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { addBreadcrumb, captureEvent, captureException, startSpan } from '@sentry/core';
import { telemetryUrl } from '../src/lib/observability/privacy';
import { withSignPagePrivacy } from '../src/lib/security-headers';
import { buildPreviewConfig, type PreviewProfile } from '../scripts/preview-config';
import { recordConsole, recordTelemetry } from './support/telemetry-recorder';

/*
 * Front B3b: signing links carry their token in the fragment (/sign#token) and download links in
 * the query (?token=). Neither may reach telemetry: Sentry keeps only origin and path, the /sign
 * page is private, and Workers Logs redact query strings in production and in previews.
 */

const token = () => randomBytes(32).toString('base64url');
const code = '482913';

test('telemetry URLs keep the path of the signing and download links, never the token', () => {
  const sign = token();
  const download = token();
  const cases: [string, string][] = [
    [`https://justisia.com.br/sign#${sign}`, 'https://justisia.com.br/sign'],
    [`/sign#${sign}`, '/sign'],
    [`/sign/?ref=email#${sign}`, '/sign/'],
    [`https://justisia.com.br/api/sign/download/signed?token=${download}`, 'https://justisia.com.br/api/sign/download/signed'],
    [`/api/sign/download/recipient-certificate?token=${download}&x=1`, '/api/sign/download/recipient-certificate'],
    [`/api/sign/public/code/verify?code=${code}`, '/api/sign/public/code/verify'],
  ];
  for (const [input, expected] of cases) assert.equal(telemetryUrl(input), expected, input);
});

test('events, breadcrumbs and spans sent through the production options carry no token or code', async () => {
  const telemetry = await recordTelemetry();
  const logged = recordConsole();
  try {
    const sign = token();
    const download = token();
    addBreadcrumb({ category: 'fetch', type: 'http', data: { url: `https://justisia.com.br/api/sign/download/signed?token=${download}`, method: 'GET', status_code: 200 } });
    addBreadcrumb({ category: 'navigation', data: { from: `/sign#${sign}`, to: `/verify?token=${download}` } });
    addBreadcrumb({ category: 'console', message: `código ${code} para ${sign}` });
    captureEvent({
      message: 'Falha de teste',
      transaction: `GET /api/sign/download/signed?token=${download}`,
      request: { method: 'GET', url: `https://justisia.com.br/api/sign/download/signed?token=${download}`,
        headers: { 'x-signum-sign-token': sign, cookie: `__Secure-lume-sign=${sign}` }, query_string: `token=${download}`, data: { code } },
      extra: { token: sign, code }, user: { email: 'signatario@example.com' },
      breadcrumbs: [{ category: 'fetch', data: { url: `/api/sign/public?token=${sign}` } }],
    });
    captureException(new Error('Lume: sign.notice failed'));
    startSpan({ name: `GET /api/sign/download/recipient-certificate?token=${download}`, op: 'http.server',
      attributes: { 'url.full': `https://justisia.com.br/sign#${sign}`, 'http.request.method': 'GET' } }, () => undefined);
    await telemetry.flush();
    assert.ok(telemetry.sent.length >= 2, 'the events were sent');
    const sent = telemetry.sent.join('\n');
    for (const secret of [sign, download, code, 'signatario@example.com']) assert.ok(!sent.includes(secret), `leaked ${secret.slice(0, 6)}…`);
    assert.ok(sent.includes('/api/sign/download/signed'), 'the path is kept for diagnosis');
    assert.ok(!logged.lines.join('\n').includes(sign) && !logged.lines.join('\n').includes(download));
  } finally { logged.restore(); }
});

test('the /sign page is private and sends no referrer; other pages are left alone', async () => {
  for (const path of ['/sign', '/sign/']) {
    const response = withSignPagePrivacy(path, new Response('<html></html>', { headers: { 'Cache-Control': 'public, max-age=3600', 'Content-Type': 'text/html' } }));
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store', path);
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer', path);
    assert.equal(response.headers.get('Content-Type'), 'text/html');
    assert.equal(await response.text(), '<html></html>');
  }
  for (const path of ['/signup', '/sign/outra', '/verify', '/']) {
    const original = new Response('ok', { headers: { 'Cache-Control': 'public, max-age=60' } });
    assert.equal(withSignPagePrivacy(path, original), original, path);
  }
});

const observability = { enabled: true, redact_query_string: true, logs: { enabled: true, persist: true }, traces: { enabled: true, persist: true } };

test('Workers Logs and traces stay on with query strings redacted, in production and in previews', () => {
  const block = readFileSync('wrangler.jsonc', 'utf8').match(/"observability"\s*:\s*(\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})/)?.[1];
  assert.ok(block, 'wrangler.jsonc declares observability');
  // Production also forwards logs and traces to the datant destinations; previews keep them in Cloudflare only.
  assert.deepEqual(JSON.parse(block), { ...observability, logs: { ...observability.logs, destinations: ['datant-logs'] }, traces: { ...observability.traces, destinations: ['datant-traces'] } });

  const profile: PreviewProfile = {
    name: 'example', accountId: 'a'.repeat(32), workerName: 'k5-staging', subdomain: 'k5-web',
    databaseBranch: 'k5-preview-example', databaseBranchId: 'preview123', databaseHost: 'aws-sa-east-1-1.pg.psdb.cloud',
    hyperdriveId: 'b'.repeat(32), bucket: 'k5-preview-example-vault', vectorIndex: 'k5-preview-example-knowledge',
  };
  const config = buildPreviewConfig(profile, process.cwd());
  assert.deepEqual(config.observability, observability);
  assert.deepEqual(config.previews.observability, observability, 'the preview version too');
});
