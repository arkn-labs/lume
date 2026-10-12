'use client';

import { useEffect, useState } from 'react';
import { CanvasPage } from '@/components/canvas/canvas-page';
import { Skeleton } from '@/components/ui/skeleton';

/** A destination that opens as a page of text rather than a board of cards. */
const reading = /^\/app\/(?:documents\/|vault\/files\/|vault\/cases\/[^/]+\/pages\/|research\/(?:drafts|judgments)\/|tutorial\/[^/]+$)/;

/**
 * The canvas while a destination loads: the shape of the page about to open, in quiet blocks.
 * It waits 150ms, so a destination that answers at once never flashes it. While it shows,
 * `.lume-canvas-content:has(> .canvas-loading)` hides the view being left.
 */
export function CanvasLoading({ href }: { href: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(true), 150);
    return () => window.clearTimeout(timer);
  }, []);
  if (!shown) return null;
  const path = new URL(href, 'https://lume.invalid').pathname;
  return (
    <div role="status" aria-label="Abrindo…" className="canvas-loading flex min-h-0 flex-1 flex-col">
      {reading.test(path) ? (
        <CanvasPage className="md:gap-6">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-9 w-3/4" />
          <div className="flex flex-col gap-3 pt-2">
            {['w-full', 'w-full', 'w-11/12', 'w-full', 'w-4/5', 'w-full', 'w-2/3'].map((width, index) => <Skeleton key={index} className={`h-4 ${width}`} />)}
          </div>
        </CanvasPage>
      ) : (
        <CanvasPage width="wide" className="md:gap-6 md:pt-9">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-8 w-56" />
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-3 md:gap-4">
            {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-40 rounded-lg md:h-[200px]" />)}
          </div>
        </CanvasPage>
      )}
    </div>
  );
}
