import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { captureOperationalError } from '@/lib/observability/report';

type Keep = (work: Promise<unknown>) => void;
const keeper = new AsyncLocalStorage<Keep>();

/**
 * Work started inside `action` may outlive it: `keep` hears about each piece, so the host keeps
 * running until it settles. The chat's Durable Object holds its database pool open for it; in Node
 * the process itself keeps it running.
 */
export const withBackgroundWork = <T>(keep: Keep, action: () => T): T => keeper.run(keep, action);

/**
 * Runs `work` without waiting for it, in the same database and request context. It never rejects:
 * a failure is reported under `operation` and left to `work` to record where the person sees it.
 */
export function runInBackground(operation: string, work: () => Promise<unknown>) {
  const running = Promise.resolve().then(work).catch(error => { captureOperationalError(error, operation); });
  keeper.getStore()?.(running);
}

/** Collects the work started while it is installed, for a host that must wait before shutting down. */
export class BackgroundWork {
  private readonly pending = new Set<Promise<unknown>>();
  readonly keep: Keep = work => { this.pending.add(work); void work.finally(() => this.pending.delete(work)); };
  /** Resolves once every piece settled, including those started by earlier pieces. */
  async settled() { while (this.pending.size) await Promise.allSettled([...this.pending]); }
}
