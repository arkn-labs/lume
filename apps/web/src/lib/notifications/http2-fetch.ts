import { connect, type ClientHttp2Session } from 'node:http2';
import type { Fetch } from './native-push';

const REQUEST_TIMEOUT_MS = 20_000;

type Answer = Awaited<ReturnType<Fetch>>;

/**
 * Apple's APNs answers only HTTP/2, and Node's fetch speaks HTTP/1.1. The Node worker sends to iPhones
 * through this; the Cloudflare worker's fetch negotiates HTTP/2 by itself and does not need it.
 * One session per host is kept open, as Apple asks, and opened again once it closes.
 */
export function http2Fetch(): Fetch {
  const sessions = new Map<string, { session: ClientHttp2Session; pending: number }>();
  const open = (origin: string) => {
    const current = sessions.get(origin);
    if (current && !current.session.closed && !current.session.destroyed) return current;
    const created = { session: connect(origin), pending: 0 };
    created.session.on('error', () => sessions.delete(origin));
    created.session.on('close', () => sessions.delete(origin));
    sessions.set(origin, created);
    return created;
  };
  return (url, init) => {
    const target = new URL(url);
    const entry = open(target.origin);
    // The session holds the process only while a request waits, so a one-off run of the worker can exit.
    entry.pending++;
    entry.session.ref();
    const settled = () => { if (--entry.pending === 0 && !entry.session.destroyed) entry.session.unref(); };
    return send(entry.session, target, init).finally(settled);
  };
}

function send(session: ClientHttp2Session, target: URL, init: Parameters<Fetch>[1]) {
  return new Promise<Answer>((resolve, reject) => {
    const request = session.request({ ':method': init.method, ':path': `${target.pathname}${target.search}`, ...init.headers });
    request.setTimeout(REQUEST_TIMEOUT_MS, () => request.close());
    let status = 0;
    let headers: Record<string, string | string[] | undefined> = {};
    const chunks: Buffer[] = [];
    request.on('response', (received) => { status = Number(received[':status']); headers = received; });
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('error', reject);
    request.on('end', () => {
      if (!status) return reject(new Error('APNs closed the request without an answer.'));
      const text = Buffer.concat(chunks).toString('utf8');
      const get = (name: string) => { const value = headers[name.toLowerCase()]; return Array.isArray(value) ? value[0] ?? null : value ?? null; };
      resolve({ status, headers: { get }, text: async () => text });
    });
    request.end(init.body);
  });
}
