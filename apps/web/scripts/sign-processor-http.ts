import type { IncomingMessage, ServerResponse } from 'node:http';
import { Worker } from 'node:worker_threads';
import { captureOperationalError } from './sentry-worker';
import {
  parseSignError, SIGN_BODY_LIMIT, SIGN_EXECUTION_MS, signErrorStatus, SignProcessorError, type SignPath,
} from '../src/lib/sign/processor-contract';

const BODY_READ_MS = 10_000;
let busy = false;
const THREAD_ENV = [
  'NODE_ENV', 'K5_CONTAINER_BINDINGS', 'K5_CREDENTIALS_KEY', 'K5_CREDENTIALS_NEXT_KEY', 'K5_CREDENTIALS_PREVIOUS_KEYS',
  'SIGN_SEAL_P12_BASE64', 'SIGN_SEAL_P12_PASSWORD', 'SIGN_SEAL_TIMESTAMP_URL',
  // Without these, os.tmpdir() on Windows resolves to `undefined\temp` under the working directory.
  'TMPDIR', 'TEMP', 'TMP', 'SystemRoot',
];

function readJson(request: IncomingMessage): Promise<unknown> {
  if (Number(request.headers['content-length']) > SIGN_BODY_LIMIT) {
    throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
  }
  if (request.headers['content-type']?.split(';', 1)[0] !== 'application/json') {
    throw new SignProcessorError('SIGN_INPUT_INVALID');
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const timer = setTimeout(() => fail('SIGN_TIMEOUT'), BODY_READ_MS);

    function cleanup() {
      clearTimeout(timer);
      request.off('data', onData).off('end', onEnd).off('close', onClose).off('error', onClose);
    }
    function fail(code: SignProcessorError['code']) {
      cleanup();
      request.pause();
      reject(new SignProcessorError(code));
    }
    function onData(chunk: Buffer) {
      size += chunk.length;
      if (size > SIGN_BODY_LIMIT) fail('SIGN_INPUT_TOO_LARGE');
      else chunks.push(chunk);
    }
    function onEnd() {
      cleanup();
      try { resolve(JSON.parse(Buffer.concat(chunks, size).toString('utf8'))); }
      catch { reject(new SignProcessorError('SIGN_INPUT_INVALID')); }
    }
    function onClose() { fail('SIGN_INPUT_INVALID'); }

    request.on('data', onData).once('end', onEnd).once('close', onClose).once('error', onClose);
  });
}

async function runThread(path: SignPath, body: unknown, deadline: number, response: ServerResponse) {
  const env: Record<string, string> = {};
  for (const name of THREAD_ENV) {
    const value = process.env[name];
    if (value !== undefined) env[name] = value;
  }
  let worker: Worker | undefined;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let onClose: (() => void) | undefined;
  try {
    const thread = worker = new Worker(new URL('./sign-processor-thread.ts', import.meta.url), {
      workerData: { path, body, deadline }, env, stdout: true, stderr: true,
      resourceLimits: { maxOldGenerationSizeMb: 384 },
    });
    // Dependencies may print PDF parser diagnostics. Only the typed result leaves the thread.
    thread.stdout.resume();
    thread.stderr.resume();
    return await new Promise<string>((resolve, reject) => {
      const timeout = () => reject(new SignProcessorError('SIGN_TIMEOUT'));
      timer = setTimeout(timeout, Math.max(0, deadline - Date.now()));
      onClose = timeout;
      response.once('close', onClose);
      if (response.destroyed) timeout();
      thread.once('message', (value: unknown) => {
        if (Date.now() >= deadline) timeout();
        else if (typeof value === 'string') resolve(value);
        else {
          try { reject(new SignProcessorError(parseSignError(value).code)); } catch (error) { reject(error); }
        }
      });
      const failed = () => reject(new SignProcessorError('SIGN_PROCESSING_FAILED'));
      thread.once('error', failed).once('exit', failed);
    });
  } finally {
    clearTimeout(timer);
    if (onClose) response.off('close', onClose);
    // Keep the slot occupied until the old thread exits, even after the RPC times out.
    if (worker) void worker.terminate().finally(() => { busy = false; }).catch(() => undefined);
    else busy = false;
  }
}

export async function handleSignProcessorRequest(path: SignPath, request: IncomingMessage, response: ServerResponse) {
  const deadline = Date.now() + SIGN_EXECUTION_MS;
  let ownsSlot = false;
  let runningThread = false;
  try {
    if (busy) throw new SignProcessorError('SIGN_BUSY');
    busy = ownsSlot = true;
    const body = await readJson(request);
    runningThread = true;
    const result = await runThread(path, body, deadline, response);
    if (!response.destroyed) response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(result);
  } catch (error) {
    const failure = error instanceof SignProcessorError ? error : new SignProcessorError('SIGN_PROCESSING_FAILED');
    if (signErrorStatus[failure.code] >= 500 && failure.code !== 'SIGN_BUSY') {
      captureOperationalError(failure, `processor${path}`, { code: failure.code });
    }
    if (!response.destroyed) response.writeHead(signErrorStatus[failure.code], {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store', Connection: 'close',
    }).end(JSON.stringify({ code: failure.code }));
  } finally {
    if (ownsSlot && !runningThread) busy = false;
  }
}
