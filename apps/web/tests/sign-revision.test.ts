// Port of SignuDoc's src/lib/services/pdf-revision.test.ts (base 1df503d),
// which also covers signer-cms.ts. Signum changes: FieldRecord comes from
// engine/types.ts; the TSA calls get the loopback fetch; a signature counts
// as qualified only when it chains to a configured CA, so the qualified cases
// pass the test CA as trust store, and the refusal message is the pt-BR one.
// Added: ICP-Brasil policy OIDs 2.16.76.1.2.*, CPF/CNPJ from the
// subjectAltName otherNames, and a policy OID without a trusted chain, which
// must not count as qualified.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { constants, createHash, generateKeyPairSync, sign, verify } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';

import { algorithm, contextTag, der, encode, encodeSmallInteger } from '../src/lib/sign/engine/der';
import { fillSignature, findSignatures } from '../src/lib/sign/engine/pdf-incremental';
import {
  addLongTermValidation,
  createValidationFetch,
  describePadesLevel,
  parseCertificate,
  resetValidationCache,
} from '../src/lib/sign/engine/pdf-ltv';
import { prepareRevisionZero, prepareSignerRevision, SIGNER_SIGNATURE_BYTES } from '../src/lib/sign/engine/pdf-revision';
import { buildCadesSignature, requestDocumentTimestamp } from '../src/lib/sign/engine/pdf-seal';
import {
  addSignatureTimestamp,
  assembleSignedData,
  buildSignedAttributes,
  certificateHolderNames,
  certificateMatchesName,
  checkSignerSignature,
  CMS_OIDS,
  ecdsaSignatureAsDer,
  isQualifiedSignatureCertificate,
  SignerSignatureError,
} from '../src/lib/sign/engine/signer-cms';
import type { FieldRecord } from '../src/lib/sign/engine/types';
import { ICP_BRASIL_OIDS, icpBrasilCpfRecord, startTestPki, type TestPki } from './support/sign-pki';

const run = promisify(execFile);
const localFetch = createValidationFetch({ allowPrivateAddresses: true });
const now = Math.floor(Date.now() / 1000);
const QUALIFIED_REFUSAL = /deve indicar uma política qualificada e encadear até uma AC configurada como confiável/;

async function makeSource(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);

  for (const label of ['Page one', 'Page two']) {
    pdf.addPage([612, 792]).drawText(label, { font, x: 72, y: 720 });
  }

  return pdf.save();
}

function field(overrides: Partial<FieldRecord> & Pick<FieldRecord, 'id'>): FieldRecord {
  return {
    height: 0.05,
    page: 1,
    signerId: 'signer-1',
    submittedAt: now,
    type: 'text',
    width: 0.3,
    x: 0.1,
    y: 0.1,
    ...overrides,
  };
}

const aliceFields = [
  field({ id: 'a-sign', inputMethod: 'typed', type: 'signature', value: 'Alice Example', y: 0.7 }),
  field({ id: 'a-text', type: 'text', value: 'Compradora sênior', y: 0.8 }),
  field({ checked: true, id: 'a-check', type: 'checkbox', width: 0.03, y: 0.85 }),
];
const bobFields = [
  field({ id: 'b-sign', inputMethod: 'typed', page: 2, signerId: 'signer-2', type: 'signature', value: 'Bob Example', y: 0.7 }),
  field({ id: 'b-date', page: 2, signerId: 'signer-2', type: 'date', value: '14/11/2026', y: 0.8 }),
];

function coveredBytes(prepared: { bytes: Uint8Array }) {
  const [signature] = findSignatures(prepared.bytes).slice(-1);
  return Buffer.concat([
    Buffer.from(prepared.bytes.subarray(0, signature!.byteRange[1])),
    Buffer.from(prepared.bytes.subarray(signature!.byteRange[2], signature!.byteRange[2] + signature!.byteRange[3])),
  ]);
}

/** Signs a prepared revision the way a provider would, and fills it in. */
async function signRevision(
  prepared: { bytes: Uint8Array; digest: Buffer },
  signer: { certificateChainPem: string[]; privateKeyPem: string },
  {
    level = 'qualified',
    timestampUrl = null,
    trustStore = [],
  }: { level?: 'advanced' | 'qualified'; timestampUrl?: string | null; trustStore?: string[] } = {},
) {
  const covered = coveredBytes(prepared);

  assert.deepEqual(createHash('sha256').update(covered).digest(), prepared.digest);

  let cms: Buffer = Buffer.from(await buildCadesSignature(covered, signer));

  if (timestampUrl) {
    cms = await addSignatureTimestamp(cms, (imprint) => requestDocumentTimestamp(imprint, timestampUrl, localFetch));
  }

  const checked = checkSignerSignature(cms, prepared.digest, { level, trustStore });

  return { bytes: fillSignature(prepared.bytes, cms), checked };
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

async function pdfsig(bytes: Uint8Array): Promise<string | null> {
  try {
    await run('pdfsig', ['-v']);
  } catch {
    return null;
  }

  const directory = await mkdtemp(path.join(os.tmpdir(), 'revision-'));

  try {
    const file = path.join(directory, 'signed.pdf');

    await writeFile(file, bytes);

    const { stdout } = await run('pdfsig', ['-nocert', file]).catch(
      (error: { stdout?: string }) => ({ stdout: error.stdout ?? '' }),
    );

    return stdout;
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}

test("each signer's revision keeps the signatures before it valid", async (t) => {
  await withPki(async (pki) => {
    const trustStore = [pki.caCertificatePem];
    const alice = pki.issueSigner({ commonName: 'Alice Example', qualified: true });
    const bob = pki.issueSigner({ commonName: 'Bob Example', qualified: true });
    const revisionZero = await prepareRevisionZero(await makeSource());
    const first = await signRevision(
      await prepareSignerRevision(revisionZero, {
        fields: aliceFields,
        images: new Map(),
        signature: {
          fieldName: 'Alice Example (signatário 1)',
          name: 'Alice Example',
          reason: 'Assinado na Justisia',
          signingTime: new Date(),
        },
      }),
      alice,
      { timestampUrl: pki.timestampUrl, trustStore },
    );

    assert.equal(first.checked.qualified, true);
    assert.equal(first.checked.trusted, true);
    assert.equal(first.checked.timestamped, true);
    assert.match(first.checked.subject, /Alice Example/);

    // The first revision is the file it was made from, with more after it.
    assert.deepEqual(Buffer.from(first.bytes.subarray(0, revisionZero.length)), Buffer.from(revisionZero));

    const second = await signRevision(
      await prepareSignerRevision(first.bytes, {
        fields: bobFields,
        images: new Map(),
        signature: { fieldName: 'Bob Example (signatário 2)', name: 'Bob Example', signingTime: new Date() },
      }),
      bob,
      { trustStore },
    );

    assert.deepEqual(Buffer.from(second.bytes.subarray(0, first.bytes.length)), Buffer.from(first.bytes));

    const signatures = findSignatures(second.bytes);

    assert.equal(signatures.length, 2);
    assert.equal(signatures[0]!.subFilter, 'ETSI.CAdES.detached');
    // The second signature covers the whole file.
    assert.equal(signatures[1]!.byteRange[2] + signatures[1]!.byteRange[3], second.bytes.length);

    // The values are on the pages as locked annotations, and the signature
    // widgets show each signer's signature.
    const loaded = await PDFDocument.load(second.bytes);
    const annotations = loaded.getPages().map((page) => page.node.Annots()?.size() ?? 0);

    assert.deepEqual(annotations, [3, 2]);
    assert.equal(loaded.getPageCount(), 2);

    const fields = loaded.getForm().getFields();

    assert.deepEqual(fields.map((item) => item.getName()), ['Alice Example (signatário 1)', 'Bob Example (signatário 2)']);

    for (const item of fields) {
      assert.ok(item.acroField.getWidgets()[0]!.dict.get(PDFName.of('AP')), 'the signature widget has an appearance');
    }

    // Then the install's long-term validation on top: B-LTA.
    const finished = await addLongTermValidation(second.bytes, {
      fetch: localFetch,
      timestamp: (digest) => requestDocumentTimestamp(digest, pki.timestampUrl, localFetch),
    });

    assert.deepEqual(finished.problems, []);
    assert.equal(await describePadesLevel(finished.bytes), 'B-LTA');

    const report = await pdfsig(finished.bytes);

    if (report === null) {
      t.diagnostic('pdfsig is not installed; skipped the poppler check');
      return;
    }

    assert.equal(report.match(/Signature Validation: Signature is Valid\./g)?.length, 2, report);
    assert.match(report, /Signer Certificate Common Name: Alice Example/);
    assert.match(report, /Signer Certificate Common Name: Bob Example/);
  });
});

test('a field on a page the document does not have is refused', async () => {
  await assert.rejects(
    prepareSignerRevision(await prepareRevisionZero(await makeSource()), {
      fields: [field({ id: 'lost', page: 3, value: 'x' })],
      images: new Map(),
      signature: { fieldName: 'Alice', signingTime: new Date() },
    }),
    /O campo lost aponta para a página 3, que não existe/,
  );
});

test('a signature for other content, or by another key, is refused', async () => {
  await withPki(async (pki) => {
    const alice = pki.issueSigner({ commonName: 'Alice Example', qualified: true });
    const revisionZero = await prepareRevisionZero(await makeSource());
    const prepared = await prepareSignerRevision(revisionZero, {
      fields: aliceFields,
      images: new Map(),
      signature: { fieldName: 'Alice', signingTime: new Date() },
    });
    const otherContent = Buffer.from(await buildCadesSignature(Buffer.from('something else'), alice));

    assert.throws(() => checkSignerSignature(otherContent, prepared.digest, { level: 'advanced' }), /different content/);

    // Alice's certificate with Bob's key.
    const bob = pki.issueSigner({ commonName: 'Bob Example' });
    const covered = coveredBytes(prepared);

    // The engine now refuses to build it at all.
    await assert.rejects(
      buildCadesSignature(covered, { certificateChainPem: alice.certificateChainPem, privateKeyPem: bob.privateKeyPem }),
      /não corresponde ao certificado/,
    );

    // A provider could still send one: Alice's certificate, Bob's signature.
    const signedAttributes = buildSignedAttributes({ certificate: alice.certificate, contentDigest: prepared.digest });
    const forged = assembleSignedData({
      certificates: [alice.certificate, pki.caCertificate],
      signature: sign('sha256', signedAttributes, bob.privateKeyPem),
      signatureAlgorithm: algorithm(CMS_OIDS.sha256WithRsa),
      signedAttributes,
    });

    assert.throws(() => checkSignerSignature(forged, prepared.digest, { level: 'advanced' }), /does not verify/);
  });
});

test('a qualified signature needs a qualified certificate', async () => {
  await withPki(async (pki) => {
    const plain = pki.issueSigner({ commonName: 'Carol Example' });
    const prepared = await prepareSignerRevision(await prepareRevisionZero(await makeSource()), {
      fields: aliceFields,
      images: new Map(),
      signature: { fieldName: 'Carol', signingTime: new Date() },
    });

    await assert.rejects(
      signRevision(prepared, plain, { level: 'qualified', trustStore: [pki.caCertificatePem] }),
      (error: unknown) => error instanceof SignerSignatureError && QUALIFIED_REFUSAL.test(error.message),
    );

    const advanced = await signRevision(prepared, plain, { level: 'advanced', trustStore: [pki.caCertificatePem] });

    assert.equal(advanced.checked.qualified, false);
    assert.equal(advanced.checked.trusted, true);
  });
});

test('a qualified certificate counts as qualified only when it chains to a configured CA', async () => {
  await withPki(async (pki) => {
    const qualified = pki.issueSigner({ commonName: 'Alice Example', qualified: true });
    const prepared = await prepareSignerRevision(await prepareRevisionZero(await makeSource()), {
      fields: aliceFields,
      images: new Map(),
      signature: { fieldName: 'Alice', signingTime: new Date() },
    });
    const otherCa = await startTestPki();

    try {
      for (const trustStore of [[], [otherCa.caCertificatePem]]) {
        await assert.rejects(
          signRevision(prepared, qualified, { level: 'qualified', trustStore }),
          (error: unknown) => error instanceof SignerSignatureError && QUALIFIED_REFUSAL.test(error.message),
        );

        const advanced = await signRevision(prepared, qualified, { level: 'advanced', trustStore });

        assert.equal(advanced.checked.trusted, false);
        assert.equal(advanced.checked.qualified, false);
      }
    } finally {
      await otherCa.close();
    }
  });
});

test('an ICP-Brasil certificate is qualified with a trusted chain, and names its CPF and CNPJ', async () => {
  await withPki(async (pki) => {
    const signer = pki.issueSigner({
      altNames: [
        { oid: ICP_BRASIL_OIDS.cpf, value: icpBrasilCpfRecord('12345678909') },
        { oid: ICP_BRASIL_OIDS.cnpj, value: '11222333000181' },
      ],
      commonName: 'MARIA DA SILVA:12345678909',
      policies: ['2.16.76.1.2.1.51'],
    });
    const prepared = await prepareSignerRevision(await prepareRevisionZero(await makeSource()), {
      fields: aliceFields,
      images: new Map(),
      signature: { fieldName: 'Maria', signingTime: new Date() },
    });
    const { checked } = await signRevision(prepared, signer, { level: 'qualified', trustStore: [pki.caCertificatePem] });

    assert.equal(checked.qualified, true);
    assert.equal(checked.trusted, true);
    assert.equal(checked.cpf, '12345678909');
    assert.equal(checked.cnpj, '11222333000181');
    assert.equal(isQualifiedSignatureCertificate(checked.certificate), true);
    assert.deepEqual(checked.certificate.certificatePolicies, ['2.16.76.1.2.1.51']);

    // Any policy under 2.16.76.1.2 is an ICP-Brasil signing policy; others are not.
    for (const [policy, expected] of [
      ['2.16.76.1.2.3.4', true],
      ['2.16.76.1.2.101.1', true],
      ['2.16.76.1.3.1', false],
      ['2.16.76.1.20.1', false],
      ['1.2.3.4', false],
    ] as const) {
      const certificate = parseCertificate(pki.issueSigner({ commonName: 'Teste', policies: [policy] }).certificate);

      assert.equal(isQualifiedSignatureCertificate(certificate), expected, policy);
    }
  });
});

test('an ICP-Brasil policy OID without a trusted chain does not count as qualified', async () => {
  await withPki(async (pki) => {
    const signer = pki.issueSigner({
      altNames: [{ oid: ICP_BRASIL_OIDS.cpf, value: icpBrasilCpfRecord('12345678909') }],
      commonName: 'MARIA DA SILVA:12345678909',
      policies: ['2.16.76.1.2.1.51'],
    });
    const prepared = await prepareSignerRevision(await prepareRevisionZero(await makeSource()), {
      fields: aliceFields,
      images: new Map(),
      signature: { fieldName: 'Maria', signingTime: new Date() },
    });

    await assert.rejects(
      signRevision(prepared, signer, { level: 'qualified' }),
      (error: unknown) => error instanceof SignerSignatureError && QUALIFIED_REFUSAL.test(error.message),
    );

    const { checked } = await signRevision(prepared, signer, { level: 'advanced' });

    assert.equal(checked.trusted, false);
    assert.equal(checked.qualified, false);
    // The certificate's identifiers are still reported for the record.
    assert.equal(checked.cpf, '12345678909');
  });
});

test('a signature timestamp counts only when it is for the signature and verifies', async () => {
  await withPki(async (pki) => {
    const alice = pki.issueSigner({ commonName: 'Alice Example' });
    const prepared = await prepareSignerRevision(await prepareRevisionZero(await makeSource()), {
      fields: aliceFields,
      images: new Map(),
      signature: { fieldName: 'Alice', signingTime: new Date() },
    });
    const plain = Buffer.from(await buildCadesSignature(coveredBytes(prepared), alice));
    const timestampCount = (cms: Buffer) =>
      cms.toString('latin1').split(
        // The timeStampToken attribute's OID, as DER.
        Buffer.from('060b2a864886f70d010910020e', 'hex').toString('latin1'),
      ).length - 1;
    const check = (cms: Buffer) => checkSignerSignature(cms, prepared.digest, { level: 'advanced' });
    const timestamp = (imprint: Buffer) => requestDocumentTimestamp(imprint, pki.timestampUrl, localFetch);

    // An empty timestamp attribute, a token for another signature, and
    // something that is not a token at all.
    const empty = await addSignatureTimestamp(plain, async () => Buffer.alloc(0));
    const otherSignature = await addSignatureTimestamp(plain, () => timestamp(Buffer.alloc(32, 7)));
    const notAToken = await addSignatureTimestamp(plain, async () => Buffer.from('3000', 'hex'));

    for (const cms of [plain, empty, otherSignature, notAToken]) {
      assert.equal(check(cms).timestamped, false);
    }

    // Each is replaced by a real one, and only one is left.
    for (const cms of [empty, otherSignature, notAToken]) {
      const repaired = await addSignatureTimestamp(cms, timestamp);

      assert.equal(check(repaired).timestamped, true);
      assert.equal(timestampCount(repaired), 1);

      // One that checks out is kept as it is.
      const again = await addSignatureTimestamp(repaired, () => {
        throw new Error('A good timestamp is not replaced.');
      });

      assert.deepEqual(again, repaired);
    }
  });
});

test('raw ECDSA r and s are encoded, even when they start like a SEQUENCE', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const data = Buffer.from('signed attributes');
  const raw = sign('sha256', data, { dsaEncoding: 'ieee-p1363', key: privateKey });
  const asDer = ecdsaSignatureAsDer(raw);

  assert.ok(verify('sha256', data, { dsaEncoding: 'der', key: publicKey }, asDer));

  // A signature already in DER is left alone.
  const alreadyDer = sign('sha256', data, { dsaEncoding: 'der', key: privateKey });

  assert.deepEqual(ecdsaSignatureAsDer(alreadyDer), alreadyDer);

  // 64 raw bytes whose first two read as a 62-byte SEQUENCE.
  const lookalike = Buffer.concat([Buffer.from([0x30, 0x3e, 0x04, 0x3c]), Buffer.alloc(60, 0x11)]);
  const encoded = ecdsaSignatureAsDer(lookalike);

  assert.notDeepEqual(encoded, lookalike);
  assert.deepEqual(
    encoded,
    Buffer.concat([
      Buffer.from([0x30, 0x44, 0x02, 0x20]),
      lookalike.subarray(0, 32),
      Buffer.from([0x02, 0x20]),
      lookalike.subarray(32),
    ]),
  );
});

test('a certificate matches the name a signer was sent the document under', async () => {
  await withPki(async (pki) => {
    const plain = parseCertificate(pki.issueSigner({ commonName: 'Alice Example' }).certificate);
    const national = parseCertificate(
      pki.issueSigner({ commonName: 'MÄNNIK,MARI-LIIS,47101010033', givenName: 'MARI-LIIS', surname: 'MÄNNIK' }).certificate,
    );

    assert.deepEqual(certificateHolderNames(national), ['MARI-LIIS MÄNNIK', 'MÄNNIK,MARI-LIIS,47101010033']);

    for (const name of ['Alice Example', 'alice example', 'Example, Alice', 'Dr. Alice Example', 'Alice B. Example']) {
      assert.equal(certificateMatchesName(plain, name), true, name);
    }

    for (const name of ['Bob Example', 'Alice', 'Alice Sample', '']) {
      assert.equal(certificateMatchesName(plain, name), false, name);
    }

    // Accents, hyphens, case and the ID code in the common name do not count.
    for (const name of ['Mari-Liis Männik', 'Mari Liis Mannik', 'Männik Mari-Liis']) {
      assert.equal(certificateMatchesName(national, name), true, name);
    }

    assert.equal(certificateMatchesName(national, 'Kadri Männik'), false);

    // An ICP-Brasil common name carries the CPF after a colon.
    const icp = parseCertificate(pki.issueSigner({ commonName: 'JOSÉ DA CONCEIÇÃO:12345678909' }).certificate);

    assert.equal(certificateMatchesName(icp, 'José da Conceição'), true);

    // An apostrophe joins the letters around it, however it is typed.
    const irish = parseCertificate(pki.issueSigner({ commonName: "Alice O'Connor" }).certificate);

    for (const name of ['Alice OConnor', 'Alice O’Connor', "alice o'connor"]) {
      assert.equal(certificateMatchesName(irish, name), true, name);
    }

    assert.equal(certificateMatchesName(irish, 'Alice Connor'), false);
  });
});

test('an RSA-PSS signature is checked only with a mask it says it uses', async () => {
  await withPki(async (pki) => {
    const alice = pki.issueSigner({ commonName: 'Alice Example' });
    const digest = createHash('sha256').update('revision bytes').digest();
    const signedAttributes = buildSignedAttributes({ certificate: alice.certificate, contentDigest: digest });
    // SHA-256, MGF1 with SHA-256, a 32-byte salt.
    const signature = sign('sha256', signedAttributes, {
      key: alice.privateKeyPem,
      padding: constants.RSA_PKCS1_PSS_PADDING,
      saltLength: 32,
    });
    const cmsDeclaring = (maskHash: string) =>
      assembleSignedData({
        certificates: [alice.certificate, pki.caCertificate],
        signature,
        signatureAlgorithm: der.sequence(
          der.oid(CMS_OIDS.rsaPss),
          der.sequence(
            encode(contextTag(0), algorithm(CMS_OIDS.sha256)),
            encode(contextTag(1), der.sequence(der.oid(CMS_OIDS.mgf1), algorithm(maskHash))),
            encode(contextTag(2), encodeSmallInteger(32)),
          ),
        ),
        signedAttributes,
      });

    assert.match(checkSignerSignature(cmsDeclaring(CMS_OIDS.sha256), digest, { level: 'advanced' }).subject, /Alice Example/);
    // The same signature, declaring a mask over SHA-1: not checked as one.
    assert.throws(
      () => checkSignerSignature(cmsDeclaring(CMS_OIDS.sha1), digest, { level: 'advanced' }),
      (error: unknown) =>
        error instanceof SignerSignatureError && /RSA-PSS signature uses parameters that cannot be checked/.test(error.message),
    );
  });
});

test('the signature slot fits a chain and a timestamp', () => {
  assert.ok(SIGNER_SIGNATURE_BYTES >= 16_384);
});
