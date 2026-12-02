import { generateKeyPairSync } from "node:crypto";

import { PDFDocument } from "pdf-lib";

import {
  decryptCredential,
  encryptCredential,
  type CredentialKeyring,
} from "../../platform-crypto";
import { addLongTermValidation, createValidationFetch, type LongTermValidationResult, type ValidationFetch } from "./pdf-ltv";
import {
  createSelfSignedSealIdentity,
  PdfSealError,
  PdfTimestampError,
  requestDocumentTimestamp,
  saveSealedPdf,
  sealIdentityFromPkcs12,
  type SealIdentity,
  type SealOptions,
} from "./pdf-seal";

type SealKey = Uint8Array | CredentialKeyring;

export type EncryptedSealIdentity = {
  certificatePem: string;
  encryptedPrivateKey: string;
};

/** B3 must publish one active identity atomically and reuse it across runs. */
export function createSealIdentity(key: SealKey): EncryptedSealIdentity {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 3072,
    privateKeyEncoding: { format: "pem", type: "pkcs8" },
    publicKeyEncoding: { format: "pem", type: "spki" },
  });
  const { certificatePem } = createSelfSignedSealIdentity({
    commonName: "Selo de documentos da Justisia",
    organization: "Justisia",
    privateKeyPem: privateKey,
    publicKeyPem: publicKey,
  });

  return { certificatePem, encryptedPrivateKey: encryptCredential(privateKey, key) };
}

export function decryptSealIdentity(stored: EncryptedSealIdentity, key: SealKey): SealIdentity {
  return {
    certificateChainPem: [stored.certificatePem],
    privateKeyPem: decryptCredential(stored.encryptedPrivateKey, key),
  };
}

export type SealPurpose = "signed-document" | "certificate";

export type SealConfiguration = {
  identity: SealIdentity;
  timestampUrl?: string | null;
  signingTime?: Date;
};

/** An external RSA P12 takes precedence over the stored platform seal. */
export function loadSealConfiguration(
  fallback?: { stored: EncryptedSealIdentity; key: SealKey },
  env: Readonly<Record<string, string | undefined>> = process.env,
): SealConfiguration {
  const p12 = env.SIGN_SEAL_P12_BASE64?.trim();
  const timestampUrl = env.SIGN_SEAL_TIMESTAMP_URL?.trim() || null;
  if (timestampUrl) {
    const url = URL.parse(timestampUrl);
    if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      throw new PdfSealError("SIGN_SEAL_TIMESTAMP_URL deve ser uma URL HTTP ou HTTPS sem credenciais.");
    }
  }
  if (p12) {
    const password = env.SIGN_SEAL_P12_PASSWORD;
    if (password === undefined) {
      throw new PdfSealError("Configure SIGN_SEAL_P12_PASSWORD para abrir o arquivo PKCS#12.");
    }
    const bytes = Buffer.from(p12, "base64");
    if (!bytes.length || bytes.toString("base64") !== p12) {
      throw new PdfSealError("SIGN_SEAL_P12_BASE64 deve conter um arquivo PKCS#12 em base64.");
    }
    return { identity: sealIdentityFromPkcs12(bytes, password), timestampUrl };
  }
  if (!fallback) {
    throw new PdfSealError("A identidade do selo da Justisia ainda não foi criada.");
  }
  return { identity: decryptSealIdentity(fallback.stored, fallback.key), timestampUrl };
}

export function saveInstallSealedPdf(
  pdfDocument: PDFDocument,
  purpose: SealPurpose,
  { identity, signingTime, timestampUrl }: SealConfiguration,
): Promise<Uint8Array> {
  return sealForTheLongTerm(pdfDocument, identity, {
    name: "Justisia",
    reason: purpose === "certificate"
      ? "Certificado de auditoria da Justisia"
      : "Selo de integridade do documento na Justisia",
    signingTime,
    timestampUrl,
  });
}

/**
 * Without TSA the seal stays B-B. With TSA, keep the last sealed revision
 * that succeeded if optional validation material cannot be added.
 */
export async function sealForTheLongTerm(
  pdfDocument: PDFDocument,
  identity: SealIdentity,
  options: SealOptions,
  { fetch = createValidationFetch() }: { fetch?: ValidationFetch } = {},
): Promise<Uint8Array> {
  const timestampUrl = options.timestampUrl;
  if (!timestampUrl) return saveSealedPdf(pdfDocument, identity, options);

  const clone = await PDFDocument.load(
    await pdfDocument.save({ useObjectStreams: false }),
    { updateMetadata: false },
  );
  let sealed: Uint8Array;
  try {
    sealed = await saveSealedPdf(clone, identity, { ...options, timestampFetch: fetch });
  } catch (error) {
    if (!(error instanceof PdfTimestampError)) throw error;
    return saveSealedPdf(pdfDocument, identity, { ...options, timestampUrl: null });
  }

  try {
    return (await addLongTermValidation(sealed, {
      fetch,
      timestamp: (digest) => requestDocumentTimestamp(digest, timestampUrl, fetch),
    })).bytes;
  } catch {
    return sealed;
  }
}

/** Add validation data to the signer revisions without applying a platform seal. */
export function finishSignerSignedPdf(
  revision: Uint8Array,
  {
    timestampUrl,
    fetch = createValidationFetch(),
  }: { timestampUrl?: string | null; fetch?: ValidationFetch } = {},
): Promise<LongTermValidationResult> {
  return addLongTermValidation(revision, {
    fetch,
    timestamp: timestampUrl
      ? (digest) => requestDocumentTimestamp(digest, timestampUrl, fetch)
      : null,
  });
}
