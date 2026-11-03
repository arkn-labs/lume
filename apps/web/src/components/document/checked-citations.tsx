'use client';

import { CheckCircleIcon } from '@/components/ui/icons';
import { useWorkspaceQuery } from '@/lib/query/workspace-query';
import type { CitationItem, CitationReview } from '@k5/contracts/citations/types';

type Stored = { review: (CitationReview & { artifactVersion: number }) | null; version: number };

/**
 * "Citações conferidas", as the landing's demo shows under a draft: the citations of the document
 * that match their source, from the latest check the Lume or the person ran. The ones that need a
 * look are comments, so here they are only counted. Nothing shows until a check found citations.
 */
export function CheckedCitations({ api, version, refresh }: { api: string; version: number; refresh: number }) {
  const { data } = useWorkspaceQuery<Stored>(['artifact-citations', api, version, refresh], `${api}/citations`, { keepPrevious: false });
  const review = data?.review;
  if (!review || !review.items.length) return null;
  const checked = review.items.filter((item: CitationItem) => item.status === 'verified');
  const pending = review.items.length - checked.length;
  const stale = review.artifactVersion !== version;
  return (
    <section aria-labelledby="checked-citations" className="mb-4 flex flex-col gap-2 border-b border-line pb-4">
      <h3 id="checked-citations" className="text-[12.5px] font-medium text-muted-foreground">Citações conferidas</h3>
      {checked.map(item => (
        <p key={item.id} className="flex items-start gap-2 text-[13px] leading-5">
          <CheckCircleIcon className="mt-0.5 size-4 shrink-0 text-brand-ink" aria-hidden="true" />
          <span className="min-w-0 flex-1 break-words">{item.text}</span>
          <span className="shrink-0 text-xs text-muted-foreground">confere com a fonte</span>
        </p>
      ))}
      {checked.length === 0 && <p className="text-[13px] text-muted-foreground">Nenhuma citação conferiu com as fontes ainda.</p>}
      {(pending > 0 || stale) && (
        <p className="text-xs text-muted-foreground">
          {pending > 0 && (pending === 1 ? '1 citação precisa de atenção nos comentários.' : `${pending} citações precisam de atenção nos comentários.`)}
          {pending > 0 && stale && ' '}
          {stale && `Conferidas na versão ${review.artifactVersion}.`}
        </p>
      )}
    </section>
  );
}
