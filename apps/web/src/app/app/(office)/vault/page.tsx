import { redirect } from 'next/navigation';
import { officePage } from '@/components/lume/canvas-leaf';

/**
 * The Cofre's list became the Drive. A saved link still lands: a file named in `documentId` opens
 * the file, anything else opens the Drive. Cases and files keep their /app/vault addresses.
 */
async function VaultPage({ searchParams }: { searchParams: Promise<{ documentId?: string }> }) {
  const { documentId } = await searchParams;
  return redirect(documentId ? `/app/vault/files/${encodeURIComponent(documentId)}` : '/app/drive');
}

export default officePage('/app/vault', VaultPage);
