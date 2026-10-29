'use client';

import { keepPreviousData, QueryClient, queryOptions, useQuery, type QueryKey } from '@tanstack/react-query';
import type { CapabilityName, CapabilityOutput } from '@/lib/capabilities/contracts';
import { requestCapability } from '@/lib/capabilities/http-client';
import { WORKSPACE_KEY } from './invalidation';

export { WORKSPACE_KEY, invalidateWorkspaceAreas, invalidateWorkspaceData, isWriteCapability, registerWorkspaceQueryClient } from './invalidation';

/*
 * The browser's cache of office data. Reads are kept by what they asked for and shown at once when
 * a screen opens again, then refreshed in the background once they are older than `STALE_MS`. A
 * write (a capability with `effect: 'write'`, an API route that changes data, or a tool the Lume
 * ran) marks every read stale: what is on screen refetches, the rest refetches when it opens.
 * Nothing is persisted; the cache lives with the page and belongs to one person and office, since
 * the workspace remounts its provider when either changes.
 */

/** A capability that answered with an error: `code` is its stable code (`FORBIDDEN`, `404`, `NETWORK`…). */
export class CapabilityRequestError extends Error {
  constructor(message: string, public code: string) { super(message); this.name = 'CapabilityRequestError'; }
}

const STALE_MS = 30_000;

const clientErrorCodes = new Set(['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'INVALID', 'CONFLICT', 'APPROVAL_REQUIRED', 'SCOPE_REQUIRED', 'NOT_READY', 'RATE_LIMITED', 'CANCELLED']);
/** Failures the person can fix, or that the server will repeat, are not retried. */
const retryable = (error: unknown) => !(error instanceof CapabilityRequestError) || !(clientErrorCodes.has(error.code) || /^4\d\d$/.test(error.code));

export function createWorkspaceQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: STALE_MS, gcTime: 10 * 60_000, retry: (count, error) => count < 1 && retryable(error), refetchOnWindowFocus: true },
    },
  });
}

export const capabilityKey = (name: CapabilityName, input: Record<string, unknown>) => [...WORKSPACE_KEY, 'capability', name, input] as const;

/** Calls a capability for a query, throwing `CapabilityRequestError` when it fails. */
export async function readCapability<N extends CapabilityName>(name: N, input: Record<string, unknown>, signal?: AbortSignal): Promise<CapabilityOutput<N>> {
  const result = await requestCapability(name, input, signal);
  if (!result.ok) throw new CapabilityRequestError(result.error, result.code);
  return result.data as CapabilityOutput<N>;
}

export function capabilityQuery<N extends CapabilityName>(name: N, input: Record<string, unknown>) {
  return queryOptions({ queryKey: capabilityKey(name, input), queryFn: ({ signal }) => readCapability(name, input, signal) });
}

type ReadOptions = {
  enabled?: boolean;
  /** Keeps the last answer on screen while other filters or another page load (default). */
  keepPrevious?: boolean;
  staleTime?: number;
  refetchInterval?: number | false;
};

/** A capability read through the cache. */
export function useCapabilityQuery<N extends CapabilityName>(name: N, input: Record<string, unknown>, options: ReadOptions = {}) {
  return useQuery({
    ...capabilityQuery(name, input),
    enabled: options.enabled ?? true,
    placeholderData: options.keepPrevious === false ? undefined : keepPreviousData,
    ...(options.staleTime !== undefined ? { staleTime: options.staleTime } : {}),
    ...(options.refetchInterval !== undefined ? { refetchInterval: options.refetchInterval } : {}),
  });
}

/** A JSON route of the app read through the cache, under `WORKSPACE_KEY`. */
export function useWorkspaceQuery<T>(key: QueryKey, url: string | null, options: ReadOptions = {}) {
  return useQuery({
    queryKey: [...WORKSPACE_KEY, 'route', ...key],
    queryFn: async ({ signal }) => {
      const response = await fetch(url!, { cache: 'no-store', signal });
      const body = await response.json().catch(() => null) as (T & { error?: string; code?: string }) | null;
      if (!response.ok) throw new CapabilityRequestError(body?.error ?? 'Não foi possível carregar.', body?.code ?? String(response.status));
      return body as T;
    },
    enabled: url !== null && (options.enabled ?? true),
    placeholderData: options.keepPrevious === false ? undefined : keepPreviousData,
    ...(options.staleTime !== undefined ? { staleTime: options.staleTime } : {}),
    ...(options.refetchInterval !== undefined ? { refetchInterval: options.refetchInterval } : {}),
  });
}

/** The message a failed read shows. */
export const queryErrorMessage = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;
