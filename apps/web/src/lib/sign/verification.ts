
import 'server-only';
import { randomUUID } from 'node:crypto';
import { database } from '@/lib/database';
import { captureOperationalError } from '@/lib/observability/report';
import { MAX_PDF_BYTES } from '@/lib/pdf-limits';
import { objectStorage, storageKey } from '@/lib/storage';
import { sha256Schema } from './contracts';
import { signVerifyPdf, SignProcessorError, type PdfVerification } from './processor';
import { SIGN_INLINE_PDF_LIMIT } from './processor-contract';
import { sha256 } from './records';

export async function lookupSignedPdfHash(raw: unknown) {
  const digest = sha256Schema.parse(raw);
  const row = await database.prepare(`SELECT e.title,e.completed_at AS "completedAt",j.seal_identity_id IS NOT NULL AS "selfSigned"
    FROM sign_finalization_job j JOIN sign_envelope e ON e.office_id=j.office_id AND e.id=j.envelope_id
    WHERE j.status='completed' AND e.status='completed' AND j.signed_pdf_sha256=?
    ORDER BY e.completed_at,e.id LIMIT 1`).get<{ title: string; completedAt: string; selfSigned: boolean }>(digest);
  if (!row) return { sha256: digest, registered: false } as const;
  return { sha256: digest, registered: true, title: row.title, completedAt: row.completedAt,
    seal: { kind: row.selfSigned ? 'self_signed' : 'configured' } } as const;
}

async function checkUploadedPdf(bytes: Uint8Array): Promise<PdfVerification> {
  if (bytes.byteLength <= SIGN_INLINE_PDF_LIMIT) return signVerifyPdf({ source: { kind: 'inline', bytes: new Uint8Array(bytes) } });
  const storage = await objectStorage();
  const key = storageKey(randomUUID(), randomUUID(), 'pdf');
  try {
    try { await storage.put(key, Buffer.from(bytes)); }
    catch { throw new SignProcessorError('SIGN_STORAGE_UNAVAILABLE'); }
    return await signVerifyPdf({ source: { kind: 'storage', key } });
  } finally {
    await storage.delete(key).catch(() => {
      captureOperationalError(new SignProcessorError('SIGN_STORAGE_UNAVAILABLE'), 'sign.verification.cleanup');
    });
  }
}

export async function verifyUploadedSignPdf(bytes: Uint8Array) {
  if (!bytes.byteLength || Buffer.from(bytes.subarray(0, 5)).toString('ascii') !== '%PDF-') throw new SignProcessorError('SIGN_INPUT_INVALID');
  if (bytes.byteLength > MAX_PDF_BYTES) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
  const verification = await checkUploadedPdf(bytes);
  if (verification.sha256 !== sha256(bytes)) throw new SignProcessorError('SIGN_INPUT_INVALID');
  return { verification, ...await lookupSignedPdfHash(verification.sha256) };
}

export function publicVerification(lookup: Awaited<ReturnType<typeof lookupSignedPdfHash>>, verification?: PdfVerification) {
  return {
    ...lookup,
    intact: verification?.intact ?? (lookup.registered ? true : null),
    signatures: verification?.signatures.map(signature => signature.valid ? signature : { valid: false }) ?? null,
    unsignedTailBytes: verification?.unsignedTailBytes ?? null,
  };
}
