import type { QueryClient } from '@tanstack/react-query';
import type { CapabilityName } from '@/lib/capabilities/contracts';
import { writeCapabilities } from '@/lib/capabilities/write-capabilities';
import { capabilityWriteAreas, overlaps, readAreas, type Areas } from './areas';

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

/** Marks stale only the cached reads a write to `changed` can affect; see `areas.ts`. */
export function invalidateWorkspaceAreas(changed: Areas) {
  void current?.invalidateQueries({ queryKey: WORKSPACE_KEY, predicate: (query) => overlaps(readAreas(query.queryKey), changed) });
}

/** Whether a capability (or a tool the Lume ran) changes data. */
export const isWriteCapability = (name: string) => writeCapabilities.has(name as CapabilityName);

/** Refreshes what a write capability (or a tool the Lume ran) changed; a read changes nothing. */
export function capabilityCompleted(name: string) {
  if (isWriteCapability(name)) invalidateWorkspaceAreas(capabilityWriteAreas(name));
}
