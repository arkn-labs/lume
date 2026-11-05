import { z } from 'zod';
import { PushTransportError, type PushResult } from '@k5/contracts/notifications/push-contract';

/**
 * Push to the native app's phones: Firebase Cloud Messaging for Android and Apple's APNs for iPhones.
 * Both speak HTTPS with a signed JWT, so they run on WebCrypto and fetch, in the Cloudflare worker and in Node.
 */

/** What reaches the lock screen: generic text only, never a client's name or a case's content. */
export type NativePushMessage = {
  token: string;
  apnsEnvironment?: 'sandbox' | 'production';
  title: string;
  body: string;
  notificationId: string;
  ttl: number;
  collapseKey: string;
};

export interface NativePushSender {
  send(message: NativePushMessage): Promise<PushResult>;
}

export type NativeSenders = { fcm?: NativePushSender; apns?: NativePushSender };

type FetchResponse = { status: number; headers: { get(name: string): string | null }; text(): Promise<string> };
export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<FetchResponse>;

// Called as a free function: the Workers runtime refuses fetch invoked as a method of another object.
const platformFetch: Fetch = (url, init) => globalThis.fetch(url, init);

const encoder = new TextEncoder();
const base64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jsonPart = (value: unknown) => base64Url(encoder.encode(JSON.stringify(value)));

function pkcs8(pem: string) {
  const body = pem.replace(/\\n/g, '\n').replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(body), char => char.charCodeAt(0));
}

/** A compact JWS; WebCrypto's ECDSA signature is already the raw r||s form that ES256 expects. */
async function signedJwt(header: Record<string, string>, claims: Record<string, unknown>, key: CryptoKey, algorithm: AlgorithmIdentifier | EcdsaParams) {
  const input = `${jsonPart(header)}.${jsonPart(claims)}`;
  const signature = new Uint8Array(await crypto.subtle.sign(algorithm, key, encoder.encode(input)));
  return `${input}.${base64Url(signature)}`;
}

const seconds = (now: number) => Math.floor(now / 1000);

async function failure(response: FetchResponse, reason: (body: string) => string | null, unregistered: (code: string | null) => boolean) {
  const code = reason(await response.text().catch(() => ''));
  // A token the provider no longer knows is reported as 410, so the worker retires the device as it does a browser's.
  const status = unregistered(code) ? 410 : response.status;
  return new PushTransportError(status, response.headers.get('retry-after'), (code ? `${status}_${code}` : `http_${status}`).slice(0, 80));
}

const transportFailure = (error: unknown) => (error instanceof PushTransportError
  ? error
  : new PushTransportError(null, null, error instanceof Error ? error.name.slice(0, 80) : 'transport_error'));

export const fcmServiceAccount = z.object({ project_id: z.string().min(1), client_email: z.string().email(), private_key: z.string().min(1) });
type FcmServiceAccount = z.infer<typeof fcmServiceAccount>;

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

export class FcmSender implements NativePushSender {
  private access: { token: string; until: number } | null = null;

  constructor(private readonly account: FcmServiceAccount, private readonly fetch: Fetch = platformFetch, private readonly now = () => Date.now()) {}

  /** Google's access token lasts an hour; it is kept until a minute before it ends. */
  private async accessToken() {
    if (this.access && this.access.until > this.now()) return this.access.token;
    const key = await crypto.subtle.importKey('pkcs8', pkcs8(this.account.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    const iat = seconds(this.now());
    const assertion = await signedJwt({ alg: 'RS256', typ: 'JWT' },
      { iss: this.account.client_email, scope: FCM_SCOPE, aud: GOOGLE_TOKEN_URL, iat, exp: iat + 3600 }, key, { name: 'RSASSA-PKCS1-v1_5' });
    const response = await this.fetch(GOOGLE_TOKEN_URL, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
    });
    if (response.status !== 200) throw new PushTransportError(response.status, response.headers.get('retry-after'), `fcm_auth_${response.status}`);
    const body = JSON.parse(await response.text()) as { access_token: string; expires_in: number };
    this.access = { token: body.access_token, until: this.now() + (body.expires_in - 60) * 1000 };
    return body.access_token;
  }

  async send(message: NativePushMessage): Promise<PushResult> {
    try {
      const response = await this.fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(this.account.project_id)}/messages:send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${await this.accessToken()}`, 'content-type': 'application/json' },
        body: JSON.stringify({ message: {
          token: message.token,
          notification: { title: message.title, body: message.body },
          data: { notificationId: message.notificationId },
          android: { priority: 'NORMAL', ttl: `${message.ttl}s`, collapse_key: message.collapseKey },
        } }),
      });
      if (response.status === 200) return { accepted: true, statusCode: 200 };
      if (response.status === 401) this.access = null;
      throw await failure(response, fcmErrorCode, code => code === 'UNREGISTERED');
    } catch (error) {
      throw transportFailure(error);
    }
  }
}

function fcmErrorCode(body: string) {
  try {
    const details = (JSON.parse(body) as { error?: { details?: { errorCode?: string }[] } }).error?.details ?? [];
    return details.find(detail => detail.errorCode)?.errorCode ?? null;
  } catch { return null; }
}

export const apnsConfiguration = z.object({
  keyId: z.string().regex(/^[A-Z0-9]{10}$/), teamId: z.string().regex(/^[A-Z0-9]{10}$/),
  privateKey: z.string().min(1), bundleId: z.string().min(1),
});
type ApnsConfiguration = z.infer<typeof apnsConfiguration>;

const APNS_HOSTS = { production: 'https://api.push.apple.com', sandbox: 'https://api.sandbox.push.apple.com' } as const;
/** Apple refuses a provider token refreshed more than once every 20 minutes and accepts one for an hour. */
const APNS_TOKEN_LIFETIME_MS = 50 * 60_000;
const APNS_RETIRED_DEVICE = new Set(['Unregistered', 'BadDeviceToken', 'DeviceTokenNotForTopic']);

export class ApnsSender implements NativePushSender {
  private provider: { token: string; until: number } | null = null;

  constructor(private readonly config: ApnsConfiguration, private readonly fetch: Fetch = platformFetch, private readonly now = () => Date.now()) {}

  private async providerToken() {
    if (this.provider && this.provider.until > this.now()) return this.provider.token;
    const key = await crypto.subtle.importKey('pkcs8', pkcs8(this.config.privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const token = await signedJwt({ alg: 'ES256', kid: this.config.keyId }, { iss: this.config.teamId, iat: seconds(this.now()) }, key, { name: 'ECDSA', hash: 'SHA-256' });
    this.provider = { token, until: this.now() + APNS_TOKEN_LIFETIME_MS };
    return token;
  }

  async send(message: NativePushMessage): Promise<PushResult> {
    try {
      const host = APNS_HOSTS[message.apnsEnvironment ?? 'production'];
      const response = await this.fetch(`${host}/3/device/${encodeURIComponent(message.token)}`, {
        method: 'POST',
        headers: {
          authorization: `bearer ${await this.providerToken()}`,
          'apns-topic': this.config.bundleId,
          'apns-push-type': 'alert',
          'apns-priority': '10',
          'apns-expiration': String(seconds(this.now()) + message.ttl),
          'apns-collapse-id': message.collapseKey,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ aps: { alert: { title: message.title, body: message.body }, sound: 'default' }, notificationId: message.notificationId }),
      });
      if (response.status === 200) return { accepted: true, statusCode: 200 };
      if (response.status === 403) this.provider = null;
      throw await failure(response, apnsReason, code => response.status === 410 || APNS_RETIRED_DEVICE.has(code ?? ''));
    } catch (error) {
      throw transportFailure(error);
    }
  }
}

function apnsReason(body: string) {
  try { return (JSON.parse(body) as { reason?: string }).reason ?? null; } catch { return null; }
}

// The index signature lets both process.env and the Cloudflare Env, which carry other names, be passed as they are.
type PushEnvironment = Partial<Record<'K5_FCM_SERVICE_ACCOUNT' | 'K5_APNS_KEY_ID' | 'K5_APNS_TEAM_ID' | 'K5_APNS_PRIVATE_KEY' | 'K5_APNS_BUNDLE_ID', string>> & Record<string, unknown>;

/**
 * The phone senders the environment configures. A service left blank is off: its deliveries are cancelled.
 * One filled in halfway is a deploy mistake, so it stops the worker with the name of what is missing.
 */
export function nativeSendersFromEnv(env: PushEnvironment, fetchers: { fcm?: Fetch; apns?: Fetch } = {}): NativeSenders {
  const senders: NativeSenders = {};
  const account = env.K5_FCM_SERVICE_ACCOUNT?.trim();
  if (account) {
    let json: unknown = null;
    try { json = JSON.parse(account); } catch { /* Reported below with the variable's name. */ }
    const parsed = fcmServiceAccount.safeParse(json);
    if (!parsed.success) throw new Error('K5_FCM_SERVICE_ACCOUNT precisa ser o JSON da conta de serviço do Firebase.');
    senders.fcm = new FcmSender(parsed.data, fetchers.fcm);
  }
  const apns = { keyId: env.K5_APNS_KEY_ID?.trim(), teamId: env.K5_APNS_TEAM_ID?.trim(), privateKey: env.K5_APNS_PRIVATE_KEY?.trim() };
  if (apns.keyId || apns.teamId || apns.privateKey) {
    const parsed = apnsConfiguration.safeParse({ ...apns, bundleId: env.K5_APNS_BUNDLE_ID?.trim() || 'software.lume.app' });
    if (!parsed.success) throw new Error('Configure K5_APNS_KEY_ID, K5_APNS_TEAM_ID e K5_APNS_PRIVATE_KEY juntos.');
    senders.apns = new ApnsSender(parsed.data, fetchers.apns);
  }
  return senders;
}
