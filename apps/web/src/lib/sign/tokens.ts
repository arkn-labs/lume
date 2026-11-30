import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { personalChatEnvironment } from '@/lib/personal-chat/environment';
import { parseCredentialKeyring } from '@/lib/platform-crypto';
import { missingEnvelope, sha256, type EnvelopeKey } from './records';

const signOpaqueToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/).brand<'SignOpaqueToken'>();
export type SignOpaqueToken = z.infer<typeof signOpaqueToken>;

export function requireSignToken(value: string | null): SignOpaqueToken {
  const parsed = signOpaqueToken.safeParse(value);
  if (!parsed.success) throw missingEnvelope();
  return parsed.data;
}

export function signKeyring() {
  const env = personalChatEnvironment();
  return parseCredentialKeyring(env.K5_CREDENTIALS_KEY, env.K5_CREDENTIALS_PREVIOUS_KEYS, env.K5_CREDENTIALS_NEXT_KEY);
}

export function sameSignHash(left: string, right: string) {
  return left.length === right.length && timingSafeEqual(Buffer.from(left, 'ascii'), Buffer.from(right, 'ascii'));
}

function mac(key: Uint8Array, purpose: string, parts: string[]) {
  return createHmac('sha256', key).update(JSON.stringify(['lume:sign:v1', purpose, ...parts]));
}

function linkToken(key: Uint8Array, kind: 'signer' | 'download', scope: EnvelopeKey, id: string) {
  return mac(key, kind, [scope.officeId, scope.envelopeId, id]).digest('base64url');
}

// A HMAC deriva o token de um UUID aleatório do signatário ou da linha de download.
// O UUID não autoriza acesso. Do token, o banco guarda apenas o SHA-256.
export function newSignLinkHash(kind: 'signer' | 'download', scope: EnvelopeKey, id: string, key = signKeyring().current.key) {
  return sha256(linkToken(key, kind, scope, id));
}

export function recoverSignLink(kind: 'signer' | 'download', scope: EnvelopeKey, id: string, hash: string) {
  for (const key of signKeyring().keys.values()) {
    const token = linkToken(key, kind, scope, id);
    if (sameSignHash(sha256(token), hash)) return token;
  }
  return null;
}

export function signerCodeHash(key: Uint8Array, id: string, code: string) {
  return mac(key, 'email-code', [id, code]).digest('hex');
}

const SESSION_SECONDS = 30 * 60;
const sessionCookie = '__Secure-lume-sign';
const sessionValue = z.string().regex(/^[0-9a-f]{16}\.\d{10}\.\d{10}\.([0-9a-f]{64})$/);

type SessionScope = EnvelopeKey & { signerId: string; tokenHash: string };
function sessionMac(key: Uint8Array, scope: SessionScope, issued: string, expiry: string) {
  return mac(key, 'session', [scope.officeId, scope.envelopeId, scope.signerId, scope.tokenHash, issued, expiry]).digest('hex');
}

export function makeSignerSession(scope: SessionScope) {
  const { key, id } = signKeyring().current;
  const now = Math.floor(Date.now() / 1000);
  const issued = String(now);
  const expiry = String(now + SESSION_SECONDS);
  const value = [id, issued, expiry, sessionMac(key, scope, issued, expiry)].join('.');
  return `${sessionCookie}=${value}; Path=/api/sign/public; Max-Age=${SESSION_SECONDS}; HttpOnly; Secure; SameSite=Strict`;
}

export function hasSignerSession(headers: Headers, scope: SessionScope) {
  const prefix = `${sessionCookie}=`;
  const raw = headers.get('cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix))?.slice(prefix.length);
  if (!raw || !sessionValue.safeParse(raw).success) return false;
  const [id, issued, expiry, signature] = raw.split('.');
  const now = Math.floor(Date.now() / 1000);
  if (Number(issued) > now || Number(expiry) <= now || Number(expiry) - Number(issued) !== SESSION_SECONDS) return false;
  const key = signKeyring().keys.get(id);
  return Boolean(key && sameSignHash(sessionMac(key, scope, issued, expiry), signature));
}
