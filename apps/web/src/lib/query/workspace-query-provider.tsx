'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { invalidateWorkspaceData, registerWorkspaceQueryClient } from './invalidation';
import { createWorkspaceQueryClient } from './workspace-query';
import { changesWorkspaceData } from './write-requests';

/**
 * The cache of one person in one office. The workspace keys it by both, so a switch starts empty.
 * It also watches the app's own API: a write that succeeded through any route marks the cache
 * stale, so a screen never needs to remember which reads a form changed.
 */
export function WorkspaceQueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(createWorkspaceQueryClient);
  useEffect(() => {
    const unregister = registerWorkspaceQueryClient(client);
    const original = window.fetch;
    const watched: typeof fetch = async (input, init) => {
      const response = await original(input, init);
      if (response.ok && changesWorkspaceData(input, init, window.location.origin)) invalidateWorkspaceData();
      return response;
    };
    window.fetch = watched;
    return () => {
      if (window.fetch === watched) window.fetch = original;
      unregister();
      client.clear();
    };
  }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
