import { officePage } from '@/components/lume/canvas-leaf';
import { requireWorkspace } from '@/lib/session';
import { FinanceAccountsView } from '@/components/finance/accounts-view';

export const metadata = { title: 'Contas e categorias · Financeiro' };

async function FinanceContasPage() {
  await requireWorkspace();
  return <FinanceAccountsView />;
}

export default officePage('/app/finance/contas', FinanceContasPage);
