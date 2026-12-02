// Signum only: no upstream file. SignuDoc's seal-identity.ts kept the seal in
// its own database and cache and had no test of its own. The port stores the
// key encrypted with platform-crypto.ts and reads the P12 and TSA from
// SIGN_SEAL_* variables; these cases cover createSealIdentity,
// decryptSealIdentity and loadSealConfiguration.
import assert from 'node:assert/strict';
import { createPrivateKey, randomBytes, X509Certificate } from 'node:crypto';
import test from 'node:test';

import forge from 'node-forge';
import { PDFDocument } from 'pdf-lib';

import { createCredentialKeyring, CredentialDecryptError } from '../src/lib/platform-crypto';
import { PdfSealError, saveSealedPdf } from '../src/lib/sign/engine/pdf-seal';
import { createSealIdentity, decryptSealIdentity, loadSealConfiguration } from '../src/lib/sign/engine/seal-identity';
import { verifyPdfSignatures } from '../src/lib/sign/engine/verify-cms';

const key = randomBytes(32);
// One 3072-bit identity for the file: generating it takes a moment.
const stored = createSealIdentity(key);

async function sealedBy(identity: ReturnType<typeof decryptSealIdentity>) {
  const document = await PDFDocument.create();
  document.addPage([200, 200]);
  return saveSealedPdf(document, identity, { name: 'Justisia', reason: 'Teste' });
}

function p12Base64(password: string): { base64: string; certificatePem: string } {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const certificate = forge.pki.createCertificate();

  certificate.publicKey = keys.publicKey;
  certificate.serialNumber = '01';
  certificate.validity.notBefore = new Date(Date.now() - 60_000);
  certificate.validity.notAfter = new Date(Date.now() + 86_400_000);
  certificate.setSubject([{ name: 'commonName', value: 'Escritório Exemplo' }]);
  certificate.setIssuer([{ name: 'commonName', value: 'Escritório Exemplo' }]);
  certificate.sign(keys.privateKey, forge.md.sha256.create());

  const asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [certificate], password, { algorithm: '3des' });

  return {
    base64: Buffer.from(forge.asn1.toDer(asn1).getBytes(), 'binary').toString('base64'),
    certificatePem: forge.pki.certificateToPem(certificate),
  };
}

test('a new seal identity is a self-signed Signum certificate with an encrypted key', () => {
  const certificate = new X509Certificate(stored.certificatePem);

  assert.match(certificate.subject, /CN=Selo de documentos da Justisia/);
  assert.match(certificate.subject, /O=Justisia/);
  assert.equal(certificate.subject, certificate.issuer);
  assert.equal(certificate.ca, false);
  assert.equal(certificate.publicKey.asymmetricKeyDetails?.modulusLength, 3072);
  // The stored key is the platform's encrypted format, without the PEM.
  assert.doesNotMatch(stored.encryptedPrivateKey, /PRIVATE KEY/);
  assert.equal(JSON.parse(stored.encryptedPrivateKey).v, 2);
  // Each call makes a new identity.
  assert.notEqual(createSealIdentity(key).certificatePem, stored.certificatePem);
});

test('the decrypted identity seals a PDF that verifies with its certificate', async () => {
  const identity = decryptSealIdentity(stored, key);

  assert.deepEqual(identity.certificateChainPem, [stored.certificatePem]);
  assert.ok(new X509Certificate(stored.certificatePem).checkPrivateKey(createPrivateKey(identity.privateKeyPem)));

  const verification = await verifyPdfSignatures(await sealedBy(identity));

  assert.equal(verification.intact, true);
  assert.equal(verification.signatures[0]?.valid && verification.signatures[0].certificateFingerprint,
    new X509Certificate(stored.certificatePem).fingerprint256.replaceAll(':', '').toLowerCase());
});

test('a keyring that still holds the old key opens the seal after a rotation', () => {
  const rotated = createCredentialKeyring(randomBytes(32), [key]);

  assert.equal(decryptSealIdentity(stored, rotated).privateKeyPem, decryptSealIdentity(stored, key).privateKeyPem);
});

test('the seal does not open with the wrong key', () => {
  assert.throws(() => decryptSealIdentity(stored, randomBytes(32)), CredentialDecryptError);
  assert.throws(() => decryptSealIdentity(stored, createCredentialKeyring(randomBytes(32))), CredentialDecryptError);

  // A changed ciphertext is refused even with the right key.
  const payload = JSON.parse(stored.encryptedPrivateKey) as { data: string };
  const data = Buffer.from(payload.data, 'base64');
  data[0] ^= 0x01;

  assert.throws(
    () => decryptSealIdentity({ ...stored, encryptedPrivateKey: JSON.stringify({ ...payload, data: data.toString('base64') }) }, key),
    CredentialDecryptError,
  );
});

test('without SIGN_SEAL_* the stored identity is used, without a timestamp', () => {
  const config = loadSealConfiguration({ key, stored }, {});

  assert.deepEqual(config.identity, decryptSealIdentity(stored, key));
  assert.equal(config.timestampUrl, null);
  // Blank values count as unset.
  assert.equal(loadSealConfiguration({ key, stored }, { SIGN_SEAL_P12_BASE64: '  ', SIGN_SEAL_TIMESTAMP_URL: ' ' }).timestampUrl, null);
});

test('without SIGN_SEAL_P12_BASE64 and without a stored identity there is no seal', () => {
  assert.throws(
    () => loadSealConfiguration(undefined, {}),
    (error: unknown) => error instanceof PdfSealError && /ainda não foi criada/.test(error.message),
  );
});

test('SIGN_SEAL_TIMESTAMP_URL selects the time-stamping service', () => {
  for (const url of ['https://tsa.example.org/tsr', 'http://timestamp.example.com']) {
    assert.equal(loadSealConfiguration({ key, stored }, { SIGN_SEAL_TIMESTAMP_URL: ` ${url} ` }).timestampUrl, url);
  }

  for (const url of ['ftp://tsa.example.org/', 'https://user:secret@tsa.example.org/', 'not a url']) {
    assert.throws(
      () => loadSealConfiguration({ key, stored }, { SIGN_SEAL_TIMESTAMP_URL: url }),
      (error: unknown) => error instanceof PdfSealError && /SIGN_SEAL_TIMESTAMP_URL/.test(error.message),
      url,
    );
  }
});

test('SIGN_SEAL_P12_BASE64 takes precedence over the stored identity', async () => {
  const { base64, certificatePem } = p12Base64('segredo');
  const env = {
    SIGN_SEAL_P12_BASE64: `${base64}\n`,
    SIGN_SEAL_P12_PASSWORD: 'segredo',
    SIGN_SEAL_TIMESTAMP_URL: 'https://tsa.example.org/',
  };

  for (const fallback of [{ key, stored }, undefined]) {
    const config = loadSealConfiguration(fallback, env);

    assert.equal(new X509Certificate(config.identity.certificateChainPem[0]!).fingerprint256, new X509Certificate(certificatePem).fingerprint256);
    assert.equal(config.timestampUrl, 'https://tsa.example.org/');
  }

  const verification = await verifyPdfSignatures(await sealedBy(loadSealConfiguration(undefined, env).identity));

  assert.equal(verification.intact, true);
});

test('a P12 without its password, with the wrong one, or not in base64 is refused', () => {
  const { base64 } = p12Base64('segredo');

  assert.throws(
    () => loadSealConfiguration({ key, stored }, { SIGN_SEAL_P12_BASE64: base64 }),
    (error: unknown) => error instanceof PdfSealError && /SIGN_SEAL_P12_PASSWORD/.test(error.message),
  );
  // An empty password is still a password; this one is wrong.
  assert.throws(() => loadSealConfiguration(undefined, { SIGN_SEAL_P12_BASE64: base64, SIGN_SEAL_P12_PASSWORD: '' }));
  assert.throws(() => loadSealConfiguration(undefined, { SIGN_SEAL_P12_BASE64: base64, SIGN_SEAL_P12_PASSWORD: 'errada' }));
  assert.throws(
    () => loadSealConfiguration(undefined, { SIGN_SEAL_P12_BASE64: 'isto não é base64', SIGN_SEAL_P12_PASSWORD: 'x' }),
    (error: unknown) => error instanceof PdfSealError && /deve conter um arquivo PKCS#12 em base64/.test(error.message),
  );
});
