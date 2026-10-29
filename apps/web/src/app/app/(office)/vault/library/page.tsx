import { redirect } from 'next/navigation';
import { officePage } from '@/components/lume/canvas-leaf';

/** The Biblioteca is the root of Meu Drive now; "Importar do Google Drive" follows there. */
async function VaultLibraryPage({ searchParams }: { searchParams: Promise<{ import?: string }> }) {
  const { import: importing } = await searchParams;
  return redirect(importing === 'drive' ? '/app/drive?import=drive' : '/app/drive');
}

export default officePage('/app/vault/library', VaultLibraryPage);
