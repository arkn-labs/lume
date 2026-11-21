// Shared setup for the sign processor suites: a temporary local object store
// behind a recording wrapper, signer inputs for signFinalize and small PNGs.
import '../server-only-fixture';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import type { TestContext } from 'node:test';

import { PDFDocument, StandardFonts } from 'pdf-lib';

import {
  localObjectStorage, resetObjectStorageForTests, storageKey, type ObjectStorage,
} from '../../src/lib/storage';
import type { SignFinalizeInput, SignSealIdentityResult } from '../../src/lib/sign/processor-contract';

/** The processor reads its storage, seal and keyring from the environment; keep this file's own. */
export function isolateSignEnvironment() {
  for (const name of [
    'K5_RUNTIME', 'K5_CONTAINER_BINDINGS', 'R2_BUCKET', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY',
    'VAULT_STORAGE_BACKEND', 'SIGN_SEAL_P12_BASE64', 'SIGN_SEAL_P12_PASSWORD', 'SIGN_SEAL_TIMESTAMP_URL',
    'K5_CREDENTIALS_NEXT_KEY', 'K5_CREDENTIALS_PREVIOUS_KEYS',
  ]) delete process.env[name];
  process.env.K5_CREDENTIALS_KEY = randomBytes(32).toString('base64');
}

export function sha256(bytes: Uint8Array | string) {
  return createHash('sha256').update(bytes).digest('hex');
}

export type RecordingStorage = {
  root: string;
  /** Keys passed to putIfAbsent, in call order, whether or not the write happened. */
  writes: string[];
  /** Make the next putIfAbsent on this key throw, once. */
  failNextWrite(key: string): void;
  /** Hold reads of this key until the returned function is called. */
  holdReads(key: string): { reached: Promise<void>; release(): void };
  store(key: string, bytes: Uint8Array): Promise<void>;
  read(key: string): Promise<Buffer | null>;
  remove(key: string): Promise<void>;
  /** Every file under the root, relative and with forward slashes. */
  files(): string[];
};

function walk(root: string, directory = root): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = join(directory, entry.name);
    return entry.isDirectory() ? walk(root, full) : [relative(root, full).replaceAll('\\', '/')];
  });
}

/** A temporary directory removed after the file's tests, inside the runner's artifact root when there is one. */
export function temporaryDirectory(t: TestContext | { after(fn: () => Promise<void>): void }, prefix: string) {
  const directory = mkdtempSync(resolve(process.env.K5_TEST_STORAGE_ROOT ?? tmpdir(), prefix));
  t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  return directory;
}

export function recordingStorage(root: string): RecordingStorage {
  const local = localObjectStorage(root);
  const writes: string[] = [];
  const failures = new Set<string>();
  const holds = new Map<string, { gate: Promise<void>; reached: () => void }>();

  const wrapper: ObjectStorage = {
    put: (key, data, options) => local.put(key, data, options),
    async putIfAbsent(key, data, options) {
      writes.push(key);
      if (failures.delete(key)) throw new Error('falha simulada de gravação');
      if (!local.putIfAbsent) throw new Error('backend local sem putIfAbsent');
      return local.putIfAbsent(key, data, options);
    },
    get: (key, options) => local.get(key, options),
    async openRead(key, options) {
      const hold = holds.get(key);
      if (hold) {
        hold.reached();
        await hold.gate;
      }
      if (!local.openRead) throw new Error('backend local sem openRead');
      return local.openRead(key, options);
    },
    delete: (key, options) => local.delete(key, options),
  };
  resetObjectStorageForTests(wrapper);

  return {
    root,
    writes,
    failNextWrite(key) { failures.add(key); },
    holdReads(key) {
      const gate = Promise.withResolvers<void>();
      const reached = Promise.withResolvers<void>();
      holds.set(key, { gate: gate.promise, reached: reached.resolve });
      return { reached: reached.promise, release: () => { holds.delete(key); gate.resolve(); } };
    },
    async store(key, bytes) { await local.put(key, Buffer.from(bytes)); },
    async read(key) {
      try { return await local.get(key); } catch { return null; }
    },
    async remove(key) { await local.delete(key); },
    files: () => walk(root),
  };
}

export function officeKeys(officeId: string = randomUUID()) {
  return {
    officeId,
    key: (extension = '.pdf') => storageKey(officeId, randomUUID(), extension),
  };
}

/** An RGBA PNG of the given size; `width`/`height` may exceed the real pixel data to test the header limit. */
export function pngBytes(width = 8, height = 4, { headerOnly = false } = {}) {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  const rows = headerOnly ? Buffer.alloc(0) : Buffer.concat(Array.from({ length: height }, () =>
    Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 4, 0x80)])));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export async function sourcePdfBytes(text = 'Contrato de prestação de serviços') {
  const document = await PDFDocument.create();
  const page = document.addPage([612, 792]);
  page.drawText(text.normalize('NFD').replace(/[̀-ͯ]/g, ''), { x: 72, y: 700, size: 14, font: await document.embedFont(StandardFonts.Helvetica) });
  return Buffer.from(await document.save());
}

/** Stores a fresh source PDF in the office and returns a valid signFinalize input for it. */
export async function finalizeFixture(
  storage: RecordingStorage,
  sealIdentity: SignSealIdentityResult,
  { officeId = randomUUID(), title = 'Contrato de honorários' } = {},
) {
  const { key } = officeKeys(officeId);
  const sourcePdf = await sourcePdfBytes();
  const sourcePdfKey = key();
  await storage.store(sourcePdfKey, sourcePdf);
  const signedAt = Math.floor(Date.now() / 1000);
  const input: SignFinalizeInput = {
    envelope: {
      id: randomUUID(), title, status: 'completed', sourcePdfFilename: 'contrato.pdf',
      sourcePdfHash: sha256(sourcePdf), completedAt: signedAt, declinedAt: null, voidedAt: null,
    },
    signers: [{ id: 'signer-1', name: 'Maria Souza', email: 'maria@example.com', signOrder: 1, status: 'signed', signedAt }],
    fields: [{
      id: 'field-1', signerId: 'signer-1', page: 1, type: 'signature', x: 0.1, y: 0.1, width: 0.4, height: 0.05,
      value: 'Maria Souza', submittedAt: signedAt, inputMethod: 'typed',
    }],
    auditEvents: [{
      id: 'event-1', event: 'signed', actorType: 'signer', createdAt: signedAt, actorEmail: 'maria@example.com',
      ipAddress: '203.0.113.7', userAgent: 'Mozilla/5.0', metadata: { signerId: 'signer-1' },
    }],
    sourcePdfKey,
    sealIdentity,
    signingTime: signedAt,
    outputs: { signedPdf: key(), certificate: key(), recipientCertificate: key() },
  };
  return { input, sourcePdf, officeId, key };
}
