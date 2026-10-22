import type { QueryClient } from '@tanstack/react-query';
import type { CapabilityName } from '@/lib/capabilities/contracts';
import { writeCapabilities } from '@/lib/capabilities/write-capabilities';

/** Every key of office data starts here, so one invalidation reaches all of it. */
export const WORKSPACE_KEY = ['k5'] as const;

let current: QueryClient | null = null;
/** The provider registers its client so writes made outside React (a fetch, the chat) can reach it. */
export function registerWorkspaceQueryClient(client: QueryClient) {
  current = client;
  return () => { if (current === client) current = null; };
}

/** Marks every cached read stale: the ones on screen refetch now, the others when they open. */
export function invalidateWorkspaceData() {
  void current?.invalidateQueries({ queryKey: WORKSPACE_KEY });
}

/** Whether a capability (or a tool the Lume ran) changes data. */
export const isWriteCapability = (name: string) => writeCapabilities.has(name as CapabilityName);

/** Called by `requestCapability` once a call succeeded: a write invalidates the cache. */
export function capabilityCompleted(name: CapabilityName) {
  if (isWriteCapability(name)) invalidateWorkspaceData();
}
