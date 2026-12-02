import { Container, type OutboundHandler } from '@cloudflare/containers';
import { processorBindingRequest, type ProcessorBindings } from './processor-bindings';
import { SENTRY_DSN } from '../lib/observability/settings';
import { MAX_DOCX_BYTES } from '../lib/document-pdf-contract';
import type { z } from 'zod';
import { captureOperationalError } from '../lib/observability/report';
import {
  parseSignError, parseSignInput, serializeSignInput, SignProcessorError, signFinalizeInput, signFinalizeResult, signPaths,
  signSealIdentityResult, signThumbnailInput, signThumbnailResult, signVerifyPdfInput, signVerifyPdfResult,
  signVerifyWirePayload, withSignRpcDeadline, type SignFinalizeInput, type SignPath, type SignProcessorReply,
  type SignProcessorRpc, type SignThumbnailInput, type SignVerifyPdfInput,
} from '../lib/sign/processor-contract';

export { ContainerProxy } from '@cloudflare/containers';
export type ProcessorRole = 'documents' | 'judicial' | 'trademarks';
export interface ProcessorEnv extends ProcessorBindings {
  PROCESSOR_DATABASE_URL: string;
  K5_CREDENTIALS_KEY?: string;
  K5_CREDENTIALS_PREVIOUS_KEYS?: string;
  K5_CREDENTIALS_NEXT_KEY?: string;
  SIGN_SEAL_P12_BASE64?: string;
  SIGN_SEAL_P12_PASSWORD?: string;
  SIGN_SEAL_TIMESTAMP_URL?: string;
  GOOGLE_OAUTH_CLIENT_ID?: string;
  GOOGLE_OAUTH_CLIENT_SECRET?: string;
  SENTRY_DSN?: string;
  SENTRY_ENVIRONMENT?: string;
  SENTRY_RELEASE?: string;
}

export class LumeProcessor extends Container<ProcessorEnv> implements SignProcessorRpc {
  defaultPort = 8080;
  sleepAfter = '30s';
  private running = false;
  envVars = {
    NODE_ENV: 'production',
    K5_CONTAINER_BINDINGS: 'true',
    VAULT_STORAGE_BACKEND: 'r2',
    VECTOR_INDEX_BACKEND: 'vectorize',
    DATABASE_URL: this.env.PROCESSOR_DATABASE_URL,
    K5_CREDENTIALS_KEY: this.env.K5_CREDENTIALS_KEY ?? '',
    K5_CREDENTIALS_PREVIOUS_KEYS: this.env.K5_CREDENTIALS_PREVIOUS_KEYS ?? '',
    K5_CREDENTIALS_NEXT_KEY: this.env.K5_CREDENTIALS_NEXT_KEY ?? '',
    ...(this.env.SIGN_SEAL_P12_BASE64 === undefined ? {} : { SIGN_SEAL_P12_BASE64: this.env.SIGN_SEAL_P12_BASE64 }),
    ...(this.env.SIGN_SEAL_P12_PASSWORD === undefined ? {} : { SIGN_SEAL_P12_PASSWORD: this.env.SIGN_SEAL_P12_PASSWORD }),
    ...(this.env.SIGN_SEAL_TIMESTAMP_URL === undefined ? {} : { SIGN_SEAL_TIMESTAMP_URL: this.env.SIGN_SEAL_TIMESTAMP_URL }),
    GOOGLE_OAUTH_CLIENT_ID: this.env.GOOGLE_OAUTH_CLIENT_ID ?? '',
    GOOGLE_OAUTH_CLIENT_SECRET: this.env.GOOGLE_OAUTH_CLIENT_SECRET ?? '',
    SENTRY_DSN: this.env.SENTRY_DSN ?? SENTRY_DSN,
    SENTRY_ENVIRONMENT: this.env.SENTRY_ENVIRONMENT ?? 'staging',
    SENTRY_RELEASE: this.env.SENTRY_RELEASE ?? '',
  };

  async convertPdf(input: Uint8Array): Promise<Uint8Array> {
    if (input.byteLength > MAX_DOCX_BYTES) throw new Error('Documento excede o limite de conversão.');
    const heartbeat = setInterval(() => this.renewActivityTimeout(), 15_000);
    try {
      const response = await this.containerFetch('http://container/convert/pdf', { method: 'POST', body: new Uint8Array(input) });
      if (!response.ok) throw new Error('Conversão PDF indisponível.');
      return new Uint8Array(await response.arrayBuffer());
    } finally { clearInterval(heartbeat); this.renewActivityTimeout(); }
  }

  async renderPdfcn(input: { title: string; content: string; officeName?: string | null; branding?: import('../lib/document-pdfcn-model').OfficePdfBranding | null }): Promise<Uint8Array> {
    if (input.content.length > 500_000 || input.title.length > 500 || (input.officeName?.length ?? 0) > 200 || (input.branding?.logoDataUri?.length ?? 0) > 750_000) throw new Error('Documento excede o limite de exportação.');
    const heartbeat = setInterval(() => this.renewActivityTimeout(), 15_000);
    try {
      const response = await this.containerFetch('http://container/render/pdfcn', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
      if (!response.ok) throw new Error('Geração PDF indisponível.');
      return new Uint8Array(await response.arrayBuffer());
    } finally { clearInterval(heartbeat); this.renewActivityTimeout(); }
  }

  signFinalize(input: SignFinalizeInput) {
    return this.#callSign(signPaths.signFinalize, () => parseSignInput(signFinalizeInput, input), signFinalizeResult);
  }

  signVerifyPdf(input: SignVerifyPdfInput) {
    return this.#callSign(signPaths.signVerifyPdf, () => signVerifyWirePayload(parseSignInput(signVerifyPdfInput, input)), signVerifyPdfResult);
  }

  signSealIdentity() {
    return this.#callSign(signPaths.signSealIdentity, () => ({}), signSealIdentityResult);
  }

  signThumbnail(input: SignThumbnailInput) {
    return this.#callSign(signPaths.signThumbnail, () => parseSignInput(signThumbnailInput, input), signThumbnailResult);
  }

  async #callSign<T>(path: SignPath, payload: () => unknown, result: z.ZodType<T>): Promise<SignProcessorReply<T>> {
    const heartbeat = setInterval(() => this.renewActivityTimeout(), 15_000);
    try {
      const body = serializeSignInput(payload());
      return await withSignRpcDeadline(async (signal) => {
        const response = await this.containerFetch(`http://container${path}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal,
        });
        if (response.headers.get('content-type')?.split(';', 1)[0] !== 'application/json') {
          throw new SignProcessorError('SIGN_PROCESSOR_UNAVAILABLE');
        }
        const value: unknown = await response.json();
        if (!response.ok) return { ok: false, code: parseSignError(value).code };
        return { ok: true, result: parseSignInput(result, value, 'SIGN_PROCESSOR_UNAVAILABLE') };
      });
    } catch (error) {
      const failure = error instanceof SignProcessorError ? error : new SignProcessorError('SIGN_PROCESSOR_UNAVAILABLE');
      if (failure.code === 'SIGN_TIMEOUT' || failure.code === 'SIGN_PROCESSOR_UNAVAILABLE') {
        captureOperationalError(failure, `processor${path}.transport`, { code: failure.code });
      }
      return { ok: false, code: failure.code };
    } finally { clearInterval(heartbeat); this.renewActivityTimeout(); }
  }

  async run(role: ProcessorRole): Promise<void> {
    if (role !== 'documents' && role !== 'judicial' && role !== 'trademarks') throw new Error('Processador inválido.');
    if (!this.env.PROCESSOR_DATABASE_URL || (!this.env.K5_CREDENTIALS_KEY && !this.env.K5_CREDENTIALS_NEXT_KEY)) throw new Error('Processador sem configuração de banco ou credenciais.');
    if (this.running) return;
    this.running = true;
    // OCR and provider calls can take longer than the idle timeout. Keep only active jobs alive.
    const heartbeat = setInterval(() => this.renewActivityTimeout(), 15_000);
    try {
      const response = await this.containerFetch(`http://container/run/${role}`, { method: 'POST' });
      await response.arrayBuffer();
      if (!response.ok) throw new Error(`Processador ${role} respondeu ${response.status}.`);
    } finally {
      clearInterval(heartbeat);
      this.running = false;
      this.renewActivityTimeout();
    }
  }
}

// The SDK setter registers handlers by class name; a static field bypasses it.
const bindingHosts: Record<string, OutboundHandler> = {
  'k5-bindings': (request, env) => processorBindingRequest(request, env as ProcessorBindings),
};
LumeProcessor.outboundByHost = bindingHosts;
