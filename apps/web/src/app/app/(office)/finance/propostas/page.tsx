import { officePage } from '@/components/lume/canvas-leaf';
import { requireWorkspace } from '@/lib/session';
import { FeeQuotePanel } from '@/components/honorarios/quote-panel';

export const metadata = { title: 'Propostas · Financeiro' };

async function FinancePropostasPage() {
  await requireWorkspace();
  return <FeeQuotePanel />;
}

export default officePage('/app/finance/propostas', FinancePropostasPage);
