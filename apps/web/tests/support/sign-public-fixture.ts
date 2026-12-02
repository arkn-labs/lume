// Shared setup for the public signing suites (front B3b): a fake Cloudflare Email API and Turnstile
// siteverify behind the global fetch, which both the CommonJS copy of the modules and the ESM copy
// that processor.ts loads see; request builders for the public routes; and readers for the links
// and codes that the e-mails carry.
import { randomBytes, randomUUID } from 'node:crypto';
import { testDb } from '../test-setup';

// Import this module right after test-setup: the route modules read these when they load.
process.env.BETTER_AUTH_SECRET ??= randomBytes(48).toString('base64url');
process.env.CLOUDFLARE_ACCOUNT_ID = 'a'.repeat(32);
process.env.CLOUDFLARE_EMAIL_API_TOKEN = 'token-de-teste-do-email';
process.env.TISES_MESSAGES_FROM = 'nao-responda@signum.test';
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
process.env.K5_CLIENT_IP_HEADER = 'x-forwarded-for';
for (const name of ['TURNSTILE_SECRET_KEY', 'TURNSTILE_SITE_KEY', 'TURNSTILE_HOSTNAMES', 'EMAIL']) delete process.env[name];

export const origin = 'http://localhost:3000';

/** `keys` are the top-level fields of the provider request, so a test can tell no attachment went out. */
export type Mail = { to: string; subject: string; text: string; html: string; keys: string[] };
type MailReply = (mail: Mail) => Response | Promise<Response>;

export const accepted: MailReply = mail => Response.json({
  success: true, result: { delivered: [], queued: [mail.to], permanent_bounces: [], suppressed_recipients: [], message_id: randomUUID() },
});
export const throttled: MailReply = () => Response.json({ success: false, errors: [{ code: 10004 }] }, { status: 429 });
export const uncertain: MailReply = () => Response.json({ success: false }, { status: 500 });
export const rejected: MailReply = () => Response.json({ success: false, errors: [{ code: 10001 }] }, { status: 400 });

/** Every e-mail that reached the fake provider, accepted or not, in order. */
export const outbox: Mail[] = [];
let mailReply: MailReply = accepted;
export function replyToMail(reply: MailReply) { mailReply = reply; }

export const siteverifyCalls: URLSearchParams[] = [];
let siteverify: (body: URLSearchParams) => object = () => ({ success: false });
export function answerTurnstile(answer: (body: URLSearchParams) => object) { siteverify = answer; }

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const href = input instanceof Request ? input.url : String(input);
  if (/^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/[a-f0-9]{32}\/email\/sending\/send$/.test(href)) {
    const body = JSON.parse(String(init?.body)) as { to: string; subject: string; text: string; html: string };
    const mail = { to: body.to, subject: body.subject, text: body.text, html: body.html, keys: Object.keys(body).sort() };
    outbox.push(mail);
    return mailReply(mail);
  }
  if (href === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') {
    const body = new URLSearchParams(String(init?.body));
    siteverifyCalls.push(body);
    return Response.json(siteverify(body));
  }
  return realFetch(input, init);
}) as typeof fetch;

/** Turns Turnstile on for the duration of `action`, with the given siteverify answer. */
export async function withTurnstile<T>(answer: (body: URLSearchParams) => object, action: () => Promise<T>) {
  process.env.TURNSTILE_SECRET_KEY = 'segredo-turnstile';
  process.env.TURNSTILE_SITE_KEY = 'chave-publica-turnstile';
  process.env.TURNSTILE_HOSTNAMES = 'signum.test';
  answerTurnstile(answer);
  try { return await action(); }
  finally {
    for (const name of ['TURNSTILE_SECRET_KEY', 'TURNSTILE_SITE_KEY', 'TURNSTILE_HOSTNAMES']) delete process.env[name];
    answerTurnstile(() => ({ success: false }));
  }
}

export const mailTo = (email: string) => outbox.filter(mail => mail.to === email);

/** The token of the last signing link e-mailed to this address. */
export function signLinkOf(email: string) {
  const mail = mailTo(email).filter(item => item.text.includes('/sign#')).at(-1);
  const token = mail?.text.match(/\/sign#([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/)?.[1];
  if (!token) throw new Error(`Nenhum link de assinatura para ${email}`);
  return token;
}

/** The six digits of the last code e-mailed to this address. */
export function codeOf(email: string) {
  const mail = mailTo(email).filter(item => item.subject === 'Seu código para assinar na Justisia').at(-1);
  const match = mail?.text.match(/\b(\d{3}) (\d{3})\b/);
  if (!match) throw new Error(`Nenhum código para ${email}`);
  return `${match[1]}${match[2]}`;
}

/** The download token of the last completion e-mail to this address. */
export function downloadLinkOf(email: string) {
  const mail = mailTo(email).filter(item => item.subject === 'Documento assinado disponível na Justisia').at(-1);
  const token = mail?.text.match(/\/api\/sign\/download\/signed\?token=([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/)?.[1];
  if (!token) throw new Error(`Nenhum link de download para ${email}`);
  return token;
}

export const randomIp = () => `198.51.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`;
export const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36';

export type SignRequestOptions = {
  method?: string; token?: string | null; cookie?: string; ip?: string; agent?: string; body?: unknown; requestOrigin?: string;
};

export function signRequest(path: string, options: SignRequestOptions = {}) {
  const headers = new Headers({ 'x-forwarded-for': options.ip ?? randomIp(), 'user-agent': options.agent ?? userAgent });
  if (options.token) headers.set('X-Signum-Sign-Token', options.token);
  if (options.cookie) headers.set('cookie', options.cookie);
  if (options.requestOrigin) headers.set('origin', options.requestOrigin);
  if (options.body !== undefined) headers.set('content-type', 'application/json');
  return new Request(`${origin}${path}`, {
    method: options.method ?? (options.body === undefined ? 'GET' : 'POST'), headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

export async function bodyOf(response: Response) {
  return { status: response.status, body: await response.json() as Record<string, unknown> };
}

/** The `name=value` pair of a Set-Cookie header, ready for a Cookie header. */
export const cookiePair = (setCookie: string) => setCookie.split(';')[0];

/** Clears the sign rate limits, as the passing of their windows would. */
export function resetSignLimits() {
  return testDb.prepare(`DELETE FROM "rateLimit" WHERE "key" LIKE 'sign:%'`).run();
}

export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export { recordConsole, recordTelemetry } from './telemetry-recorder';
