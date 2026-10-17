import type { ComponentType, ReactNode } from "react";
import { CalendarClock, Check, FilePen, FileSearch, FileText, Files, Layers, Mail, Quote, Scale, SquareCheck, Wallet, Calculator, X, Minimize2 } from "lucide-react";
import { LumeMark } from "@/components/lume-mark";
import { cn } from "@/lib/utils";

/*
 * PLACEHOLDERS. Every figure in this file stands in for a capture of the system that has not been
 * recorded yet. They are drawn in the product's own words and grey bars: no clients, names or
 * figures, so the landing never shows invented data. Swap each one for its capture, taken in a
 * demonstration office with the data anonymized (docs/plano-landing-recriada.md lists the slots).
 * All of them are decorative; the text beside each one says what it shows.
 */

/** A grey bar in place of text. */
export function Bar({ className }: { className?: string }) {
  return <span className={cn("block h-2 rounded-full bg-foreground/10", className)} />;
}

/** A screen of the office: a header with the view's icon and title over its body. */
function Screen({ Icon, title, children, className }: { Icon: ComponentType<{ className?: string }>; title: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex size-full flex-col overflow-hidden rounded-[20px] bg-card text-foreground", className)}>
      <div className="flex h-11 shrink-0 items-center gap-2 border-b px-4 text-[13px] text-muted-foreground"><Icon className="size-3.5" />{title}</div>
      <div className="min-h-0 flex-1 p-4 sm:p-5">{children}</div>
    </div>
  );
}

function Row({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex h-9 items-center gap-3 rounded-md px-1", className)}>{children}</div>;
}

/* ---- The carousel's screens: the Lume at work, one per request. ---- */

export function DraftScreen() {
  return (
    <Screen Icon={FileText} title="Petição.docx">
      <Bar className="mx-auto h-2.5 w-2/5 bg-foreground/15" />
      <div className="mt-5 flex flex-col gap-2"><Bar /><Bar className="w-11/12" /><Bar className="w-4/5" /></div>
      <div className="mt-4 flex flex-col gap-2 border-l-2 border-brand pl-3"><Bar /><Bar className="w-5/6" /><Bar className="w-2/3" /></div>
      <div className="mt-4 flex flex-col gap-2"><Bar className="w-11/12" /><Bar className="w-3/5" /></div>
    </Screen>
  );
}

export function CitationsScreen() {
  return (
    <Screen Icon={Quote} title="Citações para conferir">
      <div className="flex flex-col">
        {[0, 1, 2].map((item) => <Row key={item}><Check className="size-3.5 text-muted-foreground" /><Bar className={item === 1 ? "w-1/2" : "w-2/3"} /><span className="ml-auto text-[12px] text-muted-foreground">Confere</span></Row>)}
        <Row className="bg-brand-soft"><X className="size-3.5 text-brand-ink" /><Bar className="w-3/5" /><span className="ml-auto text-[12px] text-brand-ink">Para revisar</span></Row>
        <Row><Check className="size-3.5 text-muted-foreground" /><Bar className="w-1/2" /><span className="ml-auto text-[12px] text-muted-foreground">Confere</span></Row>
      </div>
    </Screen>
  );
}

export function DeadlinesScreen() {
  const days = ["seg", "ter", "qua", "qui", "sex"];
  return (
    <Screen Icon={CalendarClock} title="Próximos prazos do caso">
      <div className="grid h-full grid-cols-5 gap-1.5">
        {days.map((day, index) => (
          <div key={day} className="flex flex-col gap-1.5 rounded-md bg-muted/60 p-1.5">
            <span className="text-[11px] text-muted-foreground">{day}</span>
            {index % 2 === 0 && <span className="flex flex-col gap-1 rounded bg-card p-1.5"><Bar className="h-1.5" /><Bar className="h-1.5 w-2/3" /></span>}
            {index === 3 && <span className="flex flex-col gap-1 rounded bg-card p-1.5"><span className="flex items-center gap-1"><span className="size-1.5 shrink-0 rounded-full bg-brand" /><Bar className="h-1.5" /></span><Bar className="h-1.5 w-1/2" /></span>}
          </div>
        ))}
      </div>
    </Screen>
  );
}

export function InstallmentsScreen() {
  const rows = [["Recebida", false], ["Recebida", false], ["Atrasada", true], ["A receber", false], ["A receber", false]] as const;
  return (
    <Screen Icon={Wallet} title="Parcelas atrasadas">
      <div className="flex flex-col">
        {rows.map(([status, late], index) => (
          <Row key={index} className={cn(late && "bg-brand-soft")}>
            <Bar className="w-16" /><Bar className="w-1/4" />
            <span className={cn("ml-auto text-[12px]", late ? "text-brand-ink" : "text-muted-foreground")}>{status}</span>
          </Row>
        ))}
      </div>
    </Screen>
  );
}

export function ResearchScreen() {
  return (
    <Screen Icon={Scale} title="Jurisprudência">
      <div className="flex flex-col gap-2.5">
        {["STJ", "TJSP", "STF"].map((court) => (
          <div key={court} className="flex flex-col gap-2 rounded-md bg-muted/60 p-3">
            <span className="text-[12px] text-muted-foreground">{court}</span>
            <Bar className="w-11/12" /><Bar className="w-3/4" />
          </div>
        ))}
      </div>
    </Screen>
  );
}

export function AnnexesScreen() {
  return (
    <Screen Icon={Files} title="Anexos para o PJe">
      <div className="flex flex-col">
        {[0, 1, 2, 3, 4].map((item) => (
          <Row key={item}><FileText className="size-3.5 text-muted-foreground" /><Bar className={item % 2 ? "w-2/5" : "w-1/2"} /><span className="ml-auto rounded-sm bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">PDF</span></Row>
        ))}
      </div>
    </Screen>
  );
}

/** The bar the Lume draws over the view it works in: its plan, and the controls of the view. */
export function WorkingBar() {
  return (
    <div className="glass flex items-center gap-1 rounded-full p-1 text-[13px]">
      <span className="flex h-8 items-center gap-1.5 rounded-full px-3"><LumeMark width={14} height={14} className="text-brand" aria-hidden="true" />Plano</span>
      <span className="grid size-8 place-items-center rounded-full text-muted-foreground"><Minimize2 className="size-3.5" /></span>
      <span className="grid size-8 place-items-center rounded-full text-muted-foreground"><X className="size-3.5" /></span>
    </div>
  );
}

/* ---- The rows' media. ---- */

/** A request, the table the Lume answered with and its sentence under it. */
export function ConversationMedia() {
  return (
    <div aria-hidden="true" className="relative flex w-full max-w-[460px] flex-col">
      <p className="self-end rounded-[18px] bg-foreground/35 px-4 py-2.5 text-[14px] text-white backdrop-blur-md">Quais são os próximos prazos deste caso?</p>
      <div className="glass mt-4 rounded-[20px] p-4">
        <p className="text-[14px]">Próximos prazos</p>
        <div className="mt-3 grid grid-cols-[1fr_1.4fr_.8fr] gap-x-4 gap-y-3 text-[12px] text-muted-foreground">
          <span>Caso</span><span>Tarefa</span><span>Data</span>
          {[0, 1, 2, 3].map((row) => [<Bar key={`a${row}`} className="w-4/5" />, <Bar key={`b${row}`} className={row % 2 ? "w-3/5" : "w-11/12"} />, <Bar key={`c${row}`} className="w-3/4" />])}
        </div>
      </div>
      <p className="glass -mt-3 ml-3 self-start rounded-[16px] px-4 py-2.5 text-[14px]">Os próximos prazos, por data.</p>
    </div>
  );
}

/** The plan the Lume follows beside the draft it writes. */
export function HandoffMedia() {
  const steps = [["Ler os arquivos do caso", "done"], ["Escrever no modelo do escritório", "done"], ["Conferir as citações", "running"]] as const;
  return (
    <div aria-hidden="true" className="relative w-full max-w-[520px]">
      <div className="ml-auto aspect-[4/3.4] w-[78%] shadow-(--shadow-float)"><DraftScreen /></div>
      <div className="glass absolute bottom-[8%] left-0 w-[58%] rounded-[18px] p-4">
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><LumeMark width={14} height={14} className="text-brand" />Plano</p>
        <ul className="mt-3 flex flex-col gap-2.5 text-[13px]">
          {steps.map(([step, state]) => (
            <li key={step} className={cn("flex items-center gap-2", state === "running" && "text-brand-ink")}>
              {state === "done" ? <Check className="size-3.5 shrink-0 text-muted-foreground" /> : <span className="grid size-3.5 shrink-0 place-items-center"><span className="size-2 rounded-full bg-brand" /></span>}
              {state === "running" ? `${step}…` : step}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** The Lume's suggestions for an open case or document, as buttons. */
export function SuggestionsMedia() {
  const suggestions = [
    { verb: "Resuma", rest: "este caso.", Icon: FileSearch },
    { verb: "Redija", rest: "uma petição para este caso.", Icon: FilePen },
    { verb: "Pesquise", rest: "jurisprudência para este caso.", Icon: Scale },
    { verb: "Confira", rest: "as citações deste documento.", Icon: Quote },
    { verb: "Revise", rest: "este documento.", Icon: FileText },
  ];
  return (
    <ul aria-hidden="true" className="flex w-full max-w-[400px] flex-col gap-3.5">
      {suggestions.map(({ verb, rest, Icon }, index) => (
        <li key={verb} className={cn("glass flex items-center gap-2.5 rounded-[18px] p-2.5 text-[14.5px]", index === suggestions.length - 1 && "opacity-45")}>
          <span className="rounded-[10px] bg-card px-2.5 py-1.5 shadow-[0_1px_2px_var(--border-strong)]">{verb}</span>
          <span className="min-w-0 truncate">{rest}</span>
          <Icon className="ml-auto mr-1.5 size-4 shrink-0 text-muted-foreground" />
        </li>
      ))}
    </ul>
  );
}

/** The approval card as the panel draws it while it waits. */
export function ApprovalMedia() {
  return (
    <div aria-hidden="true" className="glass w-full max-w-[360px] rounded-[20px] border-brand! p-5">
      <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><Mail className="size-3.5" />Enviar e-mail ao cliente</p>
      <div className="mt-4 flex flex-col gap-2"><Bar className="w-11/12" /><Bar className="w-4/5" /><Bar className="w-2/3" /></div>
      <p className="mt-5 text-[13px] text-muted-foreground">O Lume só faz isso com a sua confirmação.</p>
      <div className="mt-4 flex justify-end gap-2 text-[13px]">
        <span className="inline-flex h-9 items-center rounded-full border border-input bg-card px-4">Cancelar</span>
        <span className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-primary-foreground">Confirmar</span>
      </div>
    </div>
  );
}

/** The modules around a case, as tiles. */
export function ModulesMedia() {
  const modules = [
    { name: "Cofre", Icon: Layers },
    { name: "Pesquisa", Icon: Scale },
    { name: "Escritório", Icon: SquareCheck },
    { name: "Honorários", Icon: Wallet },
    { name: "Cálculos", Icon: Calculator },
    { name: "E-mails", Icon: Mail },
  ];
  return (
    <div aria-hidden="true" className="grid w-full max-w-[520px] grid-cols-2 gap-3 sm:grid-cols-3">
      {modules.map(({ name, Icon }) => (
        <div key={name} className="glass flex aspect-[5/4] flex-col gap-2.5 rounded-[18px] p-3.5">
          <span className="flex items-center gap-2 text-[13.5px]"><Icon className="size-4 text-muted-foreground" />{name}</span>
          <Bar className="mt-auto w-4/5" /><Bar className="w-1/2" />
        </div>
      ))}
    </div>
  );
}
