import { Calculator, House, Layers, LayoutGrid, Mic, PanelLeftClose, Plus, Scale, Search, SquareCheck, Wallet, ArrowUp, FileText } from "lucide-react";
import { LumeMark } from "@/components/lume-mark";
import { cn } from "@/lib/utils";

const tabs = [
  { title: "Início", Icon: House },
  { title: "Casos", Icon: Layers },
  { title: "Pesquisa", Icon: Scale },
  { title: "Escritório", Icon: SquareCheck },
  { title: "Honorários", Icon: Wallet },
  { title: "Cálculos", Icon: Calculator },
];

const suggestions = [
  { text: "Resuma este caso", Icon: Layers },
  { text: "Revise este documento", Icon: FileText },
];

/** A grey bar in place of text, so the preview shows the office's shape without inventing its data. */
function Bar({ className }: { className?: string }) {
  return <span className={cn("block h-2.5 rounded-full bg-muted", className)} />;
}

/**
 * The office as the person sees it: the bar with one tab per module, the Lume panel on the left and
 * the canvas on the right. Only the product's own words appear; rows are bars, never sample clients.
 * Decorative, so it is hidden from assistive tech; the text around it says what it shows.
 */
export function LandingPreview({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("pointer-events-none overflow-hidden rounded-2xl border bg-canvas select-none", className)}>
      <div className="flex h-12 items-center gap-1 px-3">
        <span className="grid size-8 place-items-center text-muted-foreground"><PanelLeftClose className="size-4" /></span>
        <span className="grid size-8 place-items-center text-muted-foreground"><LayoutGrid className="size-4" /></span>
        <span className="grid size-8 place-items-center text-muted-foreground"><Search className="size-4" /></span>
        <span className="ml-auto hidden items-center gap-1 md:flex md:ml-[calc(33.333%-6.5rem)]">
          {tabs.map(({ title, Icon }, index) => (
            <span key={title} className={cn("flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium", index === 1 ? "bg-selected text-foreground" : "text-muted-foreground")}>
              <Icon className="size-3.5" />{title}
            </span>
          ))}
        </span>
      </div>
      <div className="flex gap-2.5 px-2.5 pb-2.5">
        <div className="flex h-[420px] w-full flex-col rounded-xl border bg-pane shadow-(--shadow-float) md:h-[460px] md:w-[34%] md:shrink-0">
          <div className="flex h-12 items-center gap-2.5 border-b px-4">
            <LumeMark width={18} height={18} />
            <span className="text-[15px] font-semibold">Lume</span>
          </div>
          <div className="mt-auto flex flex-col gap-3 px-4 pb-3">
            <LumeMark width={32} height={32} className="text-brand" />
            <p className="text-[19px] font-semibold tracking-[-0.02em]">Por onde começamos?</p>
            <div className="flex flex-col">
              {suggestions.map(({ text, Icon }) => (
                <span key={text} className="flex h-9 items-center gap-2.5 rounded-md text-[13.5px] text-muted-foreground"><Icon className="size-4" />{text}</span>
              ))}
            </div>
            <div className="rounded-[14px] border border-border-strong bg-card p-3">
              <p className="h-10 text-[14px] text-subtle-foreground">Peça algo ao Lume</p>
              <div className="flex items-center gap-2 text-muted-foreground">
                <Plus className="size-4" />
                <span className="truncate rounded-sm bg-muted px-2 py-1 text-[12px]">O Lume vê: Casos</span>
                <Mic className="ml-auto size-4" />
                <span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground"><ArrowUp className="size-3.5" /></span>
              </div>
            </div>
          </div>
        </div>
        <div className="hidden min-w-0 flex-1 rounded-xl border bg-background px-8 pt-8 md:block">
          <Bar className="w-24" />
          <p className="mt-3 text-[24px] font-semibold tracking-[-0.02em]">Casos</p>
          <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="flex h-36 flex-col gap-3 rounded-lg border bg-card p-4">
                <Bar className={index % 2 ? "w-2/3" : "w-4/5"} />
                <span className="border-t" />
                <Bar className="w-1/2" />
                <Bar className="w-3/4" />
                <Bar className="mt-auto w-1/3" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
