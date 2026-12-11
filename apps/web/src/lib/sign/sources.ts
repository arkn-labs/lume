
import 'server-only';
import { PDFDocument } from 'pdf-lib';
import type { ArtifactRow } from '@/lib/ai-store';
import { artifactVaultFile } from '@/lib/artifact-file';
import type { WorkspaceContext } from '@/lib/application/context';
import { readPortalFile } from '@/lib/client-portal/service';
import { artifactPolicy, assertExternalDelivery, vaultPolicy } from '@/lib/content-policy';
import { database, type Transaction } from '@/lib/database';
import { feeQuotePdf } from '@/lib/honorarios/quote-pdf';
import { MAX_PDF_BYTES, MAX_PDF_PAGES } from '@/lib/pdf-limits';
import { findVaultDocument, readVaultOriginal } from '@/lib/vault';
import type { z } from 'zod';
import type { createEnvelopeInput } from './contracts';
import { invalidSignInput, missingEnvelope, sha256, staleEnvelope } from './records';
import { SignProcessorError } from './processor-contract';

type DraftSource = z.infer<typeof createEnvelopeInput>['source'];
type SourcePdf = { bytes: Uint8Array; filename: string; authorize(tx: Transaction): Promise<void> };

export async function prepareSourcePdf(context: WorkspaceContext, clientId: string, source: DraftSource): Promise<SourcePdf> {
  const officeId = context.officeId;
  if (source.kind === 'portal') {
    const published = await database.prepare(`SELECT byte_size FROM client_portal_file
      WHERE office_id=? AND client_id=? AND id=? AND kind='published' AND revoked_at IS NULL`)
      .get<{ byte_size: number }>(officeId, clientId, source.fileId);
    if (!published) throw missingEnvelope();
    if (published.byte_size > MAX_PDF_BYTES) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
    const file = await readPortalFile(officeId, clientId, source.fileId);
    if (file.mimeType !== 'application/pdf') throw invalidSignInput('Selecione um arquivo PDF.');
    const digest = sha256(file.bytes);
    return {
      bytes: file.bytes, filename: file.name,
      async authorize(tx) {
        if (!await tx.prepare(`SELECT 1 FROM client_portal_file WHERE office_id=? AND client_id=? AND id=?
          AND kind='published' AND revoked_at IS NULL AND sha256=? FOR SHARE`).get(officeId, clientId, source.fileId, digest)) throw staleEnvelope();
      },
    };
  }
  if (source.kind === 'vault') {
    const authorize = async (tx: Transaction, expectedKey?: string) => {
      const document = await findVaultDocument(officeId, source.documentId, context.userId, tx);
      if (!document) throw missingEnvelope();
      if (expectedKey && document.storedName !== expectedKey) throw staleEnvelope();
      if (document.mimeType !== 'application/pdf') throw invalidSignInput('Selecione um PDF do Cofre.');
      if (document.byteSize > MAX_PDF_BYTES) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
      const policy = await vaultPolicy(source.documentId, undefined, tx);
      await assertExternalDelivery(context.userId, policy, tx);
      return { document, digest: policy.digest };
    };
    const { document, digest } = await authorize(database);
    const bytes = await readVaultOriginal(document);
    if (sha256(bytes) !== digest) throw staleEnvelope();
    return {
      bytes, filename: document.name,
      async authorize(tx) {
        if ((await authorize(tx, document.storedName)).digest !== digest) throw staleEnvelope();
      },
    };
  }

  if (source.kind === 'proposal') {
    // The proposal's own client only: one client's fees never go to another for signature.
    const pdf = await feeQuotePdf(context, { id: source.quoteId, version: source.version });
    if (pdf.quote.clientId !== clientId) throw missingEnvelope();
    return {
      bytes: pdf.bytes, filename: pdf.name,
      async authorize(tx) {
        if (!await tx.prepare('SELECT 1 FROM fee_quote WHERE office_id=? AND created_by=? AND id=? AND client_id=? AND version>=? FOR SHARE')
          .get(officeId, context.userId, source.quoteId, clientId, source.version)) throw staleEnvelope();
      },
    };
  }

  const artifact = await database.prepare('SELECT * FROM ai_artifact WHERE id=? AND office_id=? AND user_id=?')
    .get<ArtifactRow>(source.artifactId, officeId, context.userId);
  if (!artifact) throw missingEnvelope();
  const saved = artifact.version === source.version ? artifact : await database.prepare(
    'SELECT title,content,version FROM ai_artifact_version WHERE artifact_id=? AND user_id=? AND version=?',
  ).get<Pick<typeof artifact, 'title' | 'content' | 'version'>>(artifact.id, context.userId, source.version);
  if (!saved || !saved.content.trim() || (saved === artifact && artifact.drafting)) throw staleEnvelope();
  const policy = await artifactPolicy(context, source.artifactId, database, source.version);
  await assertExternalDelivery(context.userId, policy);
  const pdf = await artifactVaultFile(context, { ...artifact, ...saved }, 'pdf');
  return {
    bytes: pdf.bytes, filename: `${saved.title.slice(0, 240)}.pdf`,
    async authorize(tx) {
      const current = await artifactPolicy(context, source.artifactId, tx, source.version);
      if (current.digest !== policy.digest) throw staleEnvelope();
      await assertExternalDelivery(context.userId, current, tx);
      await assertExternalDelivery(context.userId, pdf.policy, tx);
    },
  };
}

export async function sourcePdfPages(bytes: Uint8Array) {
  if (bytes.byteLength > MAX_PDF_BYTES) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
  if (Buffer.from(bytes.subarray(0, 5)).toString('ascii') !== '%PDF-') throw invalidSignInput('Selecione um arquivo PDF válido.');
  let pages: number;
  try {
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
    pages = pdf.getPageCount();
  } catch { throw invalidSignInput('Selecione um PDF válido e sem senha.'); }
  if (!pages) throw invalidSignInput('O PDF precisa ter pelo menos uma página.');
  if (pages > MAX_PDF_PAGES) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
  return pages;
}
