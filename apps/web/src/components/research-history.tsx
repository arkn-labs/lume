import { MagnifyingGlassIcon, ScalesIcon } from '@/components/ui/icons';
import { CanvasHeader, CanvasPage, CanvasRow } from '@/components/canvas/canvas-page';
import { BetaLabel } from '@/components/ads/beta-label';
import { CanvasMeta } from '@/components/shell/shell-context';
import { researchDayMonth as dayMonth, researchHistoryEntries as entries, researchWhen } from '@k5/contracts/research/display';
import type { SearchHistoryItem } from '@/lib/research/contracts';
import type { TrademarkHistoryItem } from '@/lib/research/trademarks/contracts';
import { NewResearchMenu } from './research-new-search';

/** Pesquisa (`Main.dc.html`, `v.modulo` with `pesquisa`): the person's jurisprudence and trademark searches, newest first. */
export function ResearchHistory({ judgments, trademarks }: { judgments: readonly SearchHistoryItem[]; trademarks: readonly TrademarkHistoryItem[] }) {
  const rows = entries(judgments, trademarks);
  return (
    <CanvasPage className="md:gap-6">
      <CanvasMeta title="Pesquisa" subject={{ kind: 'module', slug: 'research', title: 'Pesquisa' }} />
      <CanvasHeader eyebrow="Jurisprudência e marcas" title={<span className="inline-flex items-center gap-3">Pesquisa<BetaLabel /></span>} actions={<NewResearchMenu />} />
      {rows.length ? (
        <div role="list" aria-label="Pesquisas recentes" className="flex flex-col gap-0.5">
          {rows.map(row => (
            <div role="listitem" key={`${row.kind}:${row.id}`}>
              <CanvasRow stacked icon={row.kind === 'jurisprudence' ? <ScalesIcon /> : <MagnifyingGlassIcon />}
                href={`/app/research?mode=${row.kind}&search=${encodeURIComponent(row.id)}`}
                title={row.title} detail={row.detail} meta={dayMonth.format(row.date)} status={researchWhen(row.date)} />
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[13.5px] text-muted-foreground">Nenhuma pesquisa ainda. Peça ao Lume ou comece por Nova pesquisa.</p>
      )}
    </CanvasPage>
  );
}
