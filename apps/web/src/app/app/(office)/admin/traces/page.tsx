import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { redirect } from 'next/navigation';

/** Execuções moved into Uso, where the client and period filters scope them. The canvas resolves this alias too. */
async function PlatformTracesPage({ searchParams }: PageProps<'/app/admin/traces'>) {
  const raw = (await searchParams).status;
  const status = (Array.isArray(raw) ? raw[0] : raw) ?? '';
  return redirect(`/app/admin/usage?secao=execucoes${status ? `&status=${encodeURIComponent(status)}` : ''}`);
}

export default officePage('/app/admin/traces', PlatformTracesPage, AdminCanvas);
