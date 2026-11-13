import type { DriveListing, DriveTab } from '@k5/contracts/drive';
import { apiJson } from './api';

/** One page of the Cofre as the web reads it: a tab, a folder of the Cofre tab, and the page after `cursor`. */
export function listDrive(tab: DriveTab, folderId: string | null, cursor: string | null = null) {
  const params = new URLSearchParams({ tab });
  if (tab === 'meu-drive' && folderId) params.set('folderId', folderId);
  if (cursor) params.set('cursor', cursor);
  return apiJson<DriveListing>(`/api/drive?${params}`);
}
