'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { invalidateWorkspaceAreas, registerWorkspaceQueryClient } from './invalidation';
import { isOfficeApiRequest, recordSessionVerified, resetSessionVerification } from './session-activity';
import { createWorkspaceQueryClient } from './workspace-query';
import { workspaceWriteAreas } from './write-requests';

/**
 * The cache of one person in one office. The workspace keys it by both, so a switch starts empty.
 * It also watches the app's own API: a write that succeeded through any route marks stale the reads
 * its route can change, so a screen never needs to remember which reads a form changed.
 */
export function WorkspaceQueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(createWorkspaceQueryClient);
  useEffect(() => {
    const unregister = registerWorkspaceQueryClient(client);
    const original = window.fetch;
    const watched: typeof fetch = async (input, init) => {
      const response = await original(input, init);
      const origin = window.location.origin;
      if (isOfficeApiRequest(input, origin)) {
        if (response.ok) recordSessionVerified();
        else if (response.status === 401) {
          resetSessionVerification();
          window.dispatchEvent(new Event('lume:session-ended'));
        }
      }
      const changed = response.ok ? workspaceWriteAreas(input, init, origin) : null;
      if (changed) invalidateWorkspaceAreas(changed);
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
