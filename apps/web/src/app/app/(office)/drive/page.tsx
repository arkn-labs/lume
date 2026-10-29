import { redirect } from 'next/navigation';
import { officePage } from '@/components/lume/canvas-leaf';

type Params = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The Drive became the Vault. A saved link lands on the same tab and folder there. */
async function DrivePage({ searchParams }: Params) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const key of ['tab', 'folderId', 'import']) if (typeof params[key] === 'string') query.set(key, params[key] as string);
  return redirect(query.size ? `/app/vault?${query}` : '/app/vault');
}

export default officePage('/app/drive', DrivePage);
