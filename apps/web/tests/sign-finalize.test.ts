// Port of SignuDoc's src/lib/services/pdf-finalize.test.ts (base 1df503d).
// Signum changes: inputs are bytes and plain records from engine/types.ts
// (no storage service); the certificate is in pt-BR, so its section names and
// evidence lines are matched in Portuguese with the intent of the upstream
// strings; dropdown and radio fields no longer carry options, labels or
// groups. Part 11 had no cases in this upstream file at the base commit.
// Added: UTC and Brasília times, the br-2026-v1 legal text, provider
// evidence with CPF, and finalizeEnvelope itself (the three sealed
// artifacts, the source hash check, envelope status and the signer revision).
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';

import { PDFDocument } from 'pdf-lib';

import { formatAuditTimestamp, legalBr } from '../src/lib/sign/engine/legal-br';
import {
  finalizeEnvelope,
  PdfFinalizeError,
  renderEnvelopeCertificatePdf,
  renderFinalizedEnvelopePdf,
  SourceDocumentChangedError,
} from '../src/lib/sign/engine/pdf-finalize';
import { fillSignature, findSignatures } from '../src/lib/sign/engine/pdf-incremental';
import { prepareRevisionZero, prepareSignerRevision } from '../src/lib/sign/engine/pdf-revision';
import { buildCadesSignature, createSelfSignedSealIdentity, sha256Hex } from '../src/lib/sign/engine/pdf-seal';
import type { SealConfiguration } from '../src/lib/sign/engine/seal-identity';
import type { AuditEventRecord, EnvelopeRecord, FieldRecord, SignerRecord } from '../src/lib/sign/engine/types';
import { verifyPdfSignatures } from '../src/lib/sign/engine/verify-cms';
import { extractPdfText } from './support/sign-pdf-text';

// Names and values outside Windows-1252 used to fail the whole signing with
// "WinAnsi cannot encode". These tests run the two renderers on such text.

const TITLE = 'Umowa o dzieło – Łódź / Σύμβαση έργου';
const SIGNER_NAME = 'Łukasz Żółć';
const SECOND_SIGNER_NAME = 'Ζωή Παπαδοπούλου';
const TEXT_VALUE = 'Санкт-Петербург, Αθήνα';
const NOW = 1_800_000_000;

const extractText = async (pdfBytes: Uint8Array) => (await extractPdfText(pdfBytes)).replace(/\s+/g, ' ');

async function makeFixture() {
  const sourceDocument = await PDFDocument.create();

  sourceDocument.addPage([612, 792]);

  const sourcePdf = await sourceDocument.save();
  const envelope: EnvelopeRecord = {
    completedAt: NOW,
    declinedAt: null,
    id: 'envelope-1',
    sourcePdfFilename: 'umowa.pdf',
    sourcePdfHash: sha256Hex(sourcePdf),
    status: 'completed',
    title: TITLE,
    voidedAt: null,
  };
  const signers: SignerRecord[] = [
    { email: 'lukasz@example.com', id: 'signer-1', name: SIGNER_NAME, signedAt: NOW - 100, signOrder: 1, status: 'signed' },
    { email: 'zoi@example.com', id: 'signer-2', name: SECOND_SIGNER_NAME, signedAt: NOW, signOrder: 2, status: 'signed' },
  ];
  const baseField = { height: 0.05, page: 1, submittedAt: NOW - 100, width: 0.4, x: 0.1 };
  const fields: FieldRecord[] = [
    { ...baseField, id: 'field-1', inputMethod: 'typed', signerId: 'signer-1', type: 'signature', value: SIGNER_NAME, y: 0.1 },
    { ...baseField, id: 'field-2', inputMethod: 'typed', signerId: 'signer-2', type: 'signature', value: SECOND_SIGNER_NAME, y: 0.2 },
    { ...baseField, id: 'field-3', signerId: 'signer-1', type: 'text', value: TEXT_VALUE, y: 0.3 },
    { ...baseField, id: 'field-4', signerId: 'signer-1', type: 'text', value: 'first line\nsecond line', y: 0.4 },
  ];
  const auditEvents: AuditEventRecord[] = [
    {
      actorEmail: 'lukasz@example.com',
      actorType: 'signer',
      createdAt: NOW - 100,
      event: 'signed',
      id: 'event-1',
      ipAddress: '203.0.113.7',
      metadata: { signerEmail: 'lukasz@example.com', signerId: 'signer-1', signerName: SIGNER_NAME },
      userAgent: 'Mozilla/5.0 (Тест)',
    },
  ];

  return { auditEvents, envelope, fields, signers, sourcePdf };
}

const saveUnsealed = (pdfDocument: PDFDocument) => pdfDocument.save();

function makeSealConfiguration(): SealConfiguration {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
    publicKeyEncoding: { format: 'pem', type: 'spki' },
  });

  return {
    identity: createSelfSignedSealIdentity({ commonName: 'Selo de teste', privateKeyPem: privateKey, publicKeyPem: publicKey }),
    signingTime: new Date((NOW + 60) * 1000),
    timestampUrl: null,
  };
}

test('the signed PDF stamps values in any of the supported scripts', async () => {
  const fixture = await makeFixture();
  const pdfBytes = await renderFinalizedEnvelopePdf(fixture, { seal: saveUnsealed });
  const text = await extractText(pdfBytes);

  assert.ok(text.includes(SIGNER_NAME));
  assert.ok(text.includes(SECOND_SIGNER_NAME));
  assert.ok(text.includes(TEXT_VALUE));
  // A line break in a value used to fail too. It is drawn as a space.
  assert.ok(text.includes('first line second line'));
  // Beside each signature: who signed and when, in UTC and Brasília time.
  assert.ok(text.includes(`${SIGNER_NAME} | ${formatAuditTimestamp(NOW - 100)}`), text);
  // Only the glyphs in use are embedded, next to the script font.
  assert.ok(pdfBytes.byteLength < 500_000, `signed PDF is ${String(pdfBytes.byteLength)} bytes`);
});

test('a source PDF that differs from the recorded hash is refused', async () => {
  const fixture = await makeFixture();
  const changed = Uint8Array.from(fixture.sourcePdf);

  changed[changed.length - 2] ^= 0x01;

  await assert.rejects(renderFinalizedEnvelopePdf({ ...fixture, sourcePdf: changed }, { seal: saveUnsealed }), SourceDocumentChangedError);
});

test('the certificate prints names, titles and browser strings as they are', async () => {
  const fixture = await makeFixture();
  const pdfBytes = await renderEnvelopeCertificatePdf(fixture, { seal: saveUnsealed });
  const text = await extractText(pdfBytes);

  assert.ok(text.includes('Łódź'));
  assert.ok(text.includes('Σύμβαση έργου'));
  assert.ok(text.includes(SIGNER_NAME));
  assert.ok(text.includes(SECOND_SIGNER_NAME));
  assert.ok(text.includes('Тест'));
  assert.ok(pdfBytes.byteLength < 200_000, `certificate is ${String(pdfBytes.byteLength)} bytes`);

  const reloaded = await PDFDocument.load(pdfBytes);

  assert.ok(reloaded.getTitle()?.includes('Σύμβαση έργου'));
  assert.ok(reloaded.getTitle()?.startsWith('Certificado de conclusão da Justisia'));
});

test('the certificate gives each time in UTC and in Brasília, and the versioned legal text', async () => {
  const fixture = await makeFixture();
  const verifyUrl = 'https://signum.example/verify';
  const text = await extractText(await renderEnvelopeCertificatePdf({ ...fixture, verifyUrl }, { seal: saveUnsealed }));

  // 1_800_000_000 is 08:00 UTC, 05:00 in Brasília (UTC-3).
  assert.match(formatAuditTimestamp(NOW), /^15\/01\/2027,? 08:00:00 UTC \/ 15\/01\/2027,? 05:00:00 \(Brasília\)$/);
  assert.equal(formatAuditTimestamp(null), 'Sem horário registrado');
  assert.ok(text.includes(`Concluído em: ${formatAuditTimestamp(NOW)}`), text);
  assert.ok(text.includes(`Assinou em ${formatAuditTimestamp(NOW - 100)}`));
  assert.equal(legalBr.version, 'br-2026-v1');
  assert.ok(text.includes('Versão do texto: br-2026-v1'));
  assert.ok(text.includes('MP nº 2.200-2/2001'));
  assert.ok(text.includes('Lei nº 14.063/2020'));
  assert.ok(text.includes(`SHA-256 do documento original: ${fixture.envelope.sourcePdfHash}`));
  assert.ok(text.includes(verifyUrl), text);
});

test('the certificate names the people who were sent a copy', async () => {
  const fixture = await makeFixture();
  const copyRecipients = [{ email: 'zofia@example.com', name: 'Zofia Wiśniewska' }];
  const render = async (redactForRecipients: boolean) =>
    extractText(await renderEnvelopeCertificatePdf({ ...fixture, copyRecipients, redactForRecipients }, { seal: saveUnsealed }));
  const full = await render(false);

  assert.ok(full.includes('Destinatários em cópia'));
  assert.ok(full.includes('Destinatários indicados para receber uma cópia do documento finalizado.'));
  assert.ok(full.includes('Zofia Wiśniewska <zofia@example.com>'));

  // The signers' own copy leaves addresses out, as it does for signers.
  const redacted = await render(true);

  assert.ok(redacted.includes('Zofia Wiśniewska'));
  assert.ok(!redacted.includes('zofia@example.com'));

  // No section at all when nobody was sent a copy.
  const without = await extractText(await renderEnvelopeCertificatePdf(fixture, { seal: saveUnsealed }));

  assert.ok(!without.includes('Destinatários em cópia'));
});

test("recipient certificates omit a correction's previous email", async () => {
  const fixture = await makeFixture();
  const previousEmail = 'previous.signer@hide.test';
  const auditEvents: AuditEventRecord[] = [
    {
      actorEmail: 'sam@example.test',
      actorType: 'sender',
      createdAt: NOW - 50,
      event: 'signer_corrected',
      id: 'event-correction',
      metadata: {
        previousEmail,
        previousName: SIGNER_NAME,
        signerEmail: 'lukasz@example.com',
        signerId: 'signer-1',
        signerName: SIGNER_NAME,
      },
    },
    ...fixture.auditEvents,
  ];
  const render = async (redactForRecipients: boolean) =>
    extractText(await renderEnvelopeCertificatePdf({ ...fixture, auditEvents, redactForRecipients }, { seal: saveUnsealed }));
  const full = await render(false);
  const redacted = await render(true);

  assert.ok(full.includes(previousEmail));
  assert.ok(full.includes(`Dados anteriores: ${SIGNER_NAME} | ${previousEmail}`));
  assert.ok(!redacted.includes(previousEmail));
  assert.ok(!redacted.includes('Dados anteriores'));
  assert.ok(redacted.includes('Correção registrada'));
});

test('recipient certificates omit emails, IP addresses, browsers and personal certificate data', async () => {
  const fixture = await makeFixture();
  const auditEvents: AuditEventRecord[] = [{
    ...fixture.auditEvents[0]!,
    metadata: {
      ...fixture.auditEvents[0]!.metadata,
      providerSignature: {
        certificateIssuer: 'AC Teste',
        certificateSubject: 'CN=LUKASZ ZOLC:12345678909',
        cpf: '12345678909',
        level: 'qualified',
        provider: 'Test QTSP',
        timestamped: true,
      },
    },
  }];
  const render = async (redactForRecipients: boolean) =>
    extractText(await renderEnvelopeCertificatePdf({ ...fixture, auditEvents, redactForRecipients }, { seal: saveUnsealed }));
  const full = await render(false);
  const redacted = await render(true);

  for (const shown of ['lukasz@example.com', '203.0.113.7', 'Тест', 'CPF no certificado: 12345678909', 'CN=LUKASZ ZOLC']) {
    assert.ok(full.includes(shown), shown);
    assert.ok(!redacted.includes(shown), shown);
  }

  // Both say what kind of signature it was.
  for (const text of [full, redacted]) {
    assert.ok(text.includes('Tipo registrado: assinatura eletrônica qualificada via Test QTSP.'));
    assert.ok(text.includes('A assinatura contém um carimbo do tempo.'));
  }
});

test('the certificate credits consent recorded after a signer correction', async () => {
  const fixture = await makeFixture();
  const auditEvents: AuditEventRecord[] = [
    {
      actorEmail: 'old@example.com',
      actorType: 'signer',
      createdAt: 1_799_999_000,
      event: 'consented',
      id: 'event-old-consent',
      metadata: { disclosureVersion: 'old-version', signerId: 'signer-1', signerName: SIGNER_NAME },
    },
    {
      actorEmail: 'sam@example.test',
      actorType: 'sender',
      createdAt: 1_799_999_010,
      event: 'signer_corrected',
      id: 'event-correction',
      metadata: {
        previousEmail: 'old@example.com',
        previousName: SIGNER_NAME,
        signerEmail: 'lukasz@example.com',
        signerId: 'signer-1',
        signerName: SIGNER_NAME,
      },
    },
    {
      actorEmail: 'lukasz@example.com',
      actorType: 'signer',
      createdAt: 1_800_000_050,
      event: 'consented',
      id: 'event-new-consent',
      metadata: { disclosureVersion: 'new-version', signerId: 'signer-1', signerName: SIGNER_NAME },
    },
    ...fixture.auditEvents,
  ];
  const text = await extractText(await renderEnvelopeCertificatePdf({ ...fixture, auditEvents }, { seal: saveUnsealed }));
  const signersSection = text.split('Eventos de auditoria')[0] ?? '';

  assert.ok(signersSection.includes('(versão new-version)'));
  assert.ok(!signersSection.includes('(versão old-version)'));
});

test('the certificate keeps restored consent after a reversed correction', async () => {
  const fixture = await makeFixture();
  const auditEvents: AuditEventRecord[] = [
    {
      actorEmail: 'lukasz@example.com',
      actorType: 'signer',
      createdAt: 1_799_999_000,
      event: 'consented',
      id: 'event-kept-consent',
      metadata: { disclosureVersion: 'kept-version', signerId: 'signer-1', signerName: SIGNER_NAME },
    },
    {
      actorEmail: 'sam@example.test',
      actorType: 'sender',
      createdAt: 1_799_999_010,
      event: 'signer_corrected',
      id: 'event-correction',
      metadata: {
        previousEmail: 'lukasz@example.com',
        previousName: SIGNER_NAME,
        signerEmail: 'temporary@example.com',
        signerId: 'signer-1',
        signerName: SIGNER_NAME,
      },
    },
    {
      actorEmail: 'sam@example.test',
      actorType: 'sender',
      createdAt: 1_799_999_020,
      event: 'signer_corrected',
      id: 'event-reversal',
      metadata: {
        previousEmail: 'temporary@example.com',
        previousName: SIGNER_NAME,
        reverted: true,
        signerEmail: 'lukasz@example.com',
        signerId: 'signer-1',
        signerName: SIGNER_NAME,
      },
    },
    ...fixture.auditEvents,
  ];
  const text = await extractText(await renderEnvelopeCertificatePdf({ ...fixture, auditEvents }, { seal: saveUnsealed }));
  const signersSection = text.split('Eventos de auditoria')[0] ?? '';

  assert.ok(signersSection.includes('(versão kept-version)'));
});

test('numbers and dropdown choices are stamped as text, radio buttons as rings', async () => {
  const fixture = await makeFixture();
  const base = { height: 0.03, page: 1, signerId: 'signer-1', submittedAt: NOW, width: 0.3, x: 0.1 };
  const choiceFields: FieldRecord[] = [
    { ...base, id: 'number-1', type: 'number', value: '1.250,75', y: 0.5 },
    { ...base, id: 'dropdown-1', type: 'dropdown', value: 'Não sei', y: 0.55 },
    // An optional dropdown that was left alone: nothing to stamp.
    { ...base, id: 'dropdown-2', submittedAt: null, type: 'dropdown', value: 'Nunca escolhido', y: 0.6 },
    { ...base, checked: true, id: 'radio-1', type: 'radio', width: 0.03, y: 0.65 },
    { ...base, checked: false, id: 'radio-2', type: 'radio', width: 0.03, y: 0.7 },
  ];
  const render = (fields: FieldRecord[]) => renderFinalizedEnvelopePdf({ ...fixture, fields }, { seal: saveUnsealed });
  const pdfBytes = await render([...fixture.fields, ...choiceFields]);
  const text = await extractText(pdfBytes);

  assert.ok(text.includes('1.250,75'));
  assert.ok(text.includes('Não sei'));
  // A field nobody submitted is not on the document.
  assert.ok(!text.includes('Nunca escolhido'));

  // The two radio buttons add drawing to the page: two rings and one dot.
  // Without them the same document is smaller.
  const withoutRadios = await render([...fixture.fields, ...choiceFields.filter((field) => field.type !== 'radio')]);
  const chosenOnly = await render([...fixture.fields, ...choiceFields.filter((field) => field.id !== 'radio-2')]);

  assert.ok(pdfBytes.byteLength > chosenOnly.byteLength);
  assert.ok(chosenOnly.byteLength > withoutRadios.byteLength);
});

test('finalizing an envelope gives the sealed PDF and two sealed certificates', async () => {
  const fixture = await makeFixture();
  const config = makeSealConfiguration();
  const artifacts = await finalizeEnvelope({ ...fixture, envelope: { ...fixture.envelope, completedAt: null, status: 'finalizing' } }, config);

  assert.equal(artifacts.generatedAt, NOW + 60);

  for (const artifact of [artifacts.signedPdf, artifacts.certificate, artifacts.recipientCertificate]) {
    assert.equal(artifact.sha256, sha256Hex(artifact.body));

    // Each is sealed over the whole file, by a certificate nobody configured.
    const verification = await verifyPdfSignatures(artifact.body);

    assert.equal(verification.intact, true);
    assert.equal(verification.unsignedTailBytes, 0);
    assert.equal(verification.signatures.length, 1);
    assert.deepEqual(
      verification.signatures.map((signature) => signature.valid && [signature.kind, signature.trusted, signature.timestamped]),
      [['signature', false, false]],
    );
  }

  const certificate = await extractText(artifacts.certificate.body);
  const recipient = await extractText(artifacts.recipientCertificate.body);

  // The certificates name the signed PDF they go with, and the envelope is completed when it was finalized.
  for (const text of [certificate, recipient]) {
    assert.ok(text.includes(`SHA-256 do documento assinado: ${artifacts.signedPdf.sha256}`));
    assert.ok(text.includes(`Concluído em: ${formatAuditTimestamp(NOW + 60)}`));
  }

  assert.ok(certificate.includes('lukasz@example.com'));
  assert.ok(!recipient.includes('lukasz@example.com'));
  assert.ok(!recipient.includes('203.0.113.7'));
});

test('an envelope that was declined, voided or expired is not finalized', async () => {
  const fixture = await makeFixture();
  const config = makeSealConfiguration();

  for (const status of ['declined', 'voided', 'expired'] as const) {
    await assert.rejects(
      finalizeEnvelope({ ...fixture, envelope: { ...fixture.envelope, status } }, config),
      (error: unknown) => error instanceof PdfFinalizeError && /impede a finalização/.test(error.message),
      status,
    );
  }

  await assert.rejects(finalizeEnvelope({ ...fixture, sourcePdf: new Uint8Array([1, 2, 3]) }, config), SourceDocumentChangedError);
});

test("a signer's revision is finished as it is, and one without valid coverage is refused", async () => {
  const fixture = await makeFixture();
  const config = makeSealConfiguration();
  const prepared = await prepareSignerRevision(await prepareRevisionZero(fixture.sourcePdf), {
    fields: fixture.fields.filter((field) => field.signerId === 'signer-1'),
    images: new Map(),
    signature: { fieldName: SIGNER_NAME, name: SIGNER_NAME, signingTime: new Date(NOW * 1000) },
  });
  // Sign what the revision's byte range covers.
  const [slot] = findSignatures(prepared.bytes).slice(-1);
  const covered = Buffer.concat([
    Buffer.from(prepared.bytes.subarray(0, slot!.byteRange[1])),
    Buffer.from(prepared.bytes.subarray(slot!.byteRange[2], slot!.byteRange[2] + slot!.byteRange[3])),
  ]);
  const revision = fillSignature(prepared.bytes, Buffer.from(await buildCadesSignature(covered, config.identity)));
  const artifacts = await finalizeEnvelope({ ...fixture, signedRevision: revision }, config);

  // The revision's bytes are kept, with at most validation data after them.
  assert.deepEqual(Buffer.from(artifacts.signedPdf.body.subarray(0, revision.length)), Buffer.from(revision));

  const verification = await verifyPdfSignatures(artifacts.signedPdf.body);

  assert.ok(verification.signatures.every((signature) => signature.valid));
  assert.equal(verification.signatures.length, 1);
  // The validation data goes in an unsigned update after the signer's
  // revision, so the finished file is reported with an unsigned tail and not
  // intact. How verification should show this is still open (plan B1).
  assert.equal(verification.unsignedTailBytes, artifacts.signedPdf.body.length - revision.length);
  assert.ok(verification.unsignedTailBytes > 0);
  assert.equal(verification.intact, false);

  // A byte changed inside what the signature covers.
  const tampered = Uint8Array.from(revision);
  tampered[20] ^= 0x01;

  await assert.rejects(
    finalizeEnvelope({ ...fixture, signedRevision: tampered }, config),
    (error: unknown) => error instanceof PdfFinalizeError && /não tem cobertura criptográfica válida/.test(error.message),
  );
});
