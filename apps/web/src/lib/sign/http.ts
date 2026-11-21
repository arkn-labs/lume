
import 'server-only';
import { ZodError } from 'zod';
import { workspaceContext, type WorkspaceContext } from '@/lib/application/context';
import { CapabilityError, statusForCapabilityError } from '@/lib/capabilities/errors';
import { DocumentPdfError } from '@/lib/document-pdf-contract';
import { captureOperationalError } from '@/lib/observability/report';
import { auditRequestFrom, withAuditHeaders } from '@/lib/office-audit/request';
import { StorageError } from '@/lib/storage';
import { VaultHttpError } from '@/lib/vault';
import { ApiError, apiWorkspace } from '@/lib/workspace-api';
import { isTrustedOrigin } from '@/lib/trusted-origins';
import { turnstileEnabled, verifyTurnstile } from '@/lib/turnstile';
import { enforceSignRateLimit } from './rate-limit';
import { EnvelopeError } from './records';
import { SignProcessorError, signErrorStatus, type SignProcessorCode } from './processor-contract';
import { requireSignToken, type SignOpaqueToken } from './tokens';

const processorMessages: Record<SignProcessorCode, string> = {
  SIGN_INPUT_INVALID: 'Confira os dados ou o arquivo enviado.',
  SIGN_INPUT_TOO_LARGE: 'O arquivo ou a solicitação excede o limite.',
  SIGN_OBJECT_NOT_FOUND: 'Arquivo não encontrado.',
  SIGN_OUTPUT_CONFLICT: 'Não foi possível concluir a gravação do arquivo.',
  SIGN_BUSY: 'O processamento está ocupado. Tente novamente.',
  SIGN_SEAL_UNAVAILABLE: 'O selo de assinatura está indisponível.',
  SIGN_STORAGE_UNAVAILABLE: 'O armazenamento está indisponível.',
  SIGN_PROCESSOR_UNAVAILABLE: 'O processador de assinaturas está indisponível.',
  SIGN_TIMEOUT: 'O processamento excedeu o tempo limite.',
  SIGN_PROCESSING_FAILED: 'Não foi possível processar a assinatura.',
};

const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
export function signJson(value: unknown, status = 200) {
  return Response.json(value, { status, headers });
}

export function signApiError(error: unknown) {
  const reply = (status: number, code: string, message: string) => signJson({ code, error: message }, status);
  if (error instanceof EnvelopeError) return reply(error.status, error.code, error.message);
  if (error instanceof SignProcessorError) return reply(signErrorStatus[error.code], error.code, processorMessages[error.code]);
  if (error instanceof StorageError) return error.code === 'not_found'
    ? reply(404, 'SIGN_OBJECT_NOT_FOUND', processorMessages.SIGN_OBJECT_NOT_FOUND)
    : reply(503, 'SIGN_STORAGE_UNAVAILABLE', processorMessages.SIGN_STORAGE_UNAVAILABLE);
  if (error instanceof CapabilityError) return reply(statusForCapabilityError(error), `SIGN_${error.code}`, error.message);
  if (error instanceof ZodError || error instanceof SyntaxError) return reply(400, 'SIGN_INPUT_INVALID', 'Confira os dados enviados.');
  if (error instanceof ApiError || error instanceof VaultHttpError || error instanceof DocumentPdfError) {
    const code = { 400: 'SIGN_INPUT_INVALID', 401: 'SIGN_UNAUTHENTICATED', 403: 'SIGN_FORBIDDEN', 404: 'SIGN_OBJECT_NOT_FOUND',
      413: 'SIGN_INPUT_TOO_LARGE', 503: 'SIGN_STORAGE_UNAVAILABLE' }[error.status];
    if (code) return reply(error.status, code, error.message);
  }
  captureOperationalError(new SignProcessorError('SIGN_PROCESSING_FAILED'), 'sign.api', { type: error instanceof Error ? error.name : typeof error });
  return reply(500, 'SIGN_PROCESSING_FAILED', 'Não foi possível concluir a operação.');
}

export function officeSignRoute(request: Request, write: boolean, run: (context: WorkspaceContext) => Promise<Response>) {
  return withAuditHeaders(request.headers, async () => {
    try { return await run(workspaceContext(await apiWorkspace(request, write))); }
    catch (error) { return signApiError(error); }
  });
}

export function signPdfResponse(file: { bytes: Uint8Array; mimeType: string; name: string }, inline = false) {
  let offset = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      const end = Math.min(offset + 64 * 1024, file.bytes.byteLength);
      controller.enqueue(file.bytes.subarray(offset, end));
      offset = end;
      if (offset === file.bytes.byteLength) controller.close();
    },
  });
  return new Response(stream, { headers: {
    ...headers, 'Content-Type': file.mimeType, 'Content-Length': String(file.bytes.byteLength),
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="documento.pdf"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    'X-Content-Type-Options': 'nosniff',
  } });
}

export function portalSignRoute(request: Request, run: () => Promise<Response>) {
  return withAuditHeaders(request.headers, async () => {
    try { return await run(); }
    catch (error) { return signApiError(error); }
  });
}

const publicSignLimits = {
  read: { max: 60, seconds: 60 },
  source: { max: 15, seconds: 60 },
  'code-send': { max: 10, seconds: 600 },
  'code-verify': { max: 30, seconds: 600 },
  action: { max: 30, seconds: 60 },
  download: { max: 30, seconds: 60 },
  verify: { max: 10, seconds: 600 },
};

export function publicSignRoute(request: Request, operation: keyof typeof publicSignLimits, run: (ip: string | null) => Promise<Response>) {
  return portalSignRoute(request, async () => {
    const origin = request.headers.get('origin');
    if (request.method === 'POST' && origin && !isTrustedOrigin(origin)) {
      throw new EnvelopeError('SIGN_FORBIDDEN', 403, 'Origem não autorizada.');
    }
    const { ipAddress } = auditRequestFrom(request.headers);
    const { max, seconds } = publicSignLimits[operation];
    await enforceSignRateLimit(`${operation}-ip`, ipAddress ?? 'sem-ip', max, seconds);
    return run(ipAddress);
  });
}

export function publicSignerRoute(
  request: Request,
  operation: Exclude<keyof typeof publicSignLimits, 'download' | 'verify'>,
  run: (token: SignOpaqueToken, ip: string | null) => Promise<Response>,
) {
  try {
    const token = requireSignToken(request.headers.get('X-Signum-Sign-Token'));
    return publicSignRoute(request, operation, ip => run(token, ip));
  } catch (error) {
    return signApiError(error);
  }
}

export async function requireSignTurnstile(token: string | undefined, ip: string | null, action: 'sign-code' | 'sign-verify') {
  if (turnstileEnabled() && !await verifyTurnstile(token ?? '', ip, action)) {
    throw new EnvelopeError('SIGN_TURNSTILE_REQUIRED', 403, 'Confirme que você é uma pessoa e tente novamente.');
  }
}
