import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';

/*
 * Where an audited request came from: the address the edge vouches for, the approximate region,
 * the browser and a stable device id. Read from the request headers, never from the body.
 */

export type AuditRequest = { ipAddress: string | null; region: string | null; userAgent: string | null; deviceId: string | null; requestId: string | null };
export const DEVICE_COOKIE = 'k5_device';

const requestHeaders = new AsyncLocalStorage<Headers>();
/** Route handlers that are not under Next's request scope (the capability route, the chat) pass their headers here. */
export function withAuditHeaders<T>(headers: Headers, action: () => T): T { return requestHeaders.run(headers, action); }

/** Line breaks and control characters out, so a value cannot forge a line in a log or a CSV. */
export function clean(value: string | null | undefined, max: number) {
  if (!value) return null;
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  return text || null;
}

/** The same rule as auth.ts: only a header the edge overwrites can be trusted for the address. */
export function trustedIpHeaders(): string[] {
  if (process.env.K5_RUNTIME === 'cloudflare') return ['cf-connecting-ip'];
  const header = process.env.K5_CLIENT_IP_HEADER?.trim().toLowerCase();
  return header ? [header] : [];
}

function cookie(headers: Headers, name: string) {
  for (const part of headers.get('cookie')?.split(';') ?? []) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return null;
}

/** The browser family and platform, without versions, so an update does not look like a new device. */
export function browserFamily(userAgent: string | null) {
  if (!userAgent) return 'desconhecido';
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /OPR\//.test(userAgent) ? 'Opera' : /Firefox\//.test(userAgent) ? 'Firefox'
    : /Chrome\//.test(userAgent) ? 'Chrome' : /Safari\//.test(userAgent) ? 'Safari' : 'Navegador';
  const platform = /iPhone|iPad/.test(userAgent) ? 'iOS' : /Android/.test(userAgent) ? 'Android' : /Mac OS X/.test(userAgent) ? 'macOS'
    : /Windows/.test(userAgent) ? 'Windows' : /Linux/.test(userAgent) ? 'Linux' : 'outro sistema';
  return `${browser} no ${platform}`;
}

/** A hash of the device cookie and the browser family: stable for one browser, meaningless elsewhere. */
export function deviceIdFor(deviceCookie: string | null, userAgent: string | null) {
  if (!deviceCookie || !/^[A-Za-z0-9_-]{16,64}$/.test(deviceCookie)) return null;
  return createHash('sha256').update(`${deviceCookie}|${browserFamily(userAgent)}`).digest('hex').slice(0, 32);
}

export function auditRequestFrom(headers: Headers | null | undefined, ipHeaders = trustedIpHeaders(), deviceCookie?: string | null): AuditRequest {
  if (!headers) return { ipAddress: null, region: null, userAgent: null, deviceId: null, requestId: null };
  const ipAddress = clean(ipHeaders.map(header => headers.get(header)).find(Boolean), 64);
  // Country and state only (BR-SP), and only from Cloudflare's own headers; never the city.
  const country = ipHeaders.includes('cf-connecting-ip') ? clean(headers.get('cf-ipcountry'), 2) : null;
  const state = ipHeaders.includes('cf-connecting-ip') ? clean(headers.get('cf-region-code'), 8) : null;
  const userAgent = clean(headers.get('user-agent'), 300);
  return {
    ipAddress,
    region: country && /^[A-Z]{2}$/.test(country) && country !== 'XX' ? (state && /^[A-Z0-9]{1,3}$/.test(state) ? `${country}-${state}` : country) : null,
    userAgent,
    deviceId: deviceIdFor(deviceCookie ?? cookie(headers, DEVICE_COOKIE), userAgent),
    requestId: clean(headers.get('cf-ray') ?? headers.get('x-request-id'), 64),
  };
}

/** The current request's facts: the scope set by withAuditHeaders, else Next's request headers, else none. */
export async function currentAuditRequest(): Promise<AuditRequest> {
  const scoped = requestHeaders.getStore();
  if (scoped) return auditRequestFrom(scoped);
  try {
    const { headers } = await import('next/headers');
    return auditRequestFrom(await headers());
  } catch { return auditRequestFrom(null); }
}

/** 189.40.12.7 → 189.40.x.x; 2804:14c:65:… → 2804:14c:…; the screen never shows a full address. */
export function maskIp(ip: string | null) {
  if (!ip) return null;
  if (ip.includes(':')) return `${ip.split(':').slice(0, 2).join(':')}:…`;
  const parts = ip.split('.');
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.x.x` : null;
}
