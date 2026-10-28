'use client';

import { GavelIcon } from '@/components/ui/icons';
import { CanvasRow, CanvasSection, CanvasSectionLink } from '@/components/canvas/canvas-page';
import type { PublicationRow } from './today';

const VISIBLE_ROWS = 6;

/**
 * "Publicações de hoje": what the courts published today, one row per proceeding with its acts and
 * where they came from, so the day reads at a glance without opening each publication.
 */
export function TodayPublications({ rows, loading, failed, onRetry }: {
  rows: PublicationRow[]; loading: boolean; failed: boolean; onRetry: () => void;
}) {
  const visible = rows.slice(0, VISIBLE_ROWS);
  const hidden = rows.length - visible.length;
  return (
    <CanvasSection title="Publicações de hoje" label="Publicações de hoje" action={<CanvasSectionLink href="/app/publications">Abrir Processos</CanvasSectionLink>}>
      <div aria-busy={loading} className="flex flex-col md:gap-0.5">
        {loading && !rows.length ? <p role="status" className="py-3 text-sm text-muted-foreground">Carregando as publicações de hoje…</p> : <>
          {visible.map((row) => (
            <CanvasRow key={row.key} stacked icon={<GavelIcon />} title={row.title} detail={row.detail} href={row.href}
              meta={row.count > 1 ? <><span aria-hidden="true">{row.count}</span><span className="sr-only">{row.count} publicações</span></> : undefined} />
          ))}
          {hidden > 0 && <CanvasRow href="/app/publications" title={`Mais ${hidden} em Processos`} className="text-muted-foreground" />}
          {!rows.length && !failed && <p className="py-3 text-sm text-muted-foreground">Nenhuma publicação disponibilizada hoje.</p>}
        </>}
        {failed && (
          <p role="alert" className="flex flex-wrap items-baseline gap-x-2 py-3 text-sm text-muted-foreground">
            Não foi possível carregar as publicações.
            <button type="button" onClick={onRetry} className="rounded-sm text-foreground underline underline-offset-4 outline-ring focus-visible:outline-2 focus-visible:outline-offset-2">Tentar novamente</button>
          </p>
        )}
      </div>
    </CanvasSection>
  );
}
