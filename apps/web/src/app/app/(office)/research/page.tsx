import { officePage } from '@/components/lume/canvas-leaf';
import { ResearchHistory } from '@/components/research-history';
import { ResearchModule } from '@/components/research-module';
import { workspaceContext } from '@/lib/application/context';
import { listResearchHistory } from '@/lib/application/research-service';
import { listTrademarkSearches } from '@/lib/research/trademarks/service';
import { requireWorkspace } from '@/lib/session';

export const metadata = { title: 'Pesquisa' };

const INITIAL_HISTORY_LIMIT = 30;

async function ResearchPage({ searchParams }: { searchParams: Promise<{ search?: string; mode?: string }> }) {
  const workspace = await requireWorkspace();
  const { search, mode } = await searchParams;
  if (mode === 'jurisprudence' || mode === 'trademarks') return <ResearchModule mode={mode} searchId={search ?? null} />;
  const context = workspaceContext(workspace);
  const [judgments, trademarks] = await Promise.all([listResearchHistory(context), listTrademarkSearches(context)]);
  const recentJudgments = judgments.slice(0, INITIAL_HISTORY_LIMIT).map(item => ({
    id: item.id,
    kind: item.kind,
    theme: item.theme,
    createdAt: item.createdAt,
    status: item.status,
    courts: item.filters.courts,
    court: item.filters.court,
  }));
  const recentTrademarks = trademarks.searches.slice(0, INITIAL_HISTORY_LIMIT).map(item => ({
    id: item.id,
    title: item.title,
    createdAt: item.createdAt,
    state: item.state,
    resultCount: item.resultCount,
    country: item.input.country,
  }));
  return <ResearchHistory judgments={recentJudgments} trademarks={recentTrademarks} />;
}

export default officePage('/app/research', ResearchPage);
