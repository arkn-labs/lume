import { testDb, testStorageRoot } from './test-setup';
import { bodyOf, origin, randomIp, resetSignLimits, siteverifyCalls, withTurnstile } from './support/sign-public-fixture';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { processNextSignFinalization } from '../src/lib/sign/finalization';
import { POST as verifyRoute } from '../src/app/api/sign/verify/route';
import { fieldOf, sentEnvelope, sha256, sharedRecordingStorage, signAsExternal, signWorld, sourcePdfBytes } from './support/sign-envelope-fixture';

/*
 * Front B3b: the public verification at /api/sign/verify, by PDF upload or by SHA-256. Only a PDF
 * the platform signed and registered shows its title and completion date. Turnstile and a limit
 * per IP apply, and a large upload staged in storage is removed afterwards.
 */

let storage: Awaited<ReturnType<typeof sharedRecordingStorage>>;
let signed: { bytes: Buffer; sha256: string; title: string; completedAt: string };

test.before(async () => {
  storage = await sharedRecordingStorage(testStorageRoot);
  const world = await signWorld();
  const office = await world.office();
  const sent = await sentEnvelope(office, await world.client(office), [{ name: 'Ana Souza' }]);
  const [ana] = sent.plan.signers;
  await signAsExternal(sent.key, ana, fieldOf(sent.plan, ana.id), sent.sha256);
  assert.equal(await processNextSignFinalization(sent.key), true);
  const row = (await testDb.prepare(`SELECT j.signed_pdf_key AS key,j.signed_pdf_sha256 AS sha256,e.title,e.completed_at AS "completedAt"
    FROM sign_finalization_job j JOIN sign_envelope e ON e.id=j.envelope_id WHERE j.envelope_id=? AND j.status='completed'`)
    .get<{ key: string; sha256: string; title: string; completedAt: string }>(sent.key.envelopeId))!;
  signed = { bytes: (await storage.read(row.key))!, sha256: row.sha256, title: row.title, completedAt: new Date(row.completedAt).toISOString() };
});

function verify(body: { pdf?: Uint8Array; name?: string; type?: string; sha256?: string; turnstileToken?: string } | string, ip = randomIp()) {
  const headers = new Headers({ 'x-forwarded-for': ip, origin });
  let payload: BodyInit;
  if (typeof body === 'string') {
    headers.set('content-type', 'application/json');
    payload = body;
  } else if (body.pdf) {
    const form = new FormData();
    form.set('pdf', new File([new Uint8Array(body.pdf)], body.name ?? 'documento.pdf', { type: body.type ?? 'application/pdf' }));
    if (body.turnstileToken) form.set('turnstileToken', body.turnstileToken);
    payload = form;
  } else {
    headers.set('content-type', 'application/json');
    payload = JSON.stringify({ sha256: body.sha256, ...(body.turnstileToken ? { turnstileToken: body.turnstileToken } : {}) });
  }
  return verifyRoute(new Request(`${origin}/api/sign/verify`, { method: 'POST', headers, body: payload }));
}

async function files(root: string): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(entries.map(async entry => entry.isDirectory() ? files(join(root, entry.name)) : [join(root, entry.name)]));
  return nested.flat().sort();
}

/** The same PDF with one byte of its binary comment line changed: still parseable, no longer the signed bytes. */
function tampered(bytes: Buffer) {
  const copy = Buffer.from(bytes);
  const line = copy.indexOf(0x0a) + 1;
  assert.equal(copy[line], 0x25, 'the second line is a comment');
  copy[line + 1] ^= 0x01;
  return copy;
}

test('an intact signed PDF is registered with its title and completion date', async () => {
  await resetSignLimits();
  const response = await verify({ pdf: signed.bytes });
  const { status, body } = await bodyOf(response);
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
  assert.deepEqual([body.sha256, body.registered, body.intact, body.title, new Date(String(body.completedAt)).toISOString()],
    [signed.sha256, true, true, signed.title, signed.completedAt]);
  assert.deepEqual(body.seal, { kind: 'self_signed' });
  assert.ok(Array.isArray(body.signatures) && body.signatures.length > 0, 'the signatures are listed');
  assert.ok((body.signatures as { valid: boolean }[]).every(signature => signature.valid), JSON.stringify(body.signatures));
  assert.equal(body.unsignedTailBytes, 0);
});

test('a tampered, an unregistered and a non-PDF upload show no title; a file over 10 MiB is refused', async () => {
  await resetSignLimits();
  const changed = await bodyOf(await verify({ pdf: tampered(signed.bytes) }));
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  assert.deepEqual([changed.body.registered, changed.body.intact, 'title' in changed.body, 'completedAt' in changed.body], [false, false, false, false]);
  assert.ok((changed.body.signatures as { valid: boolean }[]).some(signature => !signature.valid), 'the broken signature is reported as invalid');
  assert.deepEqual(Object.keys((changed.body.signatures as object[]).find(signature => !(signature as { valid: boolean }).valid)!), ['valid'],
    'an invalid signature shows no signer details');

  const plain = await sourcePdfBytes('Contrato que nunca foi assinado');
  const unregistered = await bodyOf(await verify({ pdf: plain }));
  assert.equal(unregistered.status, 200, JSON.stringify(unregistered.body));
  assert.deepEqual([unregistered.body.sha256, unregistered.body.registered, 'title' in unregistered.body], [sha256(plain), false, false]);
  assert.deepEqual(unregistered.body.signatures, []);
  assert.notEqual(unregistered.body.intact, true, 'an unsigned PDF is not reported intact');

  for (const [label, bytes] of [['text', Buffer.from('não é um PDF')], ['empty', Buffer.alloc(0)], ['image', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])]] as const) {
    const { status, body } = await bodyOf(await verify({ pdf: bytes, name: 'arquivo.pdf' }));
    assert.deepEqual([status, body.code], [400, 'SIGN_INPUT_INVALID'], label);
  }
  await resetSignLimits();
  const justOver = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(10 * 1024 * 1024 - 8)]);
  assert.equal(justOver.length, 10 * 1024 * 1024 + 1);
  assert.deepEqual(await bodyOf(await verify({ pdf: justOver })).then(({ status, body }) => [status, body.code]), [413, 'SIGN_INPUT_TOO_LARGE'], '10 MiB + 1 byte');
  const farOver = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(12 * 1024 * 1024)]);
  assert.deepEqual(await bodyOf(await verify({ pdf: farOver })).then(({ status, body }) => [status, body.code]), [413, 'SIGN_INPUT_TOO_LARGE'], '12 MiB');
});

test('a known SHA-256 shows the title and date; an unknown or malformed one does not', async () => {
  await resetSignLimits();
  const known = await bodyOf(await verify({ sha256: signed.sha256.toUpperCase() }));
  assert.equal(known.status, 200, JSON.stringify(known.body));
  assert.deepEqual(known.body, { sha256: signed.sha256, registered: true, title: signed.title, completedAt: known.body.completedAt,
    seal: { kind: 'self_signed' }, intact: true, signatures: null, unsignedTailBytes: null });
  assert.equal(new Date(String(known.body.completedAt)).toISOString(), signed.completedAt);

  const unknown = randomBytes(32).toString('hex');
  assert.deepEqual((await bodyOf(await verify({ sha256: unknown }))).body,
    { sha256: unknown, registered: false, intact: null, signatures: null, unsignedTailBytes: null });
  for (const value of ['', 'abc', 'z'.repeat(64), `${unknown}0`]) {
    const { status, body } = await bodyOf(await verify({ sha256: value }));
    assert.deepEqual([status, body.code], [400, 'SIGN_INPUT_INVALID'], JSON.stringify(value));
  }
  assert.deepEqual(await bodyOf(await verify(JSON.stringify({ sha256: unknown, extra: true }))).then(({ status, body }) => [status, body.code]),
    [400, 'SIGN_INPUT_INVALID'], 'no other fields');
});

test('Turnstile is required when configured, for the verify action; ten checks per IP in ten minutes', async () => {
  await resetSignLimits();
  const answer = { success: true, action: 'sign-verify', hostname: 'signum.test' };
  await withTurnstile(body => body.get('response') === 'certo' ? answer
    : body.get('response') === 'do-codigo' ? { ...answer, action: 'sign-code' }
      : body.get('response') === 'outro-host' ? { ...answer, hostname: 'evil.test' } : { success: false }, async () => {
    for (const turnstileToken of [undefined, 'errado', 'do-codigo', 'outro-host']) {
      for (const request of [{ sha256: signed.sha256, turnstileToken }, { pdf: signed.bytes, turnstileToken }]) {
        const { status, body } = await bodyOf(await verify(request));
        assert.deepEqual([status, body.code], [403, 'SIGN_TURNSTILE_REQUIRED'], `${turnstileToken} (${'pdf' in request ? 'pdf' : 'hash'})`);
      }
    }
    await resetSignLimits();
    const ip = '203.0.113.90';
    assert.equal((await verify({ sha256: signed.sha256, turnstileToken: 'certo' }, ip)).status, 200);
    assert.equal(siteverifyCalls.at(-1)!.get('remoteip'), ip);
    assert.equal((await verify({ pdf: signed.bytes, turnstileToken: 'certo' }, ip)).status, 200);
  });

  await resetSignLimits();
  const ip = '203.0.113.91';
  for (let i = 0; i < 10; i++) assert.equal((await verify({ sha256: randomBytes(32).toString('hex') }, ip)).status, 200, `check ${i + 1}`);
  assert.deepEqual(await bodyOf(await verify({ sha256: signed.sha256 }, ip)).then(({ status, body }) => [status, body.code]), [429, 'SIGN_RATE_LIMITED']);
  assert.deepEqual(await bodyOf(await verify({ pdf: signed.bytes }, ip)).then(({ status, body }) => [status, body.code]), [429, 'SIGN_RATE_LIMITED'], 'uploads share the limit');
  assert.equal((await verify({ sha256: signed.sha256 })).status, 200, 'another IP still gets through');
});

test('an upload over the inline limit is staged in storage and removed afterwards, also when it fails', async () => {
  await resetSignLimits();
  const before = await files(testStorageRoot);
  // The signed PDF with trailing bytes: over 1 MiB, still a PDF, no longer the registered hash.
  const large = Buffer.concat([signed.bytes, Buffer.from(`\n%${'x'.repeat(1_200_000)}\n`)]);
  const appended = await bodyOf(await verify({ pdf: large }));
  assert.equal(appended.status, 200, JSON.stringify(appended.body));
  assert.equal(appended.body.registered, false);
  assert.ok(Number(appended.body.unsignedTailBytes) > 1_200_000, 'the bytes after the signature are reported');
  assert.equal('title' in appended.body, false);
  const broken = Buffer.concat([Buffer.from('%PDF-1.7\n'), randomBytes(1_500_000)]);
  // Whether the engine refuses these bytes or reports them unsigned, nothing is registered or kept.
  const failed = await bodyOf(await verify({ pdf: broken }));
  assert.ok(failed.status === 400 || (failed.status === 200 && failed.body.registered === false && failed.body.intact !== true), JSON.stringify(failed.body));
  assert.deepEqual(await files(testStorageRoot), before, 'no staged object is left behind');
});
