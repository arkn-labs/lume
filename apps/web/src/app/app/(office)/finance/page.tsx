import { officePage } from '@/components/lume/canvas-leaf';
import { requireWorkspace } from '@/lib/session';
import { FinanceWorkspace } from '@/components/finance/workspace';
import { financeSections } from '@/lib/navigation';
import { financeViewOf } from '@/lib/office-routes';

type Params = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Params) {
  const { view } = await searchParams;
  const slug = financeViewOf(typeof view === 'string' ? view : null);
  const label = financeSections.find(section => section.slug === slug)?.label;
  return { title: slug === 'overview' || !label ? 'Financeiro' : `${label} · Financeiro` };
}

async function FinancePage({ searchParams }: Params) {
  await requireWorkspace();
  const params = await searchParams;
  const view = financeViewOf(typeof params.view === 'string' ? params.view : null);
  return <FinanceWorkspace initialView={view} />;
}

export default officePage('/app/finance', FinancePage);
