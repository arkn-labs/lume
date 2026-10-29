import { redirect } from 'next/navigation';
import { officePage } from '@/components/lume/canvas-leaf';
import { DriveScreen } from '@/components/drive/drive-screen';
import { driveLocation } from '@/components/drive/drive-model';
import { requireWorkspace } from '@/lib/session';

export const metadata = { title: 'Vault' };

type Params = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * The Vault: the tab and the open folder come from the address, and the screen reads the listing
 * from `/api/drive`. A saved Cofre link naming a file in `documentId` still opens the file.
 */
async function VaultPage({ searchParams }: Params) {
  await requireWorkspace();
  const params = await searchParams;
  const value = (key: string) => typeof params[key] === 'string' ? params[key] as string : null;
  const documentId = value('documentId');
  if (documentId) redirect(`/app/vault/files/${encodeURIComponent(documentId)}`);
  const { tab, folderId } = driveLocation(value('tab'), value('folderId'));
  return <DriveScreen tab={tab} folderId={folderId} initialImport={value('import') === 'drive'} />;
}

export default officePage('/app/vault', VaultPage);
