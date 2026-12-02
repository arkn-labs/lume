'use client';
import { z } from 'zod';

/** A refusal from the signing routes, with the stable `code` the screens branch on (`signApiError`). */
export class SignRequestError extends Error {
  constructor(readonly code: string, readonly status: number, message: string) {
    super(message);
    this.name = 'SignRequestError';
  }
}

const refusal = z.object({ code: z.string().optional(), error: z.string().optional() });

/** What the person reads for each code; the server's own sentence for the rest. */
const messages: Record<string, string> = {
  SIGN_ENVELOPE_NOT_FOUND: 'Este link não abre um documento. Confira se copiou o link inteiro do e-mail.',
  SIGN_SESSION_REQUIRED: 'Sua sessão de 30 minutos terminou. Peça um novo código para continuar.',
  SIGN_CODE_INVALID: 'Código errado ou vencido. Confira o último e-mail da Justisia.',
  SIGN_LINK_CLOSED: 'Este link de assinatura foi encerrado.',
  SIGN_RATE_LIMITED: 'Muitas tentativas seguidas. Aguarde um minuto e tente de novo.',
  SIGN_ENVELOPE_EXPIRED: 'O prazo para assinar terminou.',
  SIGN_CODE_UNAVAILABLE: 'Não conseguimos enviar o código agora. Tente de novo em instantes.',
  SIGN_TURNSTILE_REQUIRED: 'Confirme a verificação acima e tente de novo.',
  SIGN_ENVELOPE_STATE: 'O documento mudou de estado. Atualizamos a tela.',
  SIGN_INPUT_TOO_LARGE: 'O arquivo passa do limite.',
};

export const signMessage = (code: string, fallback: string) => messages[code] ?? fallback;

async function refuse(response: Response): Promise<never> {
  const body = refusal.safeParse(await response.json().catch(() => null));
  const code = (body.success && body.data.code) || `HTTP_${response.status}`;
  throw new SignRequestError(code, response.status, signMessage(code, (body.success && body.data.error) || 'Não foi possível concluir. Tente novamente.'));
}

/** JSON from a signing route. Network failures read as such, not as the browser's message. */
export async function signJsonCall(url: string, init: RequestInit = {}): Promise<unknown> {
  let response: Response;
  try { response = await fetch(url, { cache: 'no-store', ...init }); }
  catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new SignRequestError('NETWORK', 0, 'Sem conexão. Confira a internet e tente de novo.');
  }
  if (!response.ok) await refuse(response);
  return response.json().catch(() => null);
}

/** The original PDF and the digest the "sign" action must repeat. */
export async function signSourceCall(url: string, init: RequestInit = {}) {
  let response: Response;
  try { response = await fetch(url, { cache: 'no-store', ...init }); }
  catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new SignRequestError('NETWORK', 0, 'Sem conexão. Confira a internet e tente de novo.');
  }
  if (!response.ok) await refuse(response);
  return { bytes: new Uint8Array(await response.arrayBuffer()), sha256: response.headers.get('X-Sign-Source-SHA256') };
}

export function jsonInit(body: unknown, headers: Record<string, string> = {}): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) };
}

/** SHA-256 of the bytes on screen, in hex: the digest the server compares before it records a signature. */
export async function sha256Hex(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest('SHA-256', bytes.slice().buffer);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
