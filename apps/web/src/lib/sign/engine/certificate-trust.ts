import { X509Certificate } from "node:crypto";

import { parseCertificate, type Certificate } from "./pdf-ltv";

/** CA certificates selected for the signing or timestamp policy being checked. */
export type CertificateTrustStore = readonly (string | Uint8Array)[];

const SUPPORTED_CRITICAL_EXTENSIONS = new Set([
  "2.5.29.14", // subject key identifier
  "2.5.29.15", // key usage
  "2.5.29.17", // subject alternative name
  "2.5.29.19", // basic constraints
  "2.5.29.32", // certificate policies
  "2.5.29.35", // authority key identifier
  "2.5.29.37", // extended key usage
  "1.3.6.1.5.5.7.1.3", // qualified certificate statements
]);

// Even when marked noncritical, these require path constraint processing.
const UNSUPPORTED_PATH_CONSTRAINTS = new Set([
  "2.5.29.30", // name constraints
  "2.5.29.33", // policy mappings
  "2.5.29.36", // policy constraints
  "2.5.29.54", // inhibit any-policy
]);

function isValidAt(certificate: Certificate, time: number): boolean {
  return Number.isFinite(time) &&
    certificate.x509.validFromDate.getTime() <= time &&
    certificate.x509.validToDate.getTime() >= time &&
    certificate.criticalExtensions.every((oid) => SUPPORTED_CRITICAL_EXTENSIONS.has(oid)) &&
    certificate.extensions.every((oid) => !UNSUPPORTED_PATH_CONSTRAINTS.has(oid));
}

function isSignedBy(certificate: Certificate, issuer: Certificate): boolean {
  try {
    return certificate.x509.checkIssued(issuer.x509) &&
      certificate.x509.verify(issuer.x509.publicKey);
  } catch {
    return false;
  }
}

/**
 * Check a path to an explicitly configured CA at the requested instant.
 * Embedded and downloaded certificates never become trust anchors.
 * Revocation and jurisdiction-specific policy are separate from this check.
 */
export function hasTrustedCertificateChain(
  leaf: Certificate,
  intermediates: readonly Certificate[],
  trustStore: CertificateTrustStore,
  now: Date,
): boolean {
  if (!trustStore.length || intermediates.length > 16 || leaf.x509.ca) return false;
  const time = now.getTime();
  if (!isValidAt(leaf, time)) return false;
  if (leaf.keyUsage && !leaf.keyUsage.digitalSignature && !leaf.keyUsage.contentCommitment) return false;

  const roots = trustStore.map((raw) => parseCertificate(new X509Certificate(raw).raw));
  const rootFingerprints = new Set(roots.map(({ fingerprint }) => fingerprint));
  const issuers = [...roots, ...intermediates].filter((certificate) =>
    certificate.basicConstraints?.ca &&
    certificate.x509.ca &&
    certificate.keyUsage?.keyCertSign !== false &&
    isValidAt(certificate, time),
  );
  let attempts = 256;

  function walk(certificate: Certificate, seen: Set<string>, caBelow: number): boolean {
    for (const issuer of issuers) {
      if (
        seen.has(issuer.fingerprint) ||
        !issuer.basicConstraints ||
        (issuer.basicConstraints.pathLength !== null && issuer.basicConstraints.pathLength < caBelow) ||
        !certificate.issuerName.equals(issuer.subjectName)
      ) continue;
      if (attempts-- <= 0) return false;
      if (!isSignedBy(certificate, issuer)) continue;
      if (rootFingerprints.has(issuer.fingerprint)) return true;
      const selfIssued = issuer.subjectName.equals(issuer.issuerName);
      if (walk(issuer, new Set([...seen, issuer.fingerprint]), caBelow + Number(!selfIssued))) return true;
    }
    return false;
  }

  return walk(leaf, new Set([leaf.fingerprint]), 0);
}
