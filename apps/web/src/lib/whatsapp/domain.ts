import type { z } from 'zod';
import type { connectionState, syncState } from '@k5/contracts/whatsapp';

export * from '@k5/contracts/whatsapp';

export type ConnectionRow = {
  id: string; office_id: string; generation: number; status: z.infer<typeof connectionState>;
  profile_id: string | null; account_id: string | null; number: string | null; label: string | null;
  encrypted_api_key: string | null; api_key_id: string | null; updated_at: string; verified_at: string | null;
  key_provisioning_state: 'none' | 'pending' | 'unknown' | 'ready';
  sync_state: z.infer<typeof syncState>; synced_at: string | null; sync_cursor: string | null;
};
