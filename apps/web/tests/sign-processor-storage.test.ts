// Conditional writes added for the sign processor (B2): putIfAbsent and
// openRead on the local backend, the R2 binding and the k5-bindings client,
// and the Worker side of k5-bindings that turns If-None-Match: * into 412.
import {
  finalizeFixture, isolateSignEnvironment, officeKeys, sha256, sourcePdfBytes, temporaryDirectory, type RecordingStorage,
} from './support/sign-processor-fixture';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { ContainerBindingError } from '../src/lib/container-bindings';
import { parseCredentialKeyring } from '../src/lib/platform-crypto';
import { createSealIdentity } from '../src/lib/sign/engine/seal-identity';
import { signOutputReceiptKey, SignProcessorError } from '../src/lib/sign/processor-contract';
import { createNodeSignProcessor } from '../src/lib/sign/processor-node';
import {
  localObjectStorage, remoteObjectStorage, resetObjectStorageForTests, StorageError, type R2BucketBinding,
} from '../src/lib/storage';
import { processorBindingRequest, type ProcessorBindings } from '../src/workers/processor-bindings';

isolateSignEnvironment();

async function readAll(stream: ReadableStream<Uint8Array>) {
  return Buffer.from(await new Response(stream).arrayBuffer());
}

test('local putIfAbsent writes once, keeps the first bytes and leaves no temporary files', async (t) => {
  const root = temporaryDirectory(t, 'k5-sign-storage-');
  const storage = localObjectStorage(root);
  const key = officeKeys().key();
  assert.ok(storage.putIfAbsent && storage.openRead);

  assert.equal(await storage.putIfAbsent(key, Buffer.from('primeiro')), true);
  assert.equal(await storage.putIfAbsent(key, Buffer.from('segundo')), false);

  assert.deepEqual(await storage.get(key), Buffer.from('primeiro'));
  assert.deepEqual(await readAll(await storage.openRead(key)), Buffer.from('primeiro'));
  assert.deepEqual(readdirSync(dirname(join(root, key))), [key.split('/')[2]]);
});

test('concurrent local putIfAbsent calls let exactly one writer win', async (t) => {
  const storage = localObjectStorage(temporaryDirectory(t, 'k5-sign-storage-'));
  const key = officeKeys().key();

  const results = await Promise.all(Array.from({ length: 8 }, (_, index) => storage.putIfAbsent!(key, Buffer.from(`escritor ${String(index)}`))));

  assert.equal(results.filter(Boolean).length, 1);
  assert.deepEqual(await storage.get(key), Buffer.from(`escritor ${String(results.indexOf(true))}`));
});

test('local openRead of a missing key fails as ENOENT and invalid keys are refused', async (t) => {
  const storage = localObjectStorage(temporaryDirectory(t, 'k5-sign-storage-'));
  const missing = await storage.openRead!(officeKeys().key());

  await assert.rejects(readAll(missing), (error: NodeJS.ErrnoException) => error.code === 'ENOENT');
  await assert.rejects(storage.putIfAbsent!('../fora.pdf', Buffer.from('x')),
    (error) => error instanceof StorageError && error.code === 'invalid_key');
  await assert.rejects(async () => storage.openRead!('../fora.pdf'),
    (error) => error instanceof StorageError && error.code === 'invalid_key');
});

test('the R2 binding writes conditionally and reports a refused write as false', async (t) => {
  const calls: { key: string; onlyIf?: string | null }[] = [];
  let answer: unknown = {};
  const binding: R2BucketBinding = {
    async put(key, _value, options) {
      calls.push({ key, onlyIf: options?.onlyIf.get('If-None-Match') });
      return answer;
    },
    async get() { return null; },
    async delete() { return undefined; },
  };
  resetObjectStorageForTests(undefined, binding);
  t.after(() => resetObjectStorageForTests());
  const storage = await remoteObjectStorage();
  const key = officeKeys().key();

  assert.equal(await storage?.putIfAbsent?.(key, Buffer.from('a')), true);
  answer = null;
  assert.equal(await storage?.putIfAbsent?.(key, Buffer.from('b')), false);
  assert.deepEqual(calls, [{ key, onlyIf: '*' }, { key, onlyIf: '*' }]);
});

test('the k5-bindings client sends If-None-Match and maps 412 to false', async (t) => {
  process.env.K5_CONTAINER_BINDINGS = 'true';
  const realFetch = globalThis.fetch;
  const requests: { url: string; method: string; ifNoneMatch: string | null }[] = [];
  let status = 204;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    requests.push({ url: request.url, method: request.method, ifNoneMatch: request.headers.get('If-None-Match') });
    if (request.method === 'GET') {
      return status === 200 ? new Response('conteúdo') : new Response(null, { status });
    }
    return new Response(null, { status });
  };
  t.after(() => {
    globalThis.fetch = realFetch;
    delete process.env.K5_CONTAINER_BINDINGS;
  });
  const storage = await remoteObjectStorage();
  const key = officeKeys().key();
  assert.ok(storage?.putIfAbsent && storage.openRead);

  assert.equal(await storage.putIfAbsent(key, Buffer.from('a')), true);
  status = 412;
  assert.equal(await storage.putIfAbsent(key, Buffer.from('b')), false);
  status = 500;
  await assert.rejects(storage.putIfAbsent(key, Buffer.from('c')), (error) => error instanceof ContainerBindingError && error.status === 500);
  // A plain put stays unconditional.
  status = 204;
  await storage.put(key, Buffer.from('d'));

  const url = `http://k5-bindings/objects/${encodeURIComponent(key)}`;
  assert.deepEqual(requests, [
    { url, method: 'PUT', ifNoneMatch: '*' },
    { url, method: 'PUT', ifNoneMatch: '*' },
    { url, method: 'PUT', ifNoneMatch: '*' },
    { url, method: 'PUT', ifNoneMatch: null },
  ]);

  status = 200;
  assert.equal((await readAll(await storage.openRead(key))).toString(), 'conteúdo');
  status = 404;
  await assert.rejects(storage.openRead(key), (error) => error instanceof ContainerBindingError && error.status === 404);
});

function vault(answer: () => unknown) {
  const puts: { key: string; onlyIf: string | null | undefined; body: string }[] = [];
  const env = {
    VAULT: {
      async get() { return null; },
      async put(key: string, value: ReadableStream, options?: { onlyIf: Headers }) {
        puts.push({ key, onlyIf: options?.onlyIf.get('If-None-Match'), body: (await readAll(value)).toString() });
        return answer();
      },
      async delete() { return undefined; },
    },
    KNOWLEDGE: {} as ProcessorBindings['KNOWLEDGE'],
  } satisfies ProcessorBindings;
  return { env, puts };
}

function put(key: string, headers: Record<string, string> = {}) {
  return new Request(`http://k5-bindings/objects/${encodeURIComponent(key)}`, { method: 'PUT', headers, body: 'dados' });
}

test('k5-bindings answers 412 when the conditional R2 write is refused and 204 otherwise', async () => {
  const key = officeKeys().key();
  let result: unknown = null;
  const { env, puts } = vault(() => result);

  assert.equal((await processorBindingRequest(put(key, { 'If-None-Match': '*' }), env)).status, 412);
  result = { key };
  assert.equal((await processorBindingRequest(put(key, { 'If-None-Match': '*' }), env)).status, 204);
  assert.equal((await processorBindingRequest(put(key), env)).status, 204);
  // Only the exact wildcard makes the write conditional.
  assert.equal((await processorBindingRequest(put(key, { 'If-None-Match': '"etag"' }), env)).status, 204);

  assert.deepEqual(puts, [
    { key, onlyIf: '*', body: 'dados' },
    { key, onlyIf: '*', body: 'dados' },
    { key, onlyIf: undefined, body: 'dados' },
    { key, onlyIf: undefined, body: 'dados' },
  ]);
});

test('k5-bindings accepts office and research keys and refuses any other key', async () => {
  const { env, puts } = vault(() => ({}));
  const research = `research/sha256/ab/${'ab'.repeat(32)}.pdf`;

  assert.equal((await processorBindingRequest(put(research, { 'If-None-Match': '*' }), env)).status, 204);
  const office = officeKeys().key('.signmeta');
  assert.equal((await processorBindingRequest(put(office, { 'If-None-Match': '*' }), env)).status, 204);
  for (const key of ['../segredo.pdf', 'research/sha256/ab/curto.pdf', `${officeKeys().officeId}/arquivo.pdf`, 'objeto']) {
    assert.equal((await processorBindingRequest(put(key, { 'If-None-Match': '*' }), env)).status, 400, key);
  }
  const malformed = new Request('http://k5-bindings/objects/%E0%A4%A', { method: 'PUT', body: 'x' });
  assert.equal((await processorBindingRequest(malformed, env)).status, 400);
  assert.deepEqual(puts.map(({ key }) => key), [research, office]);
});

/** An in-memory R2 bucket that honours If-None-Match: *, reached through k5-bindings as the container reaches it. */
function bindingsBackedStorage(t: { after(fn: () => void): void }) {
  const objects = new Map<string, Buffer>();
  const env = {
    VAULT: {
      async get(key: string) {
        const bytes = objects.get(key);
        return bytes ? { body: new Response(new Uint8Array(bytes)).body! } : null;
      },
      async put(key: string, value: ReadableStream, options?: { onlyIf: Headers }) {
        const bytes = await readAll(value);
        if (options?.onlyIf.get('If-None-Match') === '*' && objects.has(key)) return null;
        objects.set(key, bytes);
        return { key };
      },
      async delete(key: string) { objects.delete(key); },
    },
    KNOWLEDGE: {} as ProcessorBindings['KNOWLEDGE'],
  } satisfies ProcessorBindings;
  const realFetch = globalThis.fetch;
  process.env.K5_CONTAINER_BINDINGS = 'true';
  globalThis.fetch = async (input, init) => processorBindingRequest(new Request(input, init), env);
  resetObjectStorageForTests();
  t.after(() => {
    globalThis.fetch = realFetch;
    delete process.env.K5_CONTAINER_BINDINGS;
    resetObjectStorageForTests();
  });
  const storage: RecordingStorage = {
    root: '',
    writes: [],
    failNextWrite() { throw new Error('not supported'); },
    holdReads() { throw new Error('not supported'); },
    async store(key, bytes) { objects.set(key, Buffer.from(bytes)); },
    async read(key) { return objects.get(key) ?? null; },
    async remove(key) { objects.delete(key); },
    files: () => [...objects.keys()],
  };
  return { objects, storage };
}

test('finalize through k5-bindings writes each output and receipt once and repeats without writing', async (t) => {
  const { objects, storage } = bindingsBackedStorage(t);
  const { input } = await finalizeFixture(storage, createSealIdentity(parseCredentialKeyring()));

  const first = await createNodeSignProcessor().signFinalize(input);
  const outputs = Object.values(input.outputs);
  assert.deepEqual(new Set(objects.keys()), new Set([input.sourcePdfKey, ...outputs, ...outputs.map(signOutputReceiptKey)]));
  for (const artifact of [first.signedPdf, first.certificate, first.recipientCertificate]) {
    assert.equal(artifact.sha256, sha256(objects.get(artifact.key)!));
  }
  const snapshot = new Map(objects);

  assert.deepEqual(await createNodeSignProcessor().signFinalize(input), first);
  assert.deepEqual(objects, snapshot);
  await assert.rejects(createNodeSignProcessor().signFinalize({ ...input, envelope: { ...input.envelope, title: 'Outro' } }),
    (error) => error instanceof SignProcessorError && error.code === 'SIGN_OUTPUT_CONFLICT');
  await assert.rejects(createNodeSignProcessor().signVerifyPdf({ source: { kind: 'storage', key: officeKeys().key() } }),
    (error) => error instanceof SignProcessorError && error.code === 'SIGN_OBJECT_NOT_FOUND');
});

test('a thumbnail through k5-bindings is idempotent and refuses a foreign object on its key', async (t) => {
  const { objects } = bindingsBackedStorage(t);
  const { key } = officeKeys();
  const pdf = await sourcePdfBytes();
  const source = { key: key(), sha256: sha256(pdf) };
  objects.set(source.key, pdf);
  const outputKey = key('.jpg');

  const first = await createNodeSignProcessor().signThumbnail({ source, outputKey });
  assert.deepEqual(await createNodeSignProcessor().signThumbnail({ source, outputKey }), first);
  const foreignKey = key('.jpg');
  objects.set(foreignKey, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  await assert.rejects(createNodeSignProcessor().signThumbnail({ source, outputKey: foreignKey }),
    (error) => error instanceof SignProcessorError && error.code === 'SIGN_OUTPUT_CONFLICT');
  assert.deepEqual(objects.get(foreignKey), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
});
