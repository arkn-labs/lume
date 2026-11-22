// The sign processor on the local Node path (B2): signFinalize, signVerifyPdf,
// signSealIdentity and signThumbnail, writing to a temporary local object
// store. Storage primitives and the container HTTP handler have their own
// suites (sign-processor-storage, sign-processor-http).
//
// Most cases call createNodeSignProcessor directly. Under this suite's
// CommonJS loader, the dynamic import in processor.ts loads a second copy of
// the contract and storage modules: the copy ignores resetObjectStorageForTests
// and its SignProcessorError is not the client's class, so the client reports
// every node-side failure as SIGN_PROCESSING_FAILED. The client cases at the
// end cover what it adds and record that gap.
import {
  finalizeFixture, isolateSignEnvironment, officeKeys, pngBytes, recordingStorage, sha256, sourcePdfBytes, temporaryDirectory,
  type RecordingStorage,
} from './support/sign-processor-fixture';
import assert from 'node:assert/strict';
import { createPrivateKey, X509Certificate } from 'node:crypto';
import test, { after } from 'node:test';

import { parseCredentialKeyring } from '../src/lib/platform-crypto';
import { createSealIdentity, decryptSealIdentity } from '../src/lib/sign/engine/seal-identity';
import { verifyPdfSignatures } from '../src/lib/sign/engine/verify-cms';
import {
  signFinalize, signOutputReceiptKey, SignProcessorError, signSealIdentity, signThumbnail, signVerifyPdf,
  type SignFinalizeInput, type SignProcessorCode,
} from '../src/lib/sign/processor';
import {
  SIGN_BODY_LIMIT, SIGN_INLINE_PDF_LIMIT, SIGN_RPC_MS, withSignRpcDeadline, type SignProcessor,
} from '../src/lib/sign/processor-contract';
import { createNodeSignProcessor } from '../src/lib/sign/processor-node';
import { extractPdfText } from './support/sign-pdf-text';

isolateSignEnvironment();
const storage: RecordingStorage = recordingStorage(temporaryDirectory({ after }, 'k5-sign-processor-'));
// One 3072-bit identity for the file, encrypted with this file's keyring.
const seal = createSealIdentity(parseCredentialKeyring());
const sealFingerprint = new X509Certificate(seal.certificatePem).fingerprint256.replaceAll(':', '').toLowerCase();
// The copy of the storage module loaded by processor.ts reads this instead of the test override.
process.env.VAULT_STORAGE_PATH = storage.root;
// A fresh 90-second deadline per call, as the thread gets for each request.
const local: SignProcessor = {
  signFinalize: (input) => createNodeSignProcessor().signFinalize(input),
  signVerifyPdf: (input) => createNodeSignProcessor().signVerifyPdf(input),
  signSealIdentity: () => createNodeSignProcessor().signSealIdentity(),
  signThumbnail: (input) => createNodeSignProcessor().signThumbnail(input),
};

function code(expected: SignProcessorCode) {
  return (error: unknown) => {
    assert.ok(error instanceof SignProcessorError, `expected SignProcessorError, got ${String(error)}`);
    assert.equal(error.code, expected);
    return true;
  };
}

function outputsAndReceipts(input: SignFinalizeInput) {
  return Object.values(input.outputs).flatMap((key) => [key, signOutputReceiptKey(key)]);
}

async function existing(keys: string[]) {
  const found: string[] = [];
  for (const key of keys) if (await storage.read(key)) found.push(key);
  return found;
}

/** Hex hash as printed in a certificate; PDF.js may split it across text items. */
async function certificateText(bytes: Uint8Array) {
  return (await extractPdfText(bytes)).replace(/\s+/g, '');
}

test('finalize writes the three outputs with matching hashes and an intact sealed PDF', async () => {
  const { input } = await finalizeFixture(storage, seal);
  const result = await local.signFinalize(input);

  assert.equal(result.generatedAt, input.signingTime);
  for (const name of ['signedPdf', 'certificate', 'recipientCertificate'] as const) {
    const artifact = result[name];
    assert.equal(artifact.key, input.outputs[name]);
    const bytes = await storage.read(artifact.key);
    assert.ok(bytes, `${name} was not written`);
    assert.equal(artifact.sha256, sha256(bytes));
    assert.equal(artifact.byteSize, bytes.byteLength);
    assert.equal(bytes.subarray(0, 5).toString('ascii'), '%PDF-');
    // The receipt holds a fingerprint of the input, not the input itself.
    assert.match((await storage.read(signOutputReceiptKey(artifact.key)))?.toString() ?? '', /^[0-9a-f]{64}$/);
  }

  const signed = await storage.read(result.signedPdf.key);
  assert.ok(signed);
  const verification = await verifyPdfSignatures(signed);
  assert.equal(verification.intact, true);
  assert.equal(verification.unsignedTailBytes, 0);
  const [signature] = verification.signatures;
  assert.ok(signature?.valid);
  assert.equal(signature.certificateFingerprint, sealFingerprint);

  for (const name of ['certificate', 'recipientCertificate'] as const) {
    const bytes = await storage.read(result[name].key);
    assert.ok(bytes);
    assert.equal((await verifyPdfSignatures(bytes)).intact, true);
    assert.ok((await certificateText(bytes)).includes(result.signedPdf.sha256), `${name} does not cite the signed PDF hash`);
  }
});

test('a repeated finalize returns the same result without writing again', async () => {
  const { input } = await finalizeFixture(storage, seal);
  const first = await local.signFinalize(input);
  const before = await Promise.all(outputsAndReceipts(input).map((key) => storage.read(key)));
  const writes = storage.writes.length;

  const second = await local.signFinalize(input);

  assert.deepEqual(second, first);
  assert.deepEqual(storage.writes.slice(writes), []);
  assert.deepEqual(await Promise.all(outputsAndReceipts(input).map((key) => storage.read(key))), before);
});

test('a retry after a failed certificate write keeps the signed PDF and cites its hash', async () => {
  const { input } = await finalizeFixture(storage, seal);
  storage.failNextWrite(input.outputs.certificate);

  await assert.rejects(local.signFinalize(input), code('SIGN_STORAGE_UNAVAILABLE'));
  const signed = await storage.read(input.outputs.signedPdf);
  assert.ok(signed, 'the signed PDF from the first attempt is missing');
  assert.equal(await storage.read(input.outputs.certificate), null);

  const writes = storage.writes.length;
  const result = await local.signFinalize(input);

  assert.ok(!storage.writes.slice(writes).includes(input.outputs.signedPdf), 'the retry rewrote the signed PDF');
  assert.deepEqual(await storage.read(input.outputs.signedPdf), signed);
  assert.equal(result.signedPdf.sha256, sha256(signed));
  for (const name of ['certificate', 'recipientCertificate'] as const) {
    const bytes = await storage.read(input.outputs[name]);
    assert.ok(bytes);
    assert.equal(result[name].sha256, sha256(bytes));
    assert.ok((await certificateText(bytes)).includes(sha256(signed)));
  }
});

test('a retry recreates deleted certificates and their receipts from the existing signed PDF', async () => {
  const { input } = await finalizeFixture(storage, seal);
  const first = await local.signFinalize(input);
  for (const key of [input.outputs.certificate, input.outputs.recipientCertificate]) {
    await storage.remove(key);
    await storage.remove(signOutputReceiptKey(key));
  }
  const writes = storage.writes.length;

  const result = await local.signFinalize(input);

  assert.deepEqual(result.signedPdf, first.signedPdf);
  assert.deepEqual(new Set(storage.writes.slice(writes)), new Set([
    input.outputs.certificate, signOutputReceiptKey(input.outputs.certificate),
    input.outputs.recipientCertificate, signOutputReceiptKey(input.outputs.recipientCertificate),
  ]));
  const certificate = await storage.read(input.outputs.certificate);
  assert.ok(certificate);
  assert.ok((await certificateText(certificate)).includes(first.signedPdf.sha256));
});

test('another input on the same outputs is a conflict and leaves them untouched', async () => {
  const { input } = await finalizeFixture(storage, seal);
  await local.signFinalize(input);
  const before = await Promise.all(outputsAndReceipts(input).map((key) => storage.read(key)));

  await assert.rejects(local.signFinalize({ ...input, envelope: { ...input.envelope, title: 'Outro título' } }), code('SIGN_OUTPUT_CONFLICT'));
  await assert.rejects(local.signFinalize({ ...input, signingTime: input.signingTime + 1 }), code('SIGN_OUTPUT_CONFLICT'));
  assert.deepEqual(await Promise.all(outputsAndReceipts(input).map((key) => storage.read(key))), before);
});

test('an output that already holds a foreign object without a receipt is a conflict', async () => {
  const { input } = await finalizeFixture(storage, seal);
  const foreign = Buffer.from('%PDF-1.7 objeto de outra operação');
  await storage.store(input.outputs.signedPdf, foreign);

  await assert.rejects(local.signFinalize(input), code('SIGN_OUTPUT_CONFLICT'));
  assert.deepEqual(await storage.read(input.outputs.signedPdf), foreign);
  assert.deepEqual(await existing(outputsAndReceipts(input)), [input.outputs.signedPdf]);
});

test('the contract refuses invalid finalize inputs before reading or writing anything', async () => {
  const { input } = await finalizeFixture(storage, seal);
  const other = officeKeys();
  const drawn = { ...input.fields[0], id: 'field-2', inputMethod: 'drawn' as const, value: null };
  const cases: [string, SignFinalizeInput][] = [
    ['output in another office', { ...input, outputs: { ...input.outputs, certificate: other.key() } }],
    ['source in another office', { ...input, sourcePdfKey: other.key() }],
    ['output equal to the source', { ...input, outputs: { ...input.outputs, signedPdf: input.sourcePdfKey } }],
    ['duplicate outputs', { ...input, outputs: { ...input.outputs, recipientCertificate: input.outputs.certificate } }],
    ['drawn signature without an image', { ...input, fields: [...input.fields, drawn] }],
    ['drawn initials without an image', { ...input, fields: [...input.fields, { ...drawn, type: 'initials' }] }],
    ['receipt key as the source', { ...input, sourcePdfKey: signOutputReceiptKey(input.sourcePdfKey) }],
    ['receipt key as an output', { ...input, outputs: { ...input.outputs, certificate: signOutputReceiptKey(input.outputs.certificate) } }],
    ['field of an unknown signer', { ...input, fields: [{ ...input.fields[0], signerId: 'signer-9' }] }],
    ['image key not listed in images', { ...input, fields: [{ ...drawn, imageKey: input.outputs.certificate }] }],
    ['output equal to an image', {
      ...input, images: [{ key: input.outputs.certificate, sha256: '0'.repeat(64) }],
    }],
  ];
  const writes = storage.writes.length;
  for (const [name, value] of cases) {
    // Both ends validate: the client before the RPC, the processor on arrival.
    await assert.rejects(signFinalize(value), code('SIGN_INPUT_INVALID'), name);
    await assert.rejects(local.signFinalize(value), code('SIGN_INPUT_INVALID'), name);
  }
  assert.deepEqual(storage.writes.slice(writes), []);
  assert.deepEqual(await existing(outputsAndReceipts(input)), []);
});

test('stored inputs that do not match the contract are refused before any output is reserved', async () => {
  const { input, key } = await finalizeFixture(storage, seal);
  const stored = async (bytes: Buffer, extension = '.png') => {
    const objectKey = key(extension);
    await storage.store(objectKey, bytes);
    return { key: objectKey, sha256: sha256(bytes) };
  };
  const withImage = (image: { key: string; sha256: string }): SignFinalizeInput => ({
    ...input,
    images: [image],
    fields: [...input.fields, { ...input.fields[0], id: 'field-2', inputMethod: 'drawn', value: null, imageKey: image.key }],
  });
  const notPdf = await stored(Buffer.from('não é um PDF'), '.pdf');
  const png = await stored(pngBytes());
  const cases: [string, SignFinalizeInput, SignProcessorCode][] = [
    ['source hash mismatch', { ...input, envelope: { ...input.envelope, sourcePdfHash: 'a'.repeat(64) } }, 'SIGN_INPUT_INVALID'],
    ['non-PDF source', { ...input, sourcePdfKey: notPdf.key, envelope: { ...input.envelope, sourcePdfHash: notPdf.sha256 } }, 'SIGN_INPUT_INVALID'],
    ['missing source', { ...input, sourcePdfKey: key() }, 'SIGN_OBJECT_NOT_FOUND'],
    ['missing image', withImage({ key: key('.png'), sha256: png.sha256 }), 'SIGN_OBJECT_NOT_FOUND'],
    ['image hash mismatch', withImage({ key: png.key, sha256: 'b'.repeat(64) }), 'SIGN_INPUT_INVALID'],
    ['non-PNG image', withImage(await stored(Buffer.from('GIF89a imagem que não é PNG'))), 'SIGN_INPUT_INVALID'],
    ['PNG wider than 2048 px', withImage(await stored(pngBytes(4096, 1, { headerOnly: true }))), 'SIGN_INPUT_TOO_LARGE'],
    ['PNG over 1 MiB', withImage(await stored(Buffer.concat([pngBytes(), Buffer.alloc(1024 * 1024)]))), 'SIGN_INPUT_TOO_LARGE'],
  ];
  const writes = storage.writes.length;
  for (const [name, value, expected] of cases) {
    await assert.rejects(local.signFinalize(value), code(expected), name);
  }
  assert.deepEqual(storage.writes.slice(writes), []);
  assert.deepEqual(await existing(outputsAndReceipts(input)), []);
});

test('a drawn signature with its PNG finalizes', async () => {
  const { input, key } = await finalizeFixture(storage, seal);
  const png = pngBytes(64, 24);
  const imageKey = key('.png');
  await storage.store(imageKey, png);

  const result = await local.signFinalize({
    ...input,
    images: [{ key: imageKey, sha256: sha256(png) }],
    fields: [{ ...input.fields[0], inputMethod: 'drawn', value: null, imageKey }],
  });

  assert.equal((await verifyPdfSignatures((await storage.read(result.signedPdf.key))!)).intact, true);
});

test('an input whose JSON exceeds the body limit is refused as too large', async () => {
  const { input } = await finalizeFixture(storage, seal);
  const value = 'x'.repeat(8_000);
  const fields = Array.from({ length: Math.ceil(SIGN_BODY_LIMIT / value.length) + 1 }, (_, index) => ({
    ...input.fields[0], id: `text-${String(index)}`, type: 'text' as const, value, inputMethod: null,
  }));

  await assert.rejects(signFinalize({ ...input, fields }), code('SIGN_INPUT_TOO_LARGE'));
  await assert.rejects(local.signFinalize({ ...input, fields }), code('SIGN_INPUT_TOO_LARGE'));
  assert.deepEqual(await existing(outputsAndReceipts(input)), []);
});

test('verify reads inline bytes and storage keys with the same result', async () => {
  const { input } = await finalizeFixture(storage, seal);
  const result = await local.signFinalize(input);
  const signed = await storage.read(result.signedPdf.key);
  assert.ok(signed);

  const inline = await local.signVerifyPdf({ source: { kind: 'inline', bytes: new Uint8Array(signed) } });
  const stored = await local.signVerifyPdf({ source: { kind: 'storage', key: result.signedPdf.key } });

  assert.deepEqual(stored, inline);
  assert.equal(inline.sha256, result.signedPdf.sha256);
  assert.equal(inline.intact, true);
  assert.ok(inline.signatures[0]?.valid && !inline.signatures[0].trusted);

  const trusted = await local.signVerifyPdf({ source: { kind: 'storage', key: result.signedPdf.key }, trustStore: [seal.certificatePem] });
  // A well-formed PEM passes the processor's check; trust itself is the engine's (sign-verify.test.ts).
  assert.equal(trusted.sha256, inline.sha256);
  assert.ok(trusted.signatures[0]?.valid);
});

test('verify refuses an invalid trust store, an oversized inline PDF and a missing key', async () => {
  const pdf = await sourcePdfBytes();
  const fakePem = '-----BEGIN CERTIFICATE-----\nQUJDREVGR0g=\n-----END CERTIFICATE-----\n';

  await assert.rejects(local.signVerifyPdf({ source: { kind: 'inline', bytes: pdf }, trustStore: [fakePem] }), code('SIGN_INPUT_INVALID'));
  await assert.rejects(local.signVerifyPdf({ source: { kind: 'inline', bytes: pdf }, timestampTrustStore: [fakePem] }), code('SIGN_INPUT_INVALID'));
  await assert.rejects(local.signVerifyPdf({ source: { kind: 'inline', bytes: pdf }, trustStore: ['não é PEM'] }), code('SIGN_INPUT_INVALID'));
  const oversized = Buffer.concat([pdf, Buffer.alloc(SIGN_INLINE_PDF_LIMIT)]);
  await assert.rejects(local.signVerifyPdf({ source: { kind: 'inline', bytes: oversized } }), code('SIGN_INPUT_TOO_LARGE'));
  await assert.rejects(local.signVerifyPdf({ source: { kind: 'storage', key: officeKeys().key() } }), code('SIGN_OBJECT_NOT_FOUND'));
  await assert.rejects(local.signVerifyPdf({ source: { kind: 'inline', bytes: new Uint8Array() } }), code('SIGN_INPUT_INVALID'));
});

test('a new seal identity opens with the keyring, never carries the key in clear and seals a finalization', async () => {
  const identity = await local.signSealIdentity();
  const opened = decryptSealIdentity(identity, parseCredentialKeyring());

  assert.ok(new X509Certificate(identity.certificatePem).checkPrivateKey(createPrivateKey(opened.privateKeyPem)));
  const serialized = JSON.stringify(identity);
  assert.doesNotMatch(serialized, /PRIVATE KEY/);
  const keyBody = opened.privateKeyPem.split('\n').filter((line) => line && !line.startsWith('-----')).join('');
  assert.ok(!serialized.includes(keyBody.slice(0, 64)));
  assert.deepEqual(Object.keys(identity).sort(), ['certificatePem', 'encryptedPrivateKey']);

  assert.equal(process.env.SIGN_SEAL_P12_BASE64, undefined);
  const { input } = await finalizeFixture(storage, identity);
  const result = await local.signFinalize(input);
  const verification = await verifyPdfSignatures((await storage.read(result.signedPdf.key))!);
  assert.ok(verification.signatures[0]?.valid);
  assert.equal(verification.signatures[0].certificateFingerprint,
    new X509Certificate(identity.certificatePem).fingerprint256.replaceAll(':', '').toLowerCase());
});

test('a seal identity that does not open is reported as an unavailable seal', async () => {
  const { input } = await finalizeFixture(storage, seal);
  const blob = JSON.stringify({ v: 1, iv: Buffer.alloc(12).toString('base64'), tag: Buffer.alloc(16).toString('base64'), data: 'AAAA' });
  const otherKeyring = createSealIdentity(Buffer.alloc(32, 7));

  await assert.rejects(local.signFinalize({ ...input, sealIdentity: { ...seal, encryptedPrivateKey: blob } }), code('SIGN_SEAL_UNAVAILABLE'));
  await assert.rejects(local.signFinalize({ ...input, sealIdentity: otherKeyring }), code('SIGN_SEAL_UNAVAILABLE'));
  await assert.rejects(local.signFinalize({ ...input, sealIdentity: undefined }), code('SIGN_SEAL_UNAVAILABLE'));
  // A blob that is not the platform format at all is refused by the schema.
  await assert.rejects(local.signFinalize({ ...input, sealIdentity: { ...seal, encryptedPrivateKey: 'texto' } }), code('SIGN_INPUT_INVALID'));
  assert.deepEqual(await existing(outputsAndReceipts(input)), []);
});

test('a thumbnail is written once to its key and another source on that key conflicts', async () => {
  const { key } = officeKeys();
  const pdf = await sourcePdfBytes();
  const source = { key: key(), sha256: sha256(pdf) };
  await storage.store(source.key, pdf);
  const outputKey = key('.jpg');

  const first = await local.signThumbnail({ source, outputKey });
  const bytes = await storage.read(outputKey);
  assert.ok(bytes);
  assert.deepEqual([...bytes.subarray(0, 2)], [0xff, 0xd8]);
  assert.deepEqual(first, { key: outputKey, sha256: sha256(bytes), byteSize: bytes.byteLength });

  const writes = storage.writes.length;
  assert.deepEqual(await local.signThumbnail({ source, outputKey }), first);
  assert.deepEqual(storage.writes.slice(writes), []);

  const otherPdf = await sourcePdfBytes('Outro documento');
  const other = { key: key(), sha256: sha256(otherPdf) };
  await storage.store(other.key, otherPdf);
  await assert.rejects(local.signThumbnail({ source: other, outputKey }), code('SIGN_OUTPUT_CONFLICT'));
  assert.deepEqual(await storage.read(outputKey), bytes);

  await assert.rejects(local.signThumbnail({ source, outputKey: source.key }), code('SIGN_INPUT_INVALID'));
  await assert.rejects(local.signThumbnail({ source, outputKey: officeKeys().key('.jpg') }), code('SIGN_INPUT_INVALID'));
  await assert.rejects(local.signThumbnail({ source: { ...source, sha256: 'c'.repeat(64) }, outputKey: key('.jpg') }), code('SIGN_INPUT_INVALID'));
});

// A receipt-less destination is taken as soon as it holds any byte, whatever its size.
test('a foreign object larger than the output limit on a thumbnail key is a conflict', async () => {
  const { key } = officeKeys();
  const pdf = await sourcePdfBytes();
  const source = { key: key(), sha256: sha256(pdf) };
  await storage.store(source.key, pdf);
  const outputKey = key('.jpg');
  const foreign = Buffer.alloc(300 * 1024, 1);
  await storage.store(outputKey, foreign);

  await assert.rejects(local.signThumbnail({ source, outputKey }), code('SIGN_OUTPUT_CONFLICT'));
  assert.deepEqual(await storage.read(outputKey), foreign);
});

test('a deadline already past times out without touching storage', async () => {
  const { input } = await finalizeFixture(storage, seal);
  const processor = createNodeSignProcessor(Date.now() - 1);
  const writes = storage.writes.length;

  await assert.rejects(processor.signFinalize(input), code('SIGN_TIMEOUT'));
  await assert.rejects(processor.signSealIdentity(), code('SIGN_TIMEOUT'));
  await assert.rejects(processor.signVerifyPdf({ source: { kind: 'inline', bytes: await sourcePdfBytes() } }), code('SIGN_TIMEOUT'));
  assert.deepEqual(storage.writes.slice(writes), []);
});

test('a deadline reached during a read times out and the operation writes nothing afterwards', async () => {
  const { input } = await finalizeFixture(storage, seal);
  const hold = storage.holdReads(input.sourcePdfKey);
  const processor = createNodeSignProcessor(Date.now() + 200);
  const writes = storage.writes.length;

  const finalize = processor.signFinalize(input);
  // On a slow machine the deadline may pass before the read starts; either way it must time out.
  await Promise.race([hold.reached, finalize.catch(() => undefined)]);
  await assert.rejects(finalize, code('SIGN_TIMEOUT'));
  hold.release();
  // Let the abandoned operation observe the release and stop.
  for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(storage.writes.slice(writes), []);
  assert.deepEqual(await existing(outputsAndReceipts(input)), []);
});

test('the RPC deadline aborts the call and rejects with SIGN_TIMEOUT', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let signal: AbortSignal | undefined;
  const call = withSignRpcDeadline((abort) => {
    signal = abort;
    return new Promise<never>(() => undefined);
  });
  const rejection = assert.rejects(call, code('SIGN_TIMEOUT'));
  t.mock.timers.tick(SIGN_RPC_MS - 1);
  assert.equal(signal?.aborted, false);
  t.mock.timers.tick(1);
  await rejection;
  assert.equal(signal?.aborted, true);
  assert.ok(signal.reason instanceof SignProcessorError);
});

test('receipt keys live beside their output and are distinct per output', () => {
  const { key } = officeKeys();
  const output = key();
  const receipt = signOutputReceiptKey(output);

  assert.equal(receipt.slice(0, receipt.lastIndexOf('/')), output.slice(0, output.lastIndexOf('/')));
  assert.match(receipt, /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.signmeta$/);
  assert.equal(signOutputReceiptKey(output), receipt);
  assert.notEqual(signOutputReceiptKey(key()), receipt);
  assert.throws(() => signOutputReceiptKey(receipt), code('SIGN_INPUT_INVALID'));
  assert.throws(() => signOutputReceiptKey('../fora.pdf'), code('SIGN_INPUT_INVALID'));
});

test('on the Cloudflare runtime without a processor binding the client reports it unavailable', async (t) => {
  process.env.K5_RUNTIME = 'cloudflare';
  t.after(() => { delete process.env.K5_RUNTIME; });

  await assert.rejects(signSealIdentity(), code('SIGN_PROCESSOR_UNAVAILABLE'));
});

test('the client runs the local processor and checks its result', async () => {
  const { input } = await finalizeFixture(storage, seal);
  const result = await signFinalize(input);

  const signed = await storage.read(result.signedPdf.key);
  assert.ok(signed);
  assert.equal(result.signedPdf.sha256, sha256(signed));
  assert.deepEqual(await signFinalize(input), result);
  const verification = await signVerifyPdf({ source: { kind: 'storage', key: result.signedPdf.key } });
  assert.equal(verification.intact, true);
  const pdf = await sourcePdfBytes();
  await assert.rejects(signVerifyPdf({ source: { kind: 'inline', bytes: Buffer.concat([pdf, Buffer.alloc(SIGN_INLINE_PDF_LIMIT)]) } }),
    code('SIGN_INPUT_TOO_LARGE'));
});

// Under tsx, processor.ts's dynamic import loads a second copy of the contract, so the client
// matches the error by name and code rather than by class.
test('the client keeps the code of a failure raised by the local processor', async () => {
  const { input } = await finalizeFixture(storage, seal);
  await assert.rejects(signFinalize({ ...input, sourcePdfKey: officeKeys(input.sourcePdfKey.split('/')[0]).key() }),
    code('SIGN_OBJECT_NOT_FOUND'));
  await assert.rejects(signVerifyPdf({
    source: { kind: 'inline', bytes: await sourcePdfBytes() },
    trustStore: ['-----BEGIN CERTIFICATE-----\nQUJDREVGR0g=\n-----END CERTIFICATE-----\n'],
  }), code('SIGN_INPUT_INVALID'));
  const { key } = officeKeys();
  await assert.rejects(signThumbnail({ source: { key: key(), sha256: '0'.repeat(64) }, outputKey: key('.jpg') }),
    code('SIGN_OBJECT_NOT_FOUND'));
});
