import { BackLink } from '@/components/agenda-detail';
import { CanvasPage, CanvasSection, viewTitle } from '@/components/canvas/canvas-page';
import { SegmentedBar, StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { ListChecksIcon, PaperclipIcon, UserCheckIcon, type AppIcon } from '@/components/ui/icons';
import { CanvasMeta } from '@/components/shell/shell-context';
import { playbookAreaHref, playbookAreaName, type PlaybookSummary } from '@/lib/playbooks/catalog';
import type { PlaybookCitations, PlaybookScreen, PlaybookSection } from '@/lib/playbooks/screen-contract';
import { cn } from '@/lib/utils';
import { MarkedText } from './marked-text';
import { PointPicker, StartRequest, UseExample, type PickerItem } from './playbook-pickers';
import { PlaybookMark } from './playbooks-list';

type Section<T extends PlaybookSection['tipo']> = Extract<PlaybookSection, { tipo: T }>;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const checkedLabel = ({ conferidas, conferidasEm }: PlaybookCitations) => `${plural(conferidas, 'citação conferida', 'citações conferidas')}${conferidasEm ? ` em ${conferidasEm}` : ''}`;
const checkedShort = ({ conferidas, conferidasEm }: PlaybookCitations) => `${plural(conferidas, 'conferida', 'conferidas')}${conferidasEm ? ` em ${conferidasEm}` : ''}`;

const STEP_ICONS: readonly AppIcon[] = [PaperclipIcon, ListChecksIcon, UserCheckIcon];

/** Who does what: the person, the Lume in blue, the person again, who decides. */
function Flow({ steps }: { steps: readonly [string, string, string] }) {
  return <ol className="relative grid grid-cols-3 before:absolute before:top-[22px] before:right-[calc(100%/6)] before:left-[calc(100%/6)] before:h-px before:bg-border-strong">
    {steps.map((step, index) => {
      const Icon = STEP_ICONS[index]!;
      return <li key={step} className="relative flex flex-col items-center gap-2.5 px-2 text-center text-sm leading-[1.4] text-balance max-md:px-0.5 max-md:text-[12.5px]">
        <span className={cn('grid size-11 place-items-center rounded-full shadow-[0_0_0_6px_var(--background)]', index === 1 ? 'bg-brand text-brand-foreground' : 'bg-muted')}>
          <Icon className="size-5" aria-hidden="true" />
        </span>
        {step}
      </li>;
    })}
  </ol>;
}

const STRIP = { g: 'bg-success', y: 'bg-warning', r: 'bg-destructive' } as const;

/** What each result means: the page's one panel on `canvas`, with the points drawn as dots where the roteiro counts them. */
function ColorsPanel({ section }: { section: Section<'cores'> }) {
  const stripped = section.linhas.some((row) => row.faixa);
  return <section aria-label={section.titulo} className="rounded-4xl bg-canvas px-[30px] pt-[30px] pb-3.5 max-md:rounded-[24px] max-md:px-4 max-md:pt-5 max-md:pb-2">
    <h2 className="mb-[22px] font-heading text-[20px] tracking-[-0.015em]">{section.titulo}</h2>
    {section.intro && <p className="-mt-3 mb-[18px] text-[13.5px] text-muted-foreground">{section.intro}</p>}
    <div className={cn('grid items-center gap-x-4 max-md:grid-cols-1', stripped ? 'md:grid-cols-[max-content_max-content_minmax(0,1fr)]' : 'md:grid-cols-[max-content_minmax(0,1fr)]')}>
      {section.linhas.map((row) => <div key={row.rotulo} className="col-span-full grid grid-cols-subgrid items-center gap-y-[5px] pb-[18px] text-[13.5px] max-md:pb-4">
        <StatusText tone={row.tom} className="text-sm">{row.rotulo}</StatusText>
        {stripped && (row.faixa
          ? <div role="img" aria-label={row.faixaRotulo} className="flex gap-1.5 max-md:gap-[5px]">{[...row.faixa].map((dot, index) => <span key={index} className={cn('size-3.5 rounded-full max-md:size-[13px]', STRIP[dot as keyof typeof STRIP])} />)}</div>
          : <span />)}
        <span>{row.texto}</span>
      </div>)}
    </div>
    {section.nota && <p className="pb-[18px] text-[13.5px] font-medium text-warning-ink">{section.nota}</p>}
  </section>;
}

const DOT: Record<StatusTone, string> = { success: 'bg-success', warning: 'bg-warning', danger: 'bg-destructive', lume: 'bg-brand', muted: 'bg-border-strong' };

/** A line in time: a point for each date, in the color of what it risks. On a phone the line runs down. */
function DeadlinesLine({ section }: { section: Section<'prazos'> }) {
  return <CanvasSection title={section.titulo} label={section.titulo}>
    <ol className="relative grid gap-y-5 max-md:border-l max-md:border-border-strong max-md:pl-5 md:[grid-template-columns:repeat(var(--points),minmax(0,1fr))] md:gap-x-5 md:before:absolute md:before:top-[7px] md:before:right-0 md:before:left-0 md:before:h-px md:before:bg-border-strong" style={{ '--points': section.itens.length } as React.CSSProperties}>
      {section.itens.map((item) => <li key={item.quando} className="relative flex flex-col gap-1 md:pt-7">
        <span aria-hidden="true" className={cn('absolute size-3.5 rounded-full max-md:top-1 max-md:-left-[27px] md:top-0 md:left-0', DOT[item.tom ?? 'muted'])} />
        <span className="text-sm font-medium">{item.quando}</span>
        <span className="text-[13.5px] leading-[1.45] text-muted-foreground">{item.oque}</span>
      </li>)}
    </ol>
    {section.nota && <p className="text-[13.5px] text-muted-foreground">{section.nota}</p>}
  </CanvasSection>;
}

function Points({ section }: { section: Section<'pontos'> }) {
  const items: PickerItem[] = section.itens.map((item) => ({
    name: item.nome,
    rows: [
      item.verde && { tone: 'success' as const, label: section.verde ?? 'Verde', text: item.verde },
      item.amarelo && { tone: 'warning' as const, label: 'Amarelo', text: item.amarelo },
      item.vermelho && { tone: 'danger' as const, label: section.vermelho ?? 'Vermelho', text: item.vermelho },
    ].filter((row) => !!row),
  }));
  return <CanvasSection title={section.titulo} label={section.titulo}><PointPicker items={items} initial={section.inicial} label={section.titulo} /></CanvasSection>;
}

function Topics({ section }: { section: Section<'temas'> }) {
  const items: PickerItem[] = section.itens.map((item) => ({ name: item.nome, rows: [{ tone: 'muted', label: null, text: item.texto }] }));
  return <CanvasSection title={section.titulo} label={section.titulo}>
    <PointPicker items={items} label={section.titulo} />
    {section.nota && <p className="text-[13.5px] text-muted-foreground">{section.nota}</p>}
  </CanvasSection>;
}

/** A table of dots: filled what is paid, hollow what is not, in words what depends. It scrolls inside itself on a phone. */
function Matrix({ section }: { section: Section<'matriz'> }) {
  return <CanvasSection title={section.titulo} label={section.titulo}>
    <div tabIndex={0} role="region" aria-label={section.titulo} className="overflow-x-auto rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <table className="w-full min-w-[560px] border-collapse text-[13.5px]">
        <thead><tr>
          <th scope="col" className="w-1/4 pb-3.5"><span className="sr-only">Verba</span></th>
          {section.colunas.map((column) => <th key={column} scope="col" className="w-[15%] px-1 pb-3.5 align-bottom text-[12.5px] leading-[1.3] font-normal text-muted-foreground">{column}</th>)}
        </tr></thead>
        <tbody>{section.linhas.map((row) => <tr key={row.rotulo} className="border-t border-border">
          <th scope="row" className="py-2.5 pr-1 text-left font-normal">{row.rotulo}</th>
          {row.celulas.map((cell, index) => <td key={index} className="px-1 py-2.5 text-center align-middle">
            {cell === true ? <span role="img" aria-label="Paga" className="inline-block size-[13px] rounded-full bg-success align-[-2px]" />
              : cell === false ? <span role="img" aria-label="Não paga" className="inline-block size-[13px] rounded-full shadow-[inset_0_0_0_1.5px_var(--border-strong)] align-[-2px]" />
              : <StatusText tone={cell.tom} className="text-[13px]">{cell.texto}</StatusText>}
          </td>)}
        </tr>)}</tbody>
      </table>
    </div>
    <div className="flex gap-[18px] text-[13.5px] text-muted-foreground">
      <span className="inline-flex items-center gap-[7px]"><span aria-hidden="true" className="size-[9px] rounded-full bg-success" />Paga</span>
      <span className="inline-flex items-center gap-[7px]"><span aria-hidden="true" className="size-[9px] rounded-full shadow-[inset_0_0_0_1.5px_var(--border-strong)]" />Não paga</span>
    </div>
    {section.notas && <ul className="flex flex-col gap-1.5 text-[13.5px] leading-[1.45] text-muted-foreground">{section.notas.map((note) => <li key={note}><MarkedText text={note} /></li>)}</ul>}
  </CanvasSection>;
}

function List({ section }: { section: Section<'lista'> }) {
  return <CanvasSection title={section.titulo} label={section.titulo}>
    {section.intro && <p className="text-[13.5px] text-muted-foreground">{section.intro}</p>}
    <ul className="grid gap-x-8 gap-y-2.5 text-[15px] leading-[1.45] md:grid-cols-2">{section.itens.map((item) => <li key={item}>{item}</li>)}</ul>
  </CanvasSection>;
}

function ScreenSection({ section }: { section: PlaybookSection }) {
  switch (section.tipo) {
    case 'cores': return <ColorsPanel section={section} />;
    case 'prazos': return <DeadlinesLine section={section} />;
    case 'pontos': return <Points section={section} />;
    case 'temas': return <Topics section={section} />;
    case 'matriz': return <Matrix section={section} />;
    case 'lista': return <List section={section} />;
  }
}

/** The same bar as an answer's citations: how much of the roteiro was read at the source. A fully checked one says so in the head instead. */
function CitationsBar({ citations }: { citations: PlaybookCitations }) {
  const { conferidas, consolidadas, verificar } = citations;
  const words = [conferidas > 0 && checkedShort(citations), verificar > 0 && `${verificar} a verificar`, consolidadas > 0 && `${consolidadas} ${consolidadas === 1 ? 'estável, ainda sem conferência' : 'estáveis, ainda sem conferência'}`].filter((word) => !!word);
  return <CanvasSection title="Citações deste roteiro" label="Citações deste roteiro">
    <div>
      <SegmentedBar label={words.join(', ')} parts={[{ value: conferidas, tone: 'success' }, { value: verificar, tone: 'warning' }, { value: consolidadas, tone: 'muted' }]} />
      <p className="mt-3 flex flex-wrap gap-x-[22px] gap-y-1.5 text-[13.5px]">
        {conferidas > 0 && <StatusText tone="success">{checkedShort(citations)}</StatusText>}
        {verificar > 0 && <StatusText tone="warning">{verificar} a verificar</StatusText>}
        {consolidadas > 0 && <StatusText className="font-medium">{consolidadas} {consolidadas === 1 ? 'estável, ainda sem conferência' : 'estáveis, ainda sem conferência'}</StatusText>}
      </p>
    </div>
  </CanvasSection>;
}

/** One roteiro: what it asks, what it checks and what the result means, drawn before it is written. */
export function PlaybookDetail({ summary, screen }: { summary: PlaybookSummary; screen: PlaybookScreen }) {
  const { citacoes: citations } = screen;
  const pending = citations.consolidadas + citations.verificar > 0;
  return <CanvasPage>
    <CanvasMeta title={summary.label} subject={{ kind: 'module', slug: 'playbooks', title: summary.label }} />
    <div className="flex flex-col gap-11 max-md:gap-7">
      <header className="flex flex-col items-start">
        <BackLink href={playbookAreaHref(summary.area)}>{playbookAreaName(summary.area)}</BackLink>
        <h1 className={cn(viewTitle, 'mt-1')}>{summary.label}</h1>
        <p className="mt-3 max-w-[46ch] text-[16px] leading-[1.55] text-pretty text-muted-foreground max-md:text-[15px]">{screen.resumo}</p>
        <div className="mt-[22px] flex w-full flex-wrap items-center gap-4">
          <StartRequest id={summary.id} />
          {summary.marca === 'calculos'
            ? <PlaybookMark summary={summary} className="text-[13.5px]" />
            : citations.conferidas > 0 && !pending && <StatusText tone="success" className="text-[13.5px]">{checkedLabel(citations)}</StatusText>}
        </div>
      </header>
      {screen.passos && <Flow steps={screen.passos} />}
    </div>
    {screen.secoes.map((section) => <ScreenSection key={section.titulo} section={section} />)}
    <CanvasSection title="Exemplos de pedido" label="Exemplos de pedido">
      <ul className="flex flex-col gap-2.5">
        {screen.exemplos.map((example) => <li key={example} className="flex items-center justify-end gap-3">
          <UseExample id={summary.id} text={example} />
          <p className="max-w-[82%] rounded-[20px] bg-muted px-4 py-2.5 text-[15px] leading-[1.45]">{example}</p>
        </li>)}
      </ul>
    </CanvasSection>
    {pending && <CitationsBar citations={citations} />}
  </CanvasPage>;
}
