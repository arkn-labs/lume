import { wrapRequestHandler } from '@sentry/cloudflare';
import type { serverOptions } from '../lib/observability/options';

export type RunContext = { waitUntil(promise: Promise<unknown>): void };

/**
 * Work a Durable Object keeps doing after the RPC that started it returned. The instrumented RPC
 * flushes and disposes its Sentry client when the call returns, and a disposed client has no
 * transport: every error and span the run reported afterwards was dropped. The run owns a client
 * here instead, flushed when the work ends. The request only names the run's span.
 *
 * Reporting never decides whether the work runs: if Sentry fails before starting it, it runs bare.
 * The work handles its own errors; once it started, Sentry has already captured anything it threw.
 */
export function observeBackgroundRun(name: string, options: ReturnType<typeof serverOptions>, context: RunContext, work: () => Promise<unknown>): Promise<void> {
  let started = false;
  const request = new Request(`https://lume.internal/runs/${name}`, { method: 'POST' });
  return Promise.resolve().then(() => wrapRequestHandler({ options, request, context: context as Parameters<typeof wrapRequestHandler>[0]['context'] }, async () => {
    started = true;
    await work();
    return new Response(null, { status: 204 });
  })).then(() => undefined, async () => { if (!started) await work(); });
}
