import Link from 'next/link';
import { CanvasPage, viewTitle } from '@/components/canvas/canvas-page';
import { StatusText } from '@/components/canvas/canvas-controls';
import { sectionTab, sectionTabRow } from '@/components/section-tabs';
import { CanvasMeta } from '@/components/shell/shell-context';
import { PLAYBOOK_AREAS, PLAYBOOKS, playbookAreaHref, playbookAreaName, type PlaybookArea, type PlaybookSummary } from '@/lib/playbooks/catalog';
import { PlaybookThumbnail } from './playbook-thumbnail';

export function PlaybookMark({ summary, className }: { summary: PlaybookSummary; className?: string }) {
  if (summary.marca === 'prazo') return <StatusText tone="warning" className={className}>Tem prazo</StatusText>;
  if (summary.marca === 'calculos') return <StatusText tone="lume" className={className}>Usa o módulo Cálculos</StatusText>;
  return null;
}

function PlaybookCard({ summary }: { summary: PlaybookSummary }) {
  return <Link href={`/app/playbooks/${summary.id}`} className="group block rounded-[18px] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
    <span className="block aspect-[5/3] overflow-hidden rounded-[18px] bg-canvas transition-colors duration-150 ease-(--ease) group-hover:bg-accent motion-reduce:transition-none">
      <PlaybookThumbnail form={summary.forma} />
    </span>
    <span className="mt-3 block text-[14.5px] leading-[1.35] font-medium text-balance">{summary.label}</span>
    <span className="mt-[3px] block text-[13px] leading-[1.4] text-pretty text-muted-foreground">{summary.linha}</span>
    <PlaybookMark summary={summary} className="mt-[5px] block text-[12.5px]" />
  </Link>;
}

/** The roteiros by area, each drawn in the shape of what the Lume delivers. */
export function PlaybooksList({ area }: { area: PlaybookArea | null }) {
  const areas = (Object.keys(PLAYBOOK_AREAS) as PlaybookArea[]).filter((item) => !area || item === area);
  return <CanvasPage className="md:gap-10">
    <CanvasMeta title="Playbooks" subject={{ kind: 'module', slug: 'playbooks', title: 'Playbooks' }} />
    <div className="flex flex-col">
      <h1 className={viewTitle}>Playbooks</h1>
      <p className="mt-3 max-w-[46ch] text-[16px] leading-[1.55] text-pretty text-muted-foreground max-md:hidden">Escolha um roteiro e peça à Justisia para segui-lo.</p>
      <nav aria-label="Áreas dos playbooks" className={`${sectionTabRow} mt-[22px]`}>
        {[null, ...Object.keys(PLAYBOOK_AREAS) as PlaybookArea[]].map((item) => <Link key={item ?? 'todos'} href={playbookAreaHref(item)} aria-current={item === area ? 'page' : undefined} className={sectionTab(item === area)}>
          {item ? playbookAreaName(item) : 'Todos'}
        </Link>)}
      </nav>
    </div>
    {areas.map((item) => <section key={item} aria-labelledby={`playbooks-${item}`}>
      <h2 id={`playbooks-${item}`} className="mb-[18px] font-heading text-[17px] leading-[1.3] font-normal tracking-[-0.01em]">{PLAYBOOK_AREAS[item]}</h2>
      <div className="grid grid-cols-2 items-start gap-x-3 gap-y-5 md:grid-cols-3 md:gap-x-5 md:gap-y-[30px]">
        {PLAYBOOKS.filter((playbook) => playbook.area === item).map((playbook) => <PlaybookCard key={playbook.id} summary={playbook} />)}
      </div>
    </section>)}
  </CanvasPage>;
}
