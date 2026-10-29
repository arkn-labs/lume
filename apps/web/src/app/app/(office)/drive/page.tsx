import { officePage } from '@/components/lume/canvas-leaf';
import { DriveScreen } from '@/components/drive/drive-screen';
import { driveLocation } from '@/components/drive/drive-model';
import { requireWorkspace } from '@/lib/session';

export const metadata = { title: 'Drive' };

type Params = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The tab and the open folder come from the address; the screen reads the listing from `/api/drive`. */
async function DrivePage({ searchParams }: Params) {
  await requireWorkspace();
  const params = await searchParams;
  const value = (key: string) => typeof params[key] === 'string' ? params[key] as string : null;
  const { tab, folderId } = driveLocation(value('tab'), value('folderId'));
  return <DriveScreen tab={tab} folderId={folderId} initialImport={value('import') === 'drive'} />;
}

export default officePage('/app/drive', DrivePage);
