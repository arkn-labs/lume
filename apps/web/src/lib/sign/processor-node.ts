import { createHash, X509Certificate } from 'node:crypto';
import { EncryptedPDFError, PDFParsingError } from 'pdf-lib';
import { ContainerBindingError } from '../container-bindings';
import { MAX_PDF_BYTES } from '../pdf-limits';
import { parseCredentialKeyring } from '../platform-crypto';
import { objectStorage, StorageError } from '../storage';
import { canonicalJson } from './engine/canonical-json';
import { finalizeEnvelopeWithArtifacts, PdfFinalizeError } from './engine/pdf-finalize';
import { PdfSealError } from './engine/pdf-seal';
import { createSealIdentity, loadSealConfiguration } from './engine/seal-identity';
import { renderPdfThumbnail, THUMBNAIL_MAX_BYTES, ThumbnailValidationError } from './engine/thumbnails';
import { verifyPdfSignatures } from './engine/verify-cms';
import {
  parseSignInput, serializeSignInput, SIGN_EXECUTION_MS, SignProcessorError,
  signFinalizeInput, signOutputReceiptKey, signSealIdentityResult, signThumbnailInput, signVerifyPdfInput, signVerifyWirePayload,
  type SignProcessor,
} from './processor-contract';

const MAX_IMAGE_BYTES = 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 8 * MAX_IMAGE_BYTES;
const MAX_IMAGE_DIMENSION = 2_048;
const PNG_HEADER = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function sha256(value: Uint8Array | string) {
  return createHash('sha256').update(value).digest('hex');
}

function isMissing(error: unknown) {
  return (error instanceof StorageError && error.code === 'not_found') ||
    (error instanceof ContainerBindingError && error.status === 404) ||
    (error instanceof Error && 'code' in error && error.code === 'ENOENT');
}

async function readStream(stream: ReadableStream<Uint8Array>, limit: number, signal: AbortSignal) {
  const reader = stream.getReader();
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    signal.throwIfAborted();
    while (true) {
      const next = await reader.read();
      signal.throwIfAborted();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > limit) {
        cancel();
        throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
      }
      chunks.push(next.value);
    }
    return Buffer.concat(chunks, size);
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

function checkPdf(bytes: Buffer) {
  if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') throw new SignProcessorError('SIGN_INPUT_INVALID');
  return bytes;
}

function checkPng(bytes: Buffer) {
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(PNG_HEADER) || bytes.toString('ascii', 12, 16) !== 'IHDR') {
    throw new SignProcessorError('SIGN_INPUT_INVALID');
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (!width || !height) throw new SignProcessorError('SIGN_INPUT_INVALID');
  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
}

function sealResult<T>(operation: () => T): T {
  try { return operation(); } catch { throw new SignProcessorError('SIGN_SEAL_UNAVAILABLE'); }
}

function execution(deadline: number) {
  const controller = new AbortController();
  const { signal } = controller;
  const timeout = new SignProcessorError('SIGN_TIMEOUT');
  const checkTime = () => {
    if (Date.now() >= deadline) controller.abort(timeout);
    signal.throwIfAborted();
  };

  async function run<T>(operation: () => Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => { controller.abort(timeout); reject(timeout); }, Math.max(0, deadline - Date.now()));
        }),
        (async () => {
          checkTime();
          const result = await operation();
          checkTime();
          return result;
        })(),
      ]);
    } catch (error) {
      checkTime();
      if (error instanceof SignProcessorError) throw error;
      if (error instanceof PdfSealError) throw new SignProcessorError('SIGN_SEAL_UNAVAILABLE');
      if (error instanceof PdfFinalizeError || error instanceof ThumbnailValidationError || error instanceof PDFParsingError || error instanceof EncryptedPDFError) {
        throw new SignProcessorError('SIGN_INPUT_INVALID');
      }
      throw new SignProcessorError('SIGN_PROCESSING_FAILED');
    } finally {
      clearTimeout(timer);
    }
  }

  async function readObject(key: string, limit: number): Promise<Buffer | null> {
    checkTime();
    try {
      const storage = await objectStorage();
      if (storage.openRead) return await readStream(await storage.openRead(key, { signal }), limit, signal);
      if (storage.getStream) return await readStream(await storage.getStream(key), limit, signal);
      const bytes = await storage.get(key, { signal });
      if (bytes.length > limit) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
      return bytes;
    } catch (error) {
      checkTime();
      if (isMissing(error)) return null;
      if (error instanceof SignProcessorError) throw error;
      throw new SignProcessorError('SIGN_STORAGE_UNAVAILABLE');
    }
  }

  async function readInput(key: string, limit: number, expectedHash?: string) {
    const bytes = await readObject(key, limit);
    if (!bytes) throw new SignProcessorError('SIGN_OBJECT_NOT_FOUND');
    if (!bytes.length || (expectedHash && sha256(bytes) !== expectedHash)) throw new SignProcessorError('SIGN_INPUT_INVALID');
    return bytes;
  }

  async function writeOnce(key: string, bytes: Buffer) {
    checkTime();
    try {
      const storage = await objectStorage();
      if (!storage.putIfAbsent) throw new SignProcessorError('SIGN_STORAGE_UNAVAILABLE');
      return await storage.putIfAbsent(key, bytes, { signal });
    } catch {
      checkTime();
      throw new SignProcessorError('SIGN_STORAGE_UNAVAILABLE');
    }
  }

  // Reads at most one chunk: any byte at the destination means it is taken.
  async function exists(key: string) {
    try { return await readObject(key, 0) !== null; } catch (error) {
      if (error instanceof SignProcessorError && error.code === 'SIGN_INPUT_TOO_LARGE') return true;
      throw error;
    }
  }

  async function reserveOutput(key: string, fingerprint: string) {
    const receipt = signOutputReceiptKey(key);
    let owner = await readObject(receipt, 64);
    if (!owner) {
      // A fresh destination must be empty. A concurrent signing writer creates its receipt first.
      if (await exists(key)) owner = await readObject(receipt, 64);
      else if (await writeOnce(receipt, Buffer.from(fingerprint))) return;
      else owner = await readObject(receipt, 64);
    }
    if (owner?.toString() !== fingerprint) throw new SignProcessorError('SIGN_OUTPUT_CONFLICT');
  }

  async function publish(key: string, limit: number, generate: () => Promise<Uint8Array>) {
    let bytes = await readObject(key, limit);
    if (!bytes) {
      const output = await generate();
      if (!output.byteLength || output.byteLength > limit) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
      const candidate = Buffer.from(output.buffer, output.byteOffset, output.byteLength);
      bytes = await writeOnce(key, candidate) ? candidate : await readObject(key, limit);
    }
    if (!bytes?.length) throw new SignProcessorError('SIGN_STORAGE_UNAVAILABLE');
    return { key, sha256: sha256(bytes), byteSize: bytes.byteLength };
  }

  return { run, readInput, reserveOutput, publish };
}

export function createNodeSignProcessor(deadline = Date.now() + SIGN_EXECUTION_MS): SignProcessor {
  return {
    signFinalize(request) {
      const { run, readInput, reserveOutput, publish } = execution(deadline);
      return run(async () => {
        const input = parseSignInput(signFinalizeInput, request);
        serializeSignInput(input);
        const { sealIdentity, signingTime, sourcePdfKey, images = [], signedRevision, outputs, ...records } = input;
        const config = sealResult(() => {
          const external = process.env.SIGN_SEAL_P12_BASE64?.trim();
          const fallback = !external && sealIdentity ? { stored: sealIdentity, key: parseCredentialKeyring() } : undefined;
          return { ...loadSealConfiguration(fallback), signingTime: new Date(signingTime * 1_000) };
        });
        const sourcePdf = checkPdf(await readInput(sourcePdfKey, MAX_PDF_BYTES, records.envelope.sourcePdfHash));
        const revision = signedRevision && checkPdf(await readInput(signedRevision.key, MAX_PDF_BYTES, signedRevision.sha256));
        const imageBytes = new Map<string, Uint8Array>();
        let remainingImageBytes = MAX_TOTAL_IMAGE_BYTES;
        for (const image of images) {
          const bytes = await readInput(image.key, Math.min(MAX_IMAGE_BYTES, remainingImageBytes), image.sha256);
          checkPng(bytes);
          imageBytes.set(image.key, bytes);
          remainingImageBytes -= bytes.length;
        }

        const fingerprint = sha256(canonicalJson({
          operation: 'sign-finalize-v1', ...input, sealIdentity: config.identity.certificateChainPem, timestampUrl: config.timestampUrl,
        }));
        for (const key of Object.values(outputs)) await reserveOutput(key, fingerprint);

        return finalizeEnvelopeWithArtifacts({ ...records, sourcePdf, images: imageBytes, signedRevision: revision }, config,
          (name, generate) => publish(outputs[name], MAX_PDF_BYTES, generate));
      });
    },
    signVerifyPdf(request) {
      const { run, readInput } = execution(deadline);
      return run(async () => {
        const input = parseSignInput(signVerifyPdfInput, request);
        serializeSignInput(signVerifyWirePayload(input));
        const { source, at, trustStore, timestampTrustStore } = input;
        try {
          for (const certificate of [...(trustStore ?? []), ...(timestampTrustStore ?? [])]) new X509Certificate(certificate);
        } catch { throw new SignProcessorError('SIGN_INPUT_INVALID'); }
        const bytes = source.kind === 'storage' ? await readInput(source.key, MAX_PDF_BYTES) : source.bytes;
        return verifyPdfSignatures(bytes, { now: at === undefined ? undefined : new Date(at * 1_000), trustStore, timestampTrustStore });
      });
    },
    signSealIdentity() {
      return execution(deadline).run(async () => sealResult(() =>
        parseSignInput(signSealIdentityResult, createSealIdentity(parseCredentialKeyring()), 'SIGN_SEAL_UNAVAILABLE')));
    },
    signThumbnail(request) {
      const { run, readInput, reserveOutput, publish } = execution(deadline);
      return run(async () => {
        const input = parseSignInput(signThumbnailInput, request);
        const pdf = checkPdf(await readInput(input.source.key, MAX_PDF_BYTES, input.source.sha256));
        const fingerprint = sha256(canonicalJson({ operation: 'sign-thumbnail-v1', ...input }));
        await reserveOutput(input.outputKey, fingerprint);
        return publish(input.outputKey, THUMBNAIL_MAX_BYTES, () => renderPdfThumbnail(pdf));
      });
    },
  };
}
