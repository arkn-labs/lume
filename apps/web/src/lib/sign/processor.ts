import 'server-only';
import type { z } from 'zod';
import { captureOperationalError } from '../observability/report';
import type { PdfVerification } from './engine/verify-cms';
import {
  assertSignInlinePdfSize, parseSignError, parseSignInput, serializeSignInput, signErrorStatus, SignProcessorError, signFinalizeInput, signFinalizeResult,
  signSealIdentityResult, signThumbnailInput, signThumbnailResult, signVerifyPdfInput, signVerifyPdfResult,
  withSignRpcDeadline, type SignFinalizeInput, type SignProcessorCode, type SignFinalizeResult, type SignProcessor,
  type SignProcessorReply, type SignProcessorRpc, type SignSealIdentityResult, type SignThumbnailInput,
  type SignThumbnailResult, type SignVerifyPdfInput,
} from './processor-contract';

export { signOutputReceiptKey, SignProcessorError } from './processor-contract';
export type {
  SignFinalizeInput, SignFinalizeResult, SignProcessorCode, SignSealIdentityResult,
  SignThumbnailInput, SignThumbnailResult, SignVerifyPdfInput,
} from './processor-contract';
export type { PdfVerification } from './engine/verify-cms';

// Match by name and code, not class: a second module copy (tsx, bundler splits) has its own class.
function asSignError(error: unknown, fallback: SignProcessorCode) {
  if (error instanceof SignProcessorError) return error;
  if (error instanceof Error && error.name === 'SignProcessorError' && 'code' in error
    && typeof error.code === 'string' && Object.hasOwn(signErrorStatus, error.code)) {
    return new SignProcessorError(error.code as SignProcessorCode);
  }
  return new SignProcessorError(fallback);
}

function hasProcessorBinding(binding: unknown): binding is { getByName(name: string): SignProcessorRpc } {
  return !!binding && typeof binding === 'object' && 'getByName' in binding && typeof binding.getByName === 'function';
}

async function invoke<T>(
  method: keyof SignProcessor,
  schema: z.ZodType<T>,
  local: (processor: SignProcessor) => Promise<T>,
  remote: (processor: SignProcessorRpc) => Promise<SignProcessorReply<T>>,
): Promise<T> {
  if (process.env.K5_RUNTIME !== 'cloudflare') {
    try {
      const { createNodeSignProcessor } = await import('./processor-node');
      return parseSignInput(schema, await local(createNodeSignProcessor()), 'SIGN_PROCESSING_FAILED');
    } catch (error) {
      const failure = asSignError(error, 'SIGN_PROCESSING_FAILED');
      if (signErrorStatus[failure.code] >= 500) captureOperationalError(failure, `sign.${method}.node`, { code: failure.code });
      throw failure;
    }
  }

  let reply: SignProcessorReply<T>;
  try {
    const { env } = await import(/* webpackIgnore: true */ 'cloudflare:workers');
    const binding = env.PROCESSORS;
    if (env.PROCESSORS_ENABLED !== 'true' || !hasProcessorBinding(binding)) {
      throw new SignProcessorError('SIGN_PROCESSOR_UNAVAILABLE');
    }
    reply = await withSignRpcDeadline(() => remote(binding.getByName('documents')));
    if (reply.ok === true) return parseSignInput(schema, reply.result, 'SIGN_PROCESSOR_UNAVAILABLE');
  } catch (error) {
    const failure = asSignError(error, 'SIGN_PROCESSOR_UNAVAILABLE');
    captureOperationalError(failure, `sign.${method}.rpc`, { code: failure.code });
    throw failure;
  }
  throw new SignProcessorError(parseSignError({ code: reply.code }).code);
}

export async function signFinalize(input: SignFinalizeInput): Promise<SignFinalizeResult> {
  const parsed = parseSignInput(signFinalizeInput, input);
  serializeSignInput(parsed);
  return invoke('signFinalize', signFinalizeResult, (local) => local.signFinalize(parsed), (remote) => remote.signFinalize(parsed));
}

export async function signVerifyPdf(input: SignVerifyPdfInput): Promise<PdfVerification> {
  const parsed = parseSignInput(signVerifyPdfInput, input);
  assertSignInlinePdfSize(parsed);
  return invoke('signVerifyPdf', signVerifyPdfResult, (local) => local.signVerifyPdf(parsed), (remote) => remote.signVerifyPdf(parsed));
}

export function signSealIdentity(): Promise<SignSealIdentityResult> {
  return invoke('signSealIdentity', signSealIdentityResult, (local) => local.signSealIdentity(), (remote) => remote.signSealIdentity());
}

export async function signThumbnail(input: SignThumbnailInput): Promise<SignThumbnailResult> {
  const parsed = parseSignInput(signThumbnailInput, input);
  return invoke('signThumbnail', signThumbnailResult, (local) => local.signThumbnail(parsed), (remote) => remote.signThumbnail(parsed));
}
