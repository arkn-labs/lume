// The container's sign routes (B2): scripts/sign-processor-http.ts reads the
// JSON body under its limits, runs one signing thread at a time and answers
// failures with `{ code }` only. Requests refused before the thread starts run
// in process. The thread itself runs in a child process started with
// --conditions=react-server, as in the container: this suite's own process
// lacks that condition, and the thread inherits its parent's flags.
import { isolateSignEnvironment, sourcePdfBytes } from './support/sign-processor-fixture';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import test, { after } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { decryptSealIdentity } from '../src/lib/sign/engine/seal-identity';
import { isSignPath, SIGN_BODY_LIMIT, signPaths } from '../src/lib/sign/processor-contract';
import { handleSignProcessorRequest } from '../scripts/sign-processor-http';

isolateSignEnvironment();

type Reply = { status: number; headers: IncomingMessage['headers']; body: string };

function send(port: number, path: string, { headers = {}, body, hold = false }: {
  headers?: Record<string, string>; body?: string | Buffer; hold?: boolean;
} = {}) {
  const request = httpRequest({ host: '127.0.0.1', port, path, method: 'POST', headers });
  const reply = new Promise<Reply>((resolveReply, reject) => {
    request.once('response', (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.once('end', () => resolveReply({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks).toString() }));
      response.once('error', reject);
    });
    request.once('error', reject);
  });
  if (body !== undefined) request.write(body);
  // A held request with no body yet would keep its headers in the client until the first write.
  if (hold) request.flushHeaders();
  else request.end();
  return { request, reply };
}

function errorBody(reply: Reply) {
  assert.equal(reply.headers['content-type'], 'application/json');
  assert.equal(reply.headers['cache-control'], 'no-store');
  const value: unknown = JSON.parse(reply.body);
  assert.ok(value && typeof value === 'object');
  assert.deepEqual(Object.keys(value), ['code']);
  return (value as { code: string }).code;
}

/** An in-process server whose handler calls are observable, to time concurrent requests. */
async function inProcessServer() {
  const handled: Promise<void>[] = [];
  const arrivals: (() => void)[] = [];
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    if (request.method === 'POST' && isSignPath(request.url)) {
      handled.push(handleSignProcessorRequest(request.url, request, response));
      arrivals.shift()?.();
    } else response.writeHead(404).end();
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  after(() => new Promise<void>((closed) => { server.closeAllConnections(); server.close(() => closed()); }));
  return {
    port: (server.address() as AddressInfo).port,
    handled,
    nextArrival: () => new Promise<void>((arrived) => arrivals.push(arrived)),
  };
}

const serverReady = inProcessServer();
const testsDirectory = fileURLToPath(new URL('.', import.meta.url));

test('a declared body over the limit is refused with 413 before it is read', async () => {
  const server = await serverReady;
  const { request, reply } = send(server.port, signPaths.signFinalize, {
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(SIGN_BODY_LIMIT + 1) }, hold: true,
  });
  const answer = await reply;
  request.destroy();

  assert.equal(answer.status, 413);
  assert.equal(errorBody(answer), 'SIGN_INPUT_TOO_LARGE');
  assert.equal(answer.headers.connection, 'close');
});

test('a streamed body that grows past the limit is refused with 413', async () => {
  const server = await serverReady;
  const { request, reply } = send(server.port, signPaths.signVerifyPdf, {
    headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' }, hold: true,
  });
  request.write(Buffer.alloc(SIGN_BODY_LIMIT + 1, 0x20));
  const answer = await reply;
  request.destroy();

  assert.equal(answer.status, 413);
  assert.equal(errorBody(answer), 'SIGN_INPUT_TOO_LARGE');
});

test('a body that is not JSON is refused with 400 and the code only', async () => {
  const server = await serverReady;
  for (const [headers, body] of [
    [{ 'Content-Type': 'text/plain' }, '{}'],
    [{}, '{}'],
    [{ 'Content-Type': 'application/jsonx' }, '{}'],
    [{ 'Content-Type': 'application/json; charset=utf-8' }, '{não é json'],
  ] as const) {
    const answer = await send(server.port, signPaths.signSealIdentity, { headers, body }).reply;
    assert.equal(answer.status, 400, JSON.stringify(headers));
    assert.equal(errorBody(answer), 'SIGN_INPUT_INVALID');
  }
});

test('a second request while one is in progress gets 503 SIGN_BUSY, and the slot frees afterwards', async () => {
  const server = await serverReady;
  const arrival = server.nextArrival();
  const first = send(server.port, signPaths.signFinalize, {
    headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' }, body: '{"envelope":', hold: true,
  });
  first.reply.catch(() => undefined);
  await arrival;

  const busy = await send(server.port, signPaths.signSealIdentity, { headers: { 'Content-Type': 'application/json' }, body: '{}' }).reply;
  assert.equal(busy.status, 503);
  assert.equal(errorBody(busy), 'SIGN_BUSY');

  // The client gives up mid-body; the handler frees the slot without starting a thread.
  first.request.destroy();
  await Promise.all(server.handled);
  const freed = await send(server.port, signPaths.signSealIdentity, { headers: { 'Content-Type': 'text/plain' }, body: '{}' }).reply;
  assert.equal(freed.status, 400);
  assert.equal(errorBody(freed), 'SIGN_INPUT_INVALID');
});

// The signing thread, in a child process with the container's loader flags. Its working
// directory is removed only after it exits: Windows refuses to delete a process's cwd.
const credentialsKey = randomBytes(32);
const childDirectory = mkdtempSync(resolve(process.env.K5_TEST_STORAGE_ROOT ?? tmpdir(), 'k5-sign-http-'));

async function startChild() {
  const child = spawn(process.execPath, [
    '--conditions=react-server', '--import', pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href,
    resolve(testsDirectory, 'support', 'sign-processor-http-server.ts'),
  ], {
    cwd: childDirectory,
    env: { ...process.env, K5_CREDENTIALS_KEY: credentialsKey.toString('base64'), TSX_TSCONFIG_PATH: resolve(testsDirectory, '..', 'tsconfig.json') },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      await new Promise<void>((exited) => {
        child.once('exit', () => exited());
        child.kill();
      });
    }
    await rm(childDirectory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
  return new Promise<number>((ready, reject) => {
    let stdout = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
      const line = stdout.split('\n').find((item) => item.startsWith('{'));
      if (line) ready((JSON.parse(line) as { port: number }).port);
    });
    child.once('exit', (exitCode) => reject(new Error(`servidor de teste encerrou (${String(exitCode)}): ${stderr.slice(-2_000)}`)));
  });
}

const childPort = startChild();
childPort.catch(() => undefined);

/**
 * The slot stays taken until the previous thread has exited, which can be just after its
 * response was sent, so a request that follows a reply at once may get SIGN_BUSY. Retry it,
 * as the README asks callers to.
 */
async function sendToThread(path: string, body: string) {
  const port = await childPort;
  for (let attempt = 0; ; attempt += 1) {
    const reply = await send(port, path, { headers: { 'Content-Type': 'application/json' }, body }).reply;
    if (reply.status !== 503 || attempt >= 50 || JSON.parse(reply.body).code !== 'SIGN_BUSY') return reply;
    await new Promise((wait) => setTimeout(wait, 100));
  }
}

test('the signing thread creates a seal identity that opens with the container keyring', async () => {
  const answer = await sendToThread(signPaths.signSealIdentity, '{}');

  assert.equal(answer.status, 200, answer.body);
  assert.equal(answer.headers['cache-control'], 'no-store');
  const identity = JSON.parse(answer.body) as { certificatePem: string; encryptedPrivateKey: string };
  assert.deepEqual(Object.keys(identity).sort(), ['certificatePem', 'encryptedPrivateKey']);
  assert.doesNotMatch(answer.body, /PRIVATE KEY/);
  assert.match(decryptSealIdentity(identity, credentialsKey).privateKeyPem, /BEGIN PRIVATE KEY/);
});

test('the signing thread verifies an inline PDF and answers schema errors with the code only', async () => {
  const pdf = await sourcePdfBytes();
  const verified = await sendToThread(signPaths.signVerifyPdf, JSON.stringify({ source: { kind: 'inline', base64: pdf.toString('base64') } }));
  assert.equal(verified.status, 200, verified.body);
  assert.deepEqual(JSON.parse(verified.body), {
    sha256: createHash('sha256').update(pdf).digest('hex'),
    intact: false, unsignedTailBytes: pdf.byteLength, signatures: [],
  });

  const invalid = await sendToThread(signPaths.signFinalize, '{"segredo":"não ecoar"}');
  assert.equal(invalid.status, 400);
  assert.equal(errorBody(invalid), 'SIGN_INPUT_INVALID');
  assert.doesNotMatch(invalid.body, /segredo/);

  const unknownBody = await sendToThread(signPaths.signSealIdentity, '{"extra":1}');
  assert.equal(unknownBody.status, 400);
  assert.equal(errorBody(unknownBody), 'SIGN_INPUT_INVALID');
});

// The thread keeps TEMP, TMP and SystemRoot, so on Windows os.tmpdir() is not `undefined\temp`
// under the working directory, where tsx would put its cache.
test('the signing thread writes nothing into its working directory', async () => {
  assert.equal((await sendToThread(signPaths.signSealIdentity, '{}')).status, 200);
  assert.equal(existsSync(join(childDirectory, 'undefined')), false, `found ${pathToFileURL(join(childDirectory, 'undefined', 'temp')).href}`);
});
