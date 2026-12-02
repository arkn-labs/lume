// Signum only: no upstream file. SignuDoc checked a file by looking up its
// SHA-256 in the database (src/lib/verify.ts); verify-cms.ts is new in the
// port. These cases cover verifyPdfSignatures: integrity, trust in the
// certificate, the unsigned bytes at the end, and the document timestamp.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';

import { PDFDocument, StandardFonts } from 'pdf-lib';

import { fillSignature, findSignatures } from '../src/lib/sign/engine/pdf-incremental';
import { addLongTermValidation, createValidationFetch, resetValidationCache } from '../src/lib/sign/engine/pdf-ltv';
import { prepareRevisionZero, prepareSignerRevision } from '../src/lib/sign/engine/pdf-revision';
import {
  buildCadesSignature,
  createSelfSignedSealIdentity,
  requestDocumentTimestamp,
  saveSealedPdf,
  sha256Hex,
  type SealIdentity,
} from '../src/lib/sign/engine/pdf-seal';
import { verifyPdfSignatures, type PdfVerification } from '../src/lib/sign/engine/verify-cms';
import { ICP_BRASIL_OIDS, icpBrasilCpfRecord, startTestPki, type TestPki } from './support/sign-pki';

const localFetch = createValidationFetch({ allowPrivateAddresses: true });

async function makePdf(): Promise<PDFDocument> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);

  page.drawText('Contrato assinado', { font: await pdf.embedFont(StandardFonts.Helvetica), x: 72, y: 700 });

  return pdf;
}

function selfSigned(): SealIdentity {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
    publicKeyEncoding: { format: 'pem', type: 'spki' },
  });

  return createSelfSignedSealIdentity({ commonName: 'Selo de teste', privateKeyPem: privateKey, publicKeyPem: publicKey });
}

async function withPki(body: (pki: TestPki) => Promise<void>) {
  resetValidationCache();

  const pki = await startTestPki();

  try {
    await body(pki);
  } finally {
    await pki.close();
    resetValidationCache();
  }
}

function only(verification: PdfVerification) {
  assert.equal(verification.signatures.length, 1);
  const [signature] = verification.signatures;
  assert.ok(signature?.valid, JSON.stringify(signature));
  return signature;
}

test('an intact sealed PDF is valid', async () => {
  await withPki(async (pki) => {
    const sealed = await saveSealedPdf(await makePdf(), pki.seal, { name: 'Justisia', reason: 'Selo' });
    const verification = await verifyPdfSignatures(sealed);
    const signature = only(verification);

    assert.equal(verification.intact, true);
    assert.equal(verification.unsignedTailBytes, 0);
    assert.equal(verification.sha256, sha256Hex(sealed));
    assert.equal(signature.kind, 'signature');
    assert.equal(signature.revisionEnd, sealed.length);
    // Valid bytes, but nobody said to trust the CA.
    assert.equal(signature.trusted, false);
    assert.equal(signature.timestamped, false);

    const trusted = only(await verifyPdfSignatures(sealed, { trustStore: [pki.caCertificatePem] }));

    assert.equal(trusted.trusted, true);
    // A seal certificate claims no qualified policy.
    assert.equal(trusted.qualified, false);
    // DER entries in the trust store count too.
    assert.equal(only(await verifyPdfSignatures(sealed, { trustStore: [pki.caCertificate] })).trusted, true);
    // Trust is checked at the given time: after the CA's certificates expire, no longer.
    const later = new Date(Date.now() + 2 * 365 * 24 * 60 * 60 * 1000);

    assert.equal(only(await verifyPdfSignatures(sealed, { now: later, trustStore: [pki.caCertificatePem] })).trusted, false);
  });
});

test('a single changed signed byte makes it invalid', async () => {
  const sealed = await saveSealedPdf(await makePdf(), selfSigned(), { name: 'Justisia', reason: 'Selo' });
  const [signature] = findSignatures(sealed);
  // A byte before the signature slot, and one after it: both are covered.
  const positions = [20, signature!.byteRange[2] + 10];

  for (const position of positions) {
    const tampered = Uint8Array.from(sealed);

    tampered[position] ^= 0x01;

    const verification = await verifyPdfSignatures(tampered);

    assert.equal(verification.intact, false, String(position));
    assert.ok(verification.signatures.length > 0, String(position));
    assert.ok(verification.signatures.every((item) => !item.valid), String(position));
  }

  const tampered = Uint8Array.from(sealed);
  tampered[20] ^= 0x01;
  const [problem] = (await verifyPdfSignatures(tampered)).signatures;

  assert.ok(problem && !problem.valid);
  assert.match(problem.problem, /different content/);
});

test('unsigned trailing bytes are reported', async () => {
  const sealed = await saveSealedPdf(await makePdf(), selfSigned(), { name: 'Justisia', reason: 'Selo' });
  const suffix = Buffer.from('\n% acrescentado depois do selo\n', 'latin1');
  const extended = Buffer.concat([Buffer.from(sealed), suffix]);
  const verification = await verifyPdfSignatures(extended);

  // The signature still verifies over what it covers, but the file is not intact.
  only(verification);
  assert.equal(verification.unsignedTailBytes, suffix.length);
  assert.equal(verification.intact, false);
});

test('a self-signed signature is reported as untrusted', async () => {
  const identity = selfSigned();
  const sealed = await saveSealedPdf(await makePdf(), identity, { name: 'Justisia', reason: 'Selo' });

  for (const trustStore of [[], [identity.certificateChainPem[0]!]]) {
    const verification = await verifyPdfSignatures(sealed, { trustStore });
    const signature = only(verification);

    // The bytes are intact; the identity is not established, even with its
    // own certificate listed, since it is not a CA.
    assert.equal(verification.intact, true);
    assert.equal(signature.trusted, false);
    assert.equal(signature.qualified, false);
  }
});

test('a PDF without signatures, or bytes that are not a PDF, is not intact', async () => {
  const unsigned = await (await makePdf()).save();
  const none = await verifyPdfSignatures(unsigned);

  assert.equal(none.intact, false);
  assert.deepEqual(none.signatures, []);
  assert.equal(none.unsignedTailBytes, unsigned.length);

  const garbage = await verifyPdfSignatures(new TextEncoder().encode('isto não é um PDF'));

  assert.equal(garbage.intact, false);
  assert.deepEqual(garbage.signatures, [{ problem: 'Não foi possível ler as assinaturas do PDF.', valid: false }]);
});

test('a signature timestamp and a document timestamp are reported, each against its own trust store', async () => {
  await withPki(async (pki) => {
    const sealed = await saveSealedPdf(await makePdf(), pki.seal, {
      name: 'Justisia',
      reason: 'Selo',
      timestampFetch: localFetch,
      timestampUrl: pki.timestampUrl,
    });

    assert.equal(only(await verifyPdfSignatures(sealed)).timestamped, true);

    const lta = await addLongTermValidation(sealed, {
      fetch: localFetch,
      timestamp: (digest) => requestDocumentTimestamp(digest, pki.timestampUrl, localFetch),
    });

    assert.deepEqual(lta.problems, []);

    const verification = await verifyPdfSignatures(lta.bytes, {
      timestampTrustStore: [pki.caCertificatePem],
      trustStore: [pki.caCertificatePem],
    });
    const kinds = verification.signatures.map((signature) => signature.valid && [signature.kind, signature.trusted]);

    assert.deepEqual(kinds, [['signature', true], ['timestamp', true]]);

    // The DSS before the archive timestamp already holds the TSA's chain and
    // its OCSP answer, so nothing unsigned follows the timestamp. (A DSS-only
    // update after the last signature would be reported as unsigned bytes;
    // how to show that case is still open, plan B1.)
    assert.equal(verification.unsignedTailBytes, 0);
    assert.equal(verification.intact, true);

    // Without the CA in the timestamp store, the timestamp is valid but untrusted.
    const untrusted = await verifyPdfSignatures(lta.bytes, { trustStore: [pki.caCertificatePem] });

    assert.deepEqual(untrusted.signatures.map((signature) => signature.valid && [signature.kind, signature.trusted]), [
      ['signature', true],
      ['timestamp', false],
    ]);
  });
});

test("an ICP-Brasil signer's revision is qualified only with its CA configured", async () => {
  await withPki(async (pki) => {
    const signer = pki.issueSigner({
      altNames: [{ oid: ICP_BRASIL_OIDS.cpf, value: icpBrasilCpfRecord('12345678909') }],
      commonName: 'MARIA DA SILVA:12345678909',
      policies: ['2.16.76.1.2.1.51'],
    });
    const source = await (await makePdf()).save();
    const prepared = await prepareSignerRevision(await prepareRevisionZero(source), {
      fields: [],
      images: new Map(),
      signature: { fieldName: 'Maria da Silva', signingTime: new Date() },
    });
    const [slot] = findSignatures(prepared.bytes);
    const covered = Buffer.concat([
      Buffer.from(prepared.bytes.subarray(0, slot!.byteRange[1])),
      Buffer.from(prepared.bytes.subarray(slot!.byteRange[2], slot!.byteRange[2] + slot!.byteRange[3])),
    ]);
    const signed = fillSignature(prepared.bytes, Buffer.from(await buildCadesSignature(covered, signer)));

    const withCa = only(await verifyPdfSignatures(signed, { trustStore: [pki.caCertificatePem] }));
    const withoutCa = only(await verifyPdfSignatures(signed));

    assert.deepEqual([withCa.trusted, withCa.qualified], [true, true]);
    assert.deepEqual([withoutCa.trusted, withoutCa.qualified], [false, false]);
  });
});
