import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { WORKSPACE_KEY } from './invalidation';

/**
 * Shows a write on screen before the server answers. `change` rewrites a cached read it applies to
 * and returns any other one untouched (the same object); reads it changes stop fetching first, so
 * an older answer cannot land over the change. Then `write` runs: when it works, its own
 * invalidation brings the server's answer; when it fails, the reads go back to what they were and
 * are asked again, since what failed may have been stale (another tab, a newer version).
 */
export async function writeOptimistically<T>(client: QueryClient, change: (data: unknown) => unknown, write: () => Promise<T>): Promise<T> {
  const touched = client.getQueryCache().findAll({ queryKey: WORKSPACE_KEY })
    .filter(query => query.state.data !== undefined && change(query.state.data) !== query.state.data)
    .map(query => query.queryKey);
  await Promise.all(touched.map(queryKey => client.cancelQueries({ queryKey, exact: true })));
  const before: Array<[QueryKey, unknown]> = touched.map(queryKey => [queryKey, client.getQueryData(queryKey)]);
  for (const [queryKey, data] of before) if (data !== undefined) client.setQueryData(queryKey, change(data));
  try {
    return await write();
  } catch (error) {
    for (const [queryKey, data] of before) {
      client.setQueryData(queryKey, data);
      void client.invalidateQueries({ queryKey, exact: true });
    }
    throw error;
  }
}

/** A change for `writeOptimistically`: `update` applied to the item `id` of a list `field` in a cached read. */
export function changeListItem<T extends { id: string }>(field: string, id: string, update: (item: T) => T) {
  return (data: unknown): unknown => {
    if (!data || typeof data !== 'object') return data;
    const list = (data as Record<string, unknown>)[field];
    if (!Array.isArray(list) || !list.some((item: T) => item?.id === id)) return data;
    return { ...data, [field]: list.map((item: T) => item?.id === id ? update(item) : item) };
  };
}
