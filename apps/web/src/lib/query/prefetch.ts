'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { canonicalCanvasHref } from '@/lib/lume-workspace';
import { driveApiHref, driveLocation } from '@/components/drive/drive-model';
import type { DriveListing } from '@/lib/drive';
import { capabilityQuery, CapabilityRequestError, WORKSPACE_KEY } from './workspace-query';

const PREFETCH_COOLDOWN_MS = 15_000;
const lastPrefetchedAt = new Map<string, number>();

type PrefetchRouter = { prefetch(href: string): void };

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', signal });
  const body = await response.json().catch(() => null) as (T & { error?: string; code?: string }) | null;
  if (!response.ok || !body) {
    throw new CapabilityRequestError(body?.error ?? 'Não foi possível carregar.', body?.code ?? String(response.status));
  }
  return body as T;
}

export function resetPrefetchCooldown(): void {
  lastPrefetchedAt.clear();
}

/**
 * Warms both the RSC route payload and primary TanStack Query cache entries on pointer hover or
 * keyboard focus, deduplicated per canonical destination so cursor sweeps never spam the server.
 */
export function prefetchWorkspaceDestination(
  queryClient: QueryClient,
  router: PrefetchRouter,
  href: string,
  now = Date.now(),
): boolean {
  const canonical = canonicalCanvasHref(href);
  if (!canonical) return false;
  const previous = lastPrefetchedAt.get(canonical) ?? 0;
  if (now - previous < PREFETCH_COOLDOWN_MS) return false;
  if (lastPrefetchedAt.size >= 64) lastPrefetchedAt.clear();
  lastPrefetchedAt.set(canonical, now);

  try { router.prefetch(canonical); } catch { /* ignore prefetch errors in non-router contexts */ }

  const url = new URL(canonical, 'https://lume.invalid');
  const { pathname, searchParams } = url;

  if (pathname === '/app/vault') {
    const loc = driveLocation(searchParams.get('tab'), searchParams.get('folderId'));
    void queryClient.prefetchInfiniteQuery({
      queryKey: [...WORKSPACE_KEY, 'drive-pages', loc.tab, loc.folderId ?? ''] as const,
      queryFn: ({ pageParam, signal }) => fetchJson<DriveListing>(driveApiHref(loc.tab, loc.folderId, pageParam), signal),
      initialPageParam: null as string | null,
      getNextPageParam: (last: DriveListing) => last.nextCursor ?? undefined,
    }).catch(() => undefined);
  } else if (pathname === '/app/calendar' || pathname === '/app/office') {
    void Promise.allSettled([
      queryClient.prefetchQuery(capabilityQuery('k5_vault_list_cases', {})),
      queryClient.prefetchQuery(capabilityQuery('k5_agenda_list_members', {})),
      queryClient.prefetchQuery(capabilityQuery('k5_crm_list_clients', { limit: 100, offset: 0 })),
    ]);
  } else if (pathname === '/app/command-center') {
    void Promise.allSettled([
      queryClient.prefetchQuery(capabilityQuery('k5_vault_list_cases', {})),
      queryClient.prefetchQuery({
        queryKey: [...WORKSPACE_KEY, 'route', 'approvals', 'pending'] as const,
        queryFn: ({ signal }) => fetchJson<unknown>('/api/approvals', signal),
      }),
    ]);
  }

  return true;
}

export function useWorkspacePrefetch() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useCallback((href: string) => {
    prefetchWorkspaceDestination(queryClient, router, href);
  }, [queryClient, router]);
}
