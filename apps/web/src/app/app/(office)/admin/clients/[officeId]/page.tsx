import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { notFound } from 'next/navigation';
import { requirePlatformPage } from '@/lib/platform';
import { platformClientBilling } from '@/lib/billing/platform-billing';
import { BillingError } from '@/lib/billing/office-billing';
import { usageAdminOverview } from '@/lib/billing/usage';
import { PlatformClientBilling } from '@/components/platform-client-billing';
import { AdminMeta } from '@/components/admin/admin-meta';
import { AdminGrid } from '@/components/admin/admin-blocks';
import { moduleAccess, moduleHistory } from '@/lib/billing/modules';
import { PlatformClientModules } from '@/components/platform-client-modules';

export const metadata = { title: 'Cliente · Administração' };

/** One client office: WhatsApp, plan, usage, charges, subscriptions, payments and extra modules. */
async function ClientPage({ params, searchParams }: PageProps<'/app/admin/clients/[officeId]'>) {
  if (!await requirePlatformPage()) notFound();
  const { officeId } = await params;
  const raw = (await searchParams).page;
  const page = Math.max(1, Math.min(10000, Math.floor(Number(Array.isArray(raw) ? raw[0] : raw) || 1)));
  const data = await platformClientBilling(officeId, page).catch(error => {
    if (error instanceof BillingError && error.status === 404) notFound();
    throw error;
  });
  const [usage, access, history] = await Promise.all([usageAdminOverview(officeId, 10), moduleAccess(officeId), moduleHistory(officeId)]);
  return <>
    <AdminMeta title={data.office.name} />
    <PlatformClientBilling data={data} usage={usage} />
    <div className="mt-8 md:mt-14"><AdminGrid><PlatformClientModules officeId={officeId} access={access} history={history} /></AdminGrid></div>
  </>;
}

export default officePage('/app/admin/clients/[officeId]', ClientPage, AdminCanvas);
