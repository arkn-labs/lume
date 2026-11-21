
import 'server-only';
import { ZodError } from 'zod';
import { workspaceContext, type WorkspaceContext } from '@/lib/application/context';
import { CapabilityError, statusForCapabilityError } from '@/lib/capabilities/errors';
import { DocumentPdfError } from '@/lib/document-pdf-contract';
import { captureOperationalError } from '@/lib/observability/report';
import { withAuditHeaders } from '@/lib/office-audit/request';
import { StorageError } from '@/lib/storage';
import { VaultHttpError } from '@/lib/vault';
import { ApiError, apiWorkspace } from '@/lib/workspace-api';
import { EnvelopeError } from './records';
import { SignProcessorError, signErrorStatus, type SignProcessorCode } from './processor-contract';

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

const headers = { 'Cache-Control': 'private, no-store' };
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
