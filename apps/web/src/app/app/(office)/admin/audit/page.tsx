import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { adminHref } from '@/components/admin/admin-href';
import { redirect } from 'next/navigation';

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

/** General platform audit now lives in Configurações → Auditoria. */
async function PlatformAuditPage({ searchParams }: PageProps<'/app/admin/audit'>) {
  const search = await searchParams;
  return redirect(adminHref('/app/admin/settings', {
    secao: 'auditoria',
    group: one(search.group) || undefined,
    office: one(search.office) || undefined,
    before: one(search.before) || undefined,
  }));
}

export default officePage('/app/admin/audit', PlatformAuditPage, AdminCanvas);
