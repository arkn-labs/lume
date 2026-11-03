'use client';

import { CitationSummary } from '@/components/citation-summary';
import { useWorkspaceQuery } from '@/lib/query/workspace-query';
import type { StoredCitations } from './document-comments';

/** The document's latest citation check, read once for the bar in the column and the underlines in the text. */
export function useCheckedCitations(api: string | null, version: number, refresh: number) {
  const { data } = useWorkspaceQuery<StoredCitations>(['artifact-citations', api, version, refresh], api ? `${api}/citations` : null, { keepPrevious: false });
  return data;
}

/**
 * "Citações" at the head of the column: how the citations of the document stand, from the latest
 * check the Lume or the person ran. The ones that need a look are comments below it. Nothing shows
 * until a check found citations.
 */
export function CheckedCitations({ stored, version }: { stored: StoredCitations | undefined; version: number }) {
  const review = stored?.review;
  if (!review || !review.items.length) return null;
  return (
    <section aria-labelledby="checked-citations" className="mb-[26px]">
      <CitationSummary id="checked-citations" heading="h3" items={review.items} />
      {review.artifactVersion !== version && <p className="mt-1.5 text-[13px] text-muted-foreground">Conferidas na versão {review.artifactVersion}.</p>}
    </section>
  );
}
