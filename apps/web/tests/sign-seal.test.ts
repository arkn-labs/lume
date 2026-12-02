// Port of SignuDoc's src/lib/services/pdf-seal.test.ts (base 1df503d).
// Signum changes: the stand-in TSA that sent an unsigned token is replaced by
// the test CA's TSA (tests/support/sign-pki.ts), whose tokens are signed,
// because the engine now verifies the token's signature; the loopback fetch is
// injected explicitly; errors from the TSA arrive as PdfTimestampError. Added:
// a token with a broken signature, the default guarded fetch, a key that does
// not match the certificate, and the pt-BR seal metadata.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

import forge from 'node-forge';
import { PDFAcroSignature, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts } from 'pdf-lib';

import { createValidationFetch } from '../src/lib/sign/engine/pdf-ltv';
import {
  buildCadesSignature,
  createSelfSignedSealIdentity,
  PdfSealError,
  PdfTimestampError,
  saveSealedPdf,
  SEAL_TEST_OIDS,
  sealIdentityFromPkcs12,
  type SealIdentity,
} from '../src/lib/sign/engine/pdf-seal';
import { startTestPki, type TestPki } from './support/sign-pki';

const run = promisify(execFile);
const localFetch = createValidationFetch({ allowPrivateAddresses: true });

function makeIdentity(): SealIdentity {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
    publicKeyEncoding: { format: 'pem', type: 'spki' },
  });

  return createSelfSignedSealIdentity({
    commonName: 'Selo de teste',
    organization: 'Harbour & Finch',
    privateKeyPem: privateKey,
    publicKeyPem: publicKey,
  });
}

async function makePdf(): Promise<PDFDocument> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);

  page.drawText('Signed agreement', {
    font: await pdf.embedFont(StandardFonts.Helvetica),
    x: 72,
    y: 700,
  });

  return pdf;
}

async function hasPdfsig(): Promise<boolean> {
  try {
    await run('pdfsig', ['-v']);
    return true;
  } catch {
    return false;
  }
}

async function withPki(body: (pki: TestPki) => Promise<void>) {
  const pki = await startTestPki();
  try {
    await body(pki);
  } finally {
    await pki.close();
  }
}

/**
 * The signature sits in a slot of fixed size, filled up with zeros. Where it
 * ends is in its own header: a tag, then its length. Cutting the zeros off
 * the end instead also cuts into a signature that happens to end in one,
 * which about one in sixteen does.
 */
function withoutPadding(slot: Buffer): Buffer {
  const first = slot[1]!;
  const lengthBytes = first < 0x80 ? 0 : first & 0x7f;
  const length = lengthBytes === 0 ? first : slot.readUIntBE(2, lengthBytes);

  return slot.subarray(0, 2 + lengthBytes + length);
}

/** Checks the CMS signature the way a reader would, without poppler. */
function verifyByteRange(sealed: Uint8Array) {
  const text = Buffer.from(sealed).toString('latin1');
  const match = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/.exec(text);

  assert.ok(match, 'the seal has a byte range');

  const [a, b, c, d] = match.slice(1).map(Number) as [number, number, number, number];
  const signedContent = Buffer.concat([
    Buffer.from(sealed.subarray(a, a + b)),
    Buffer.from(sealed.subarray(c, c + d)),
  ]);
  const cms = forge.asn1.fromDer(
    withoutPadding(Buffer.from(text.slice(a + b + 1, c - 1), 'hex')).toString('binary'),
  );
  const message = forge.pkcs7.messageFromAsn1(cms) as unknown as {
    rawCapture: { authenticatedAttributes: forge.asn1.Asn1[] };
  };
  const digestAttribute = message.rawCapture.authenticatedAttributes.find(
    (attribute) =>
      forge.asn1.derToOid((attribute.value as forge.asn1.Asn1[])[0]!.value as string) === SEAL_TEST_OIDS.messageDigest,
  );
  const digest = ((digestAttribute!.value as forge.asn1.Asn1[])[1]!.value as forge.asn1.Asn1[])[0]!.value as string;

  assert.equal(
    Buffer.from(digest, 'binary').toString('hex'),
    forge.md.sha256.create().update(signedContent.toString('binary')).digest().toHex(),
  );

  return { a, b, c, d };
}

test('a sealed PDF verifies, and any change to it is detected', async (t) => {
  const identity = makeIdentity();
  const sealed = await saveSealedPdf(await makePdf(), identity, {
    name: 'Justisia',
    reason: 'Selo de integridade do documento na Justisia',
  });

  verifyByteRange(sealed);

  if (!(await hasPdfsig())) {
    t.diagnostic('pdfsig is not installed; skipped the poppler check');
    return;
  }

  const directory = await mkdtemp(path.join(os.tmpdir(), 'seal-'));

  try {
    const original = path.join(directory, 'sealed.pdf');

    await writeFile(original, sealed);

    const { stdout } = await run('pdfsig', ['-nocert', original]);

    assert.match(stdout, /Signature Validation: Signature is Valid\./);
    assert.match(stdout, /Signature Type: ETSI\.CAdES\.detached/);
    assert.match(stdout, /Total document signed/);

    // Change one byte of the page text and the seal must fail.
    const tampered = Buffer.from(sealed);
    const position = tampered.indexOf('Signed agreement');
    const changed = path.join(directory, 'tampered.pdf');

    if (position === -1) {
      tampered[10] = tampered[10] === 0x41 ? 0x42 : 0x41;
    } else {
      tampered[position] = 0x58;
    }

    await writeFile(changed, tampered);

    const result = await run('pdfsig', ['-nocert', changed]).catch(
      (error: { stdout?: string }) => ({ stdout: error.stdout ?? '' }),
    );

    assert.doesNotMatch(result.stdout, /Signature Validation: Signature is Valid\./);
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
});

test('the seal names its field and keeps accented metadata', async () => {
  const sealed = await saveSealedPdf(await makePdf(), makeIdentity(), {
    location: 'São Paulo',
    name: 'Justisia',
    reason: 'Certificado de auditoria — conclusão',
  });
  const document = await PDFDocument.load(sealed, { updateMetadata: false });
  const [field] = document.catalog.getAcroForm()!.getAllFields()
    .map(([acroField]) => acroField)
    .filter((acroField) => acroField instanceof PDFAcroSignature);
  const value = field!.dict.lookup(PDFName.of('V'), PDFDict);
  const text = (key: string) => value.lookup(PDFName.of(key), PDFString, PDFHexString).decodeText();

  assert.equal(field!.getPartialName(), 'Selo da Justisia');
  assert.equal(text('Reason'), 'Certificado de auditoria — conclusão');
  assert.equal(text('Location'), 'São Paulo');
});

test('a timestamp token from the service is stored with the signature', async () => {
  await withPki(async (pki) => {
    const cms = await buildCadesSignature(new Uint8Array([1, 2, 3]), makeIdentity(), {
      timestampFetch: localFetch,
      timestampUrl: pki.timestampUrl,
    });
    const der = Buffer.from(cms).toString('binary');

    assert.equal(pki.state.lastTimestampContentType, 'application/timestamp-query');
    assert.ok(der.includes(forge.asn1.oidToDer(SEAL_TEST_OIDS.timeStampToken).getBytes()), 'the token attribute is present');
  });
});

test('a timestamp token for some other request is refused', async () => {
  await withPki(async (pki) => {
    pki.state.timestampTamper = 'imprint';

    await assert.rejects(
      buildCadesSignature(new Uint8Array([1, 2, 3]), makeIdentity(), {
        timestampFetch: localFetch,
        timestampUrl: pki.timestampUrl,
      }),
      (error: unknown) =>
        error instanceof PdfTimestampError &&
        error.cause instanceof PdfSealError &&
        /does not answer this request/.test(error.cause.message),
    );
  });
});

test('a timestamp token whose signature does not verify is refused', async () => {
  await withPki(async (pki) => {
    pki.state.timestampTamper = 'signature';

    await assert.rejects(
      buildCadesSignature(new Uint8Array([1, 2, 3]), makeIdentity(), {
        timestampFetch: localFetch,
        timestampUrl: pki.timestampUrl,
      }),
      (error: unknown) =>
        error instanceof PdfTimestampError &&
        error.cause instanceof Error &&
        /assinatura ou o certificado do carimbo do tempo é inválido/.test(error.cause.message),
    );
    assert.equal(pki.state.timestampRequests, 1);
  });
});

test('without an injected fetch the TSA on this machine is not called', async () => {
  await withPki(async (pki) => {
    await assert.rejects(
      buildCadesSignature(new Uint8Array([1, 2, 3]), makeIdentity(), { timestampUrl: pki.timestampUrl }),
      PdfTimestampError,
    );
    assert.equal(pki.state.timestampRequests, 0);
  });
});

test('a private key that does not match the seal certificate is refused', async () => {
  const identity = makeIdentity();
  const other = makeIdentity();

  await assert.rejects(
    buildCadesSignature(new Uint8Array([1]), {
      certificateChainPem: identity.certificateChainPem,
      privateKeyPem: other.privateKeyPem,
    }),
    (error: unknown) => error instanceof PdfSealError && /não corresponde ao certificado/.test(error.message),
  );
});

test('a PKCS#12 bundle from a certificate authority can be used', () => {
  const identity = makeIdentity();
  const key = forge.pki.privateKeyFromPem(identity.privateKeyPem);
  const certificate = forge.pki.certificateFromPem(identity.certificateChainPem[0]!);
  const p12 = forge.pkcs12.toPkcs12Asn1(key, [certificate], 'secret', { algorithm: '3des' });
  const bytes = new Uint8Array(Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary'));
  const parsed = sealIdentityFromPkcs12(bytes, 'secret');

  assert.equal(parsed.certificateChainPem.length, 1);
  assert.match(parsed.privateKeyPem, /PRIVATE KEY/);
  assert.throws(() => sealIdentityFromPkcs12(bytes, 'wrong'));
});
