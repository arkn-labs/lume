
import 'server-only';
import { z } from 'zod';
import { database, type Transaction } from '@/lib/database';
import type { WorkspaceContext } from '@/lib/application/context';
import { type Envelope, missingEnvelope, readEnvelope, readVerifiedSignObject, requireSignOffice } from './records';

export const signOfficeDownload = z.enum(['source', 'thumbnail', 'signed', 'certificate']);
type ExportArtifact = 'signed' | 'certificate' | 'recipient-certificate';

export async function readSignEnvelopeFile(tx: Transaction, envelope: Envelope, kind: z.infer<typeof signOfficeDownload> | ExportArtifact) {
  const officeId = envelope.office_id;
  const name = envelope.source_pdf_filename.replace(/\.pdf$/i, '');
  const pdf = (bytes: Uint8Array, name: string) => ({ bytes, mimeType: 'application/pdf', name });
  if (kind === 'source') return pdf(await readVerifiedSignObject(officeId, envelope.source_pdf_key, envelope.source_pdf_sha256, envelope.source_pdf_size), `${name}.pdf`);
  if (kind === 'thumbnail') {
    if (!envelope.thumbnail_sha256) throw missingEnvelope();
    return { bytes: await readVerifiedSignObject(officeId, envelope.thumbnail_key, envelope.thumbnail_sha256),
      name: `${name}.jpg`, mimeType: 'image/jpeg' };
  }
  if (envelope.status !== 'completed') throw missingEnvelope();
  const artifacts = {
    signed: { prefix: 'signed_pdf', suffix: 'assinado' },
    certificate: { prefix: 'certificate', suffix: 'certificado-interno' },
    'recipient-certificate': { prefix: 'recipient_certificate', suffix: 'certificado' },
  };
  const { prefix, suffix } = artifacts[kind];
  const artifact = await tx.prepare(`SELECT ${prefix}_key AS key,${prefix}_sha256 AS sha256,${prefix}_size AS size
    FROM sign_finalization_job WHERE office_id=? AND envelope_id=? AND status='completed'`)
    .get<{ key: string; sha256: string; size: number }>(officeId, envelope.id);
  if (!artifact) throw missingEnvelope();
  return pdf(await readVerifiedSignObject(officeId, artifact.key, artifact.sha256, artifact.size), `${name}-${suffix}.pdf`);
}

export async function downloadSignEnvelope(context: WorkspaceContext, envelopeId: string, kind: z.infer<typeof signOfficeDownload>) {
  await requireSignOffice(context);
  const key = { officeId: context.officeId, envelopeId };
  const envelope = await readEnvelope(database, key);
  const file = await readSignEnvelopeFile(database, envelope, kind);
  await requireSignOffice(context);
  await readEnvelope(database, key);
  return file;
}
