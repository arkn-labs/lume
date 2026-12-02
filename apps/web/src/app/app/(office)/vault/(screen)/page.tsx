import { redirect } from 'next/navigation';
import { officePage } from '@/components/lume/canvas-leaf';
import { DriveScreen } from '@/components/drive/drive-screen';
import { driveLocation } from '@/components/drive/drive-model';
import { CaseOnboardingStrip } from '@/components/onboarding/case-onboarding-strip';
import { requireWorkspace } from '@/lib/session';

export const metadata = { title: 'Cofre' };

type Params = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * The Cofre: the tab and the open folder come from the address, and the screen reads the listing
 * from `/api/drive`. A saved Cofre link naming a file in `documentId` still opens the file.
 */
async function VaultPage({ searchParams }: Params) {
  await requireWorkspace();
  const params = await searchParams;
  const value = (key: string) => typeof params[key] === 'string' ? params[key] as string : null;
  const documentId = value('documentId');
  if (documentId) redirect(`/app/vault/files/${encodeURIComponent(documentId)}`);
  const { tab, folderId } = driveLocation(value('tab'), value('folderId'));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CaseOnboardingStrip context="vault" />
      <DriveScreen tab={tab} folderId={folderId} initialImport={value('import') === 'drive'} />
    </div>
  );
}

export default officePage('/app/vault', VaultPage);
