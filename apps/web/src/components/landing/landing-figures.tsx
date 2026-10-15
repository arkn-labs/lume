import { Check, FileText, Folder, Layers, Mail, Sheet } from "lucide-react";
import { cn } from "@/lib/utils";

/** A grey bar in place of text, so a figure shows the product's shape without inventing its data. */
function Bar({ className }: { className?: string }) {
  return <span className={cn("block h-2 rounded-full bg-muted", className)} />;
}

/**
 * The approval card as the panel draws it while it waits: the context line, the content as bars and the
 * product's own confirmation sentence. Decorative; the statement beside it says what it shows.
 */
export function ApprovalFigure({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("w-full max-w-[340px] rounded-lg border border-brand bg-card p-4 text-foreground shadow-(--shadow-float)", className)}>
      <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><Mail className="size-3.5" />Enviar e-mail ao cliente</p>
      <div className="mt-3 flex flex-col gap-2"><Bar className="w-11/12" /><Bar className="w-4/5" /><Bar className="w-2/3" /></div>
      <p className="mt-4 text-[12.5px] text-muted-foreground">O Lume só faz isso com a sua confirmação.</p>
      <div className="mt-3 flex justify-end gap-2">
        <span className="inline-flex h-8 items-center rounded-sm border border-input px-3 text-[13px]">Cancelar</span>
        <span className="inline-flex h-8 items-center rounded-sm bg-primary px-3 text-[13px] text-primary-foreground">Confirmar</span>
      </div>
    </div>
  );
}

/** Material spread across tools: loose files, an inbox and a spreadsheet of deadlines. */
export function ScatteredFigure() {
  const sources = [
    { label: "Pasta no computador", Icon: Folder, className: "-rotate-3 translate-x-2" },
    { label: "E-mails", Icon: Mail, className: "rotate-2 -translate-x-3" },
    { label: "Planilha de prazos", Icon: Sheet, className: "-rotate-1 translate-x-5" },
  ];
  return (
    <div aria-hidden="true" className="flex h-full flex-col items-center justify-center gap-3 px-6 py-8">
      {sources.map(({ label, Icon, className }) => (
        <div key={label} className={cn("flex w-full max-w-[260px] items-center gap-3 rounded-md border bg-card px-3 py-2.5", className)}>
          <Icon className="size-4 text-muted-foreground" />
          <span className="text-[13.5px] text-muted-foreground">{label}</span>
          <Bar className="ml-auto w-10" />
        </div>
      ))}
    </div>
  );
}

/** A case as one space: its name, its section tabs and its items. */
export function CaseFigure() {
  return (
    <div aria-hidden="true" className="flex h-full items-center justify-center px-6 py-8">
      <div className="w-full max-w-[320px] rounded-lg border bg-card p-4 shadow-(--shadow-float)">
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><Layers className="size-3.5" />Caso</p>
        <Bar className="mt-2.5 h-3 w-1/2 bg-foreground/15" />
        <div className="mt-4 flex gap-3 border-b pb-2 text-[12px] text-muted-foreground">
          {["Arquivos", "Tarefas", "Prazos", "Honorários"].map((tab, index) => <span key={tab} className={cn(index === 0 && "font-medium text-foreground")}>{tab}</span>)}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[0, 1, 2].map((item) => (
            <div key={item} className="flex h-16 flex-col gap-1.5 rounded-md bg-muted/60 p-2"><Bar className="w-3/4 bg-foreground/10" /><Bar className="w-1/2 bg-foreground/10" /></div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** A draft in the office's template, with one block the Lume changed and the citation review under it. */
export function DocumentFigure() {
  return (
    <div aria-hidden="true" className="flex h-full items-end justify-center px-6 pt-10 md:px-12">
      <div className="w-full max-w-[420px] rounded-t-lg border border-b-0 bg-card px-6 pt-6 pb-8 shadow-(--shadow-float)">
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><FileText className="size-3.5" />Minuta.docx</p>
        <Bar className="mx-auto mt-5 h-2.5 w-2/5 bg-foreground/15" />
        <div className="mt-5 flex flex-col gap-2"><Bar /><Bar className="w-11/12" /><Bar className="w-4/5" /></div>
        <div className="mt-4 flex flex-col gap-2 border-l-2 border-brand pl-3"><Bar /><Bar className="w-5/6" /></div>
        <div className="mt-4 flex flex-col gap-2"><Bar className="w-11/12" /><Bar className="w-3/5" /></div>
        <div className="mt-6 rounded-md bg-muted/60 p-3">
          <p className="text-[12.5px] font-medium">Citações para conferir</p>
          <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-muted-foreground"><Check className="size-3" />As demais conferem com a fonte.</p>
        </div>
      </div>
    </div>
  );
}
