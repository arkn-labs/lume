import { createHash } from "node:crypto";

import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFAcroSignature } from "pdf-lib";

import { hasTrustedCertificateChain, type CertificateTrustStore } from "./certificate-trust";
import { elementBytes, readTlv } from "./der";
import { sha256Hex } from "./pdf-seal";
import { checkDocumentTimestamp, isQualifiedSignatureCertificate, verifySignerCms } from "./signer-cms";

type CheckedPdfSignature =
  | {
      kind: "signature" | "timestamp";
      valid: true;
      revisionEnd: number;
      certificateFingerprint: string;
      trusted: boolean;
      qualified: boolean;
      timestamped: boolean;
    }
  | { valid: false; problem: string };

export type PdfVerification = {
  sha256: string;
  /** All active signature fields verify, with at least one signature and no unsigned suffix. */
  intact: boolean;
  /** The latest verified signature or timestamp may precede a DSS-only update. */
  unsignedTailBytes: number;
  signatures: CheckedPdfSignature[];
};

export type PdfVerificationOptions = {
  trustStore?: CertificateTrustStore;
  timestampTrustStore?: CertificateTrustStore;
  now?: Date;
};

function readSignatureSlot(bytes: Buffer, sig: PDFDict) {
  const range = sig.lookup(PDFName.of("ByteRange"), PDFArray);
  if (range.size() !== 4) throw new Error("Intervalo de assinatura inválido.");
  const numbers = range.asArray().map((value) => value instanceof PDFNumber ? value.asNumber() : NaN);
  const [start, gapStart, gapEnd, tailLength] = numbers;
  const revisionEnd = gapEnd + tailLength;
  if (
    numbers.some((value) => !Number.isSafeInteger(value) || value < 0) ||
    start !== 0 || gapStart === 0 || gapEnd <= gapStart || tailLength === 0 || revisionEnd > bytes.length
  ) throw new Error("Intervalo de assinatura inválido.");

  const prefix = bytes.subarray(Math.max(0, gapStart - 64), gapStart).toString("latin1");
  const slot = bytes.subarray(gapStart, gapEnd).toString("latin1");
  if (!/\/Contents\s*$/.test(prefix) || !/^<(?:(?:[\da-fA-F]{2})|\s)+>$/.test(slot)) {
    throw new Error("O intervalo excluído não corresponde ao campo de assinatura.");
  }
  const content = Buffer.from(slot.slice(1, -1).replace(/\s/g, ""), "hex");
  if (!content.equals(sig.lookup(PDFName.of("Contents"), PDFHexString).asBytes())) {
    throw new Error("O conteúdo do campo difere do intervalo de assinatura.");
  }

  const lastBytes = bytes.subarray(Math.max(gapEnd, revisionEnd - 1024), revisionEnd).toString("latin1");
  if (!/%%EOF\s*$/.test(lastBytes)) throw new Error("O intervalo não termina em uma revisão do PDF.");

  const tlv = readTlv(content);
  if (content.subarray(tlv.end).some((byte) => byte !== 0)) {
    throw new Error("Foram encontrados dados após o CMS.");
  }
  return {
    cms: elementBytes(content, tlv),
    digestOf: (hash: string) => createHash(hash)
      .update(bytes.subarray(0, gapStart))
      .update(bytes.subarray(gapEnd, revisionEnd))
      .digest(),
    revisionEnd,
  };
}

/** Verifies engine-compatible PAdES signatures without fetching external data. */
export async function verifyPdfSignatures(
  bytes: Uint8Array,
  { trustStore = [], timestampTrustStore = [], now = new Date() }: PdfVerificationOptions = {},
): Promise<PdfVerification> {
  const pdf = Buffer.from(bytes);
  const signatures: CheckedPdfSignature[] = [];
  let covered = 0;

  try {
    const document = await PDFDocument.load(pdf, { updateMetadata: false, throwOnInvalidObject: true });
    const fields = document.catalog.getAcroForm()?.getAllFields() ?? [];
    for (const [field] of fields) {
      if (!(field instanceof PDFAcroSignature) || !field.dict.has(PDFName.of("V"))) continue;
      try {
        const sig = field.dict.lookup(PDFName.of("V"), PDFDict);
        const subFilter = sig.lookup(PDFName.of("SubFilter"), PDFName).decodeText();
        const { cms, digestOf, revisionEnd } = readSignatureSlot(pdf, sig);
        if (subFilter === "ETSI.CAdES.detached") {
          const { certificate, intermediates, timestamped } = verifySignerCms(cms, digestOf("sha256"));
          const trusted = hasTrustedCertificateChain(certificate, intermediates, trustStore, now);
          signatures.push({
            kind: "signature",
            valid: true,
            revisionEnd,
            certificateFingerprint: certificate.fingerprint,
            trusted,
            qualified: trusted && isQualifiedSignatureCertificate(certificate),
            timestamped,
          });
        } else if (subFilter === "ETSI.RFC3161") {
          const { certificate, intermediates, time } = checkDocumentTimestamp(cms, digestOf);
          signatures.push({
            kind: "timestamp",
            valid: true,
            revisionEnd,
            certificateFingerprint: certificate.fingerprint,
            trusted: hasTrustedCertificateChain(certificate, intermediates, timestampTrustStore, time),
            qualified: false,
            timestamped: true,
          });
        } else {
          throw new Error("Tipo de assinatura PDF não suportado.");
        }
        covered = Math.max(covered, revisionEnd);
      } catch (error) {
        signatures.push({ valid: false, problem: error instanceof Error ? error.message : "Assinatura PDF inválida." });
      }
    }
  } catch {
    signatures.push({ valid: false, problem: "Não foi possível ler as assinaturas do PDF." });
  }

  return {
    sha256: sha256Hex(pdf),
    intact: covered === pdf.length &&
      signatures.some((signature) => signature.valid && signature.kind === "signature") &&
      signatures.every((signature) => signature.valid),
    unsignedTailBytes: pdf.length - covered,
    signatures,
  };
}
