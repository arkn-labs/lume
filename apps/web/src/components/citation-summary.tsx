import { SegmentedBar, StatusText } from '@/components/canvas/canvas-controls';
import { citationCounts } from '@k5/contracts/citations/labels';
import type { CitationItem } from '@k5/contracts/citations/types';

const inWords = (labels: string[]) => labels.length > 1 ? `${labels.slice(0, -1).join(', ')} e ${labels.at(-1)}` : labels[0];

/** "Citações", a bar with the state of every citation, and the same counts in colored words. The chat and the document share it. */
export function CitationSummary({ items, heading: Heading, id }: { items: CitationItem[]; heading: 'h2' | 'h3'; id?: string }) {
  const counts = citationCounts(items);
  return (
    <div>
      <Heading id={id} className="font-heading text-[17px] leading-[1.3] font-normal tracking-[-0.01em]">Citações</Heading>
      <SegmentedBar className="mt-2.5" label={inWords(counts.map(row => row.label))} parts={counts.map(row => ({ value: row.count, tone: row.tone }))} />
      <p className="mt-2 flex flex-wrap gap-x-3.5 gap-y-0.5 text-[13px]">
        {counts.map(row => <StatusText key={row.status} tone={row.tone}>{row.label}</StatusText>)}
      </p>
    </div>
  );
}
