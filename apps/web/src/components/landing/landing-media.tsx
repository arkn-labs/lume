import type { ComponentType, ReactNode } from "react";
import { Building2, CalendarClock, Check, FileCheck2, FilePen, FileSearch, FileText, Files, Fingerprint, History, Layers, Lock, Mail, MousePointer, Quote, Scale, ShieldCheck, SquareCheck, Wallet, Calculator, X, Minimize2 } from "lucide-react";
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
      <p className="self-end rounded-[18px] bg-[#0D1B2E]/85 px-4 py-2.5 text-[14px] text-white backdrop-blur-md">Quais são os próximos prazos deste caso?</p>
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

/**
 * The dark platform banner right below the hero.
 */
export function PlatformOverviewSection() {
  return (
    <section id="plataforma" aria-label="Plataforma e conformidade" data-reveal className="scroll-mt-20 border-b border-[#0D1B2E]/10 bg-[#FAFCFE]">
      {/* Framed grid backdrop with the deep-ink platform card */}
      <div className="mx-auto max-w-[1320px] px-3 sm:px-6">
        <div className="border-x border-[#0D1B2E]/10 px-3 py-10 sm:px-8 sm:py-14 lg:px-12 lg:py-16">
          <div className="relative isolate grid items-center gap-10 overflow-hidden rounded-[28px] bg-[#0D1B2E] px-6 py-10 text-white shadow-(--shadow-float) sm:px-12 sm:py-14 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-8 lg:px-14 lg:py-16">
            {/* Subtle radial arc lines in the background, echoing the reference card */}
            <div aria-hidden="true" className="pointer-events-none absolute -top-24 -left-24 -z-10 size-[520px] rounded-full border border-white/10" />
            <div aria-hidden="true" className="pointer-events-none absolute -right-32 -bottom-40 -z-10 size-[600px] rounded-full border border-white/10" />

            <p className="text-[24px] leading-[1.22] font-normal tracking-[-0.025em] text-balance sm:text-[30px] lg:text-[34px]">
              <span className="font-medium text-[#6AA8F0]">O Lume</span> é a plataforma jurídica de ponta a ponta, nativa em Superinteligência, feita para advogados e escritórios. Isso significa peças jurídicas rápidas com conferência de fontes, acompanhamento de casos e gestão de clientes que entendem a sua rotina.
            </p>

            {/* Tilted document & citation-highlight graphic on the right */}
            <div aria-hidden="true" className="relative mx-auto flex h-[230px] w-full max-w-[420px] items-center justify-center select-none lg:mx-0 lg:ml-auto">
              {/* Floating highlighted pill with document icon and cursor */}
              <div className="absolute top-3 left-2 z-20 flex -rotate-12 items-center gap-2 sm:left-4">
                <span className="grid size-7 place-items-center rounded-md bg-white text-[#0D1B2E] shadow-md">
                  <FileText className="size-4 text-[#0D5093]" />
                </span>
                <span className="rounded-full bg-[#1764D2] px-3.5 py-1 text-[13px] font-medium text-white shadow-md">
                  Citações conferidas com a fonte
                </span>
                <span className=" -mt-5 -ml-2 flex items-center gap-0.5">
                  <MousePointer className="size-4 fill-white text-[#0D1B2E] drop-shadow" />
                  <span className="grid size-4 place-items-center rounded-full bg-[#2F84EA] text-[11px] font-bold text-white shadow">+</span>
                </span>
              </div>

              {/* Back sheet */}
              <div className="absolute right-16 -bottom-10 h-[170px] w-[220px] -rotate-15 rounded-[16px] border border-[#0D1B2E]/10 bg-white/90 p-4 text-[#0D1B2E] shadow-lg">
                <p className="text-[13px] font-medium">Resumo do caso</p>
                <div className="mt-3 flex flex-col gap-2">
                  <span className="block h-2 w-4/5 rounded-full bg-[#0D1B2E]/15" />
                  <span className="block h-2 w-2/3 rounded-full bg-[#0D1B2E]/10" />
                </div>
              </div>

              {/* Main tilted legal piece card */}
              <div className="relative z-10 mt-10 ml-auto w-[270px] -rotate-12 rounded-[18px] border border-[#0D1B2E]/10 bg-white p-4 text-[#0D1B2E] shadow-2xl sm:w-[295px]">
                <div className="flex items-center justify-between border-b border-[#0D1B2E]/10 pb-2.5">
                  <span className="text-[12px] font-medium text-[#0D1B2E]">Minuta e revisão de fontes</span>
                  <span className="rounded-full bg-[#E2EFFC] px-2 py-0.5 text-[10px] font-medium text-[#0D5093]">DOCX · PJe</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-md border border-[#0D1B2E]/12 px-2.5 py-1.5">
                    <span className="block text-[9.5px] text-[#0D1B2E]/55">Modelo do escritório</span>
                    <span className="mt-1 block h-1.5 w-3/4 rounded-full bg-[#0D1B2E]/20" />
                  </div>
                  <div className="rounded-md border border-[#0D1B2E]/12 px-2.5 py-1.5">
                    <span className="block text-[9.5px] text-[#0D1B2E]/55">Prazos e tarefas</span>
                    <span className="mt-1 block h-1.5 w-2/3 rounded-full bg-[#0D1B2E]/20" />
                  </div>
                </div>
                <div className="mt-2.5 rounded-lg border border-dashed border-[#0D5093]/35 bg-[#F6FAFE] px-3 py-2.5 text-center">
                  <span className="text-[10.5px] font-medium text-[#0D5093]">Jurisprudência e autos verificados</span>
                  <span className="mt-1 block h-1.5 mx-auto w-1/2 rounded-full bg-[#0D5093]/25" />
                </div>
                <div className="mt-2.5 flex items-center justify-between">
                  <span className="h-2 w-20 rounded-full bg-[#0D1B2E]/15" />
                  <span className="rounded-full bg-[#0D5093] px-2.5 py-1 text-[10px] font-medium text-white">Confirmar →</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const legacyBottlenecks = [
  { label: "Busca manual", Icon: FileSearch },
  { label: "Conferência de citações (+horas)", Icon: Quote },
  { label: "Formatação no Word", Icon: FilePen },
  { label: "Planilhas", Icon: CalendarClock },
];

/**
 * Full-bleed dark comparison section ("Nossa vantagem única") contrasting fragmented tools with Lume.
 */
export function UniqueAdvantageSection() {
  return (
    <section id="vantagem" aria-labelledby="vantagem-title" data-reveal className="scroll-mt-20 border-b border-[#0D1B2E]/10 bg-[#0D1B2E] text-white">
      <div className="mx-auto max-w-[1320px] px-3 sm:px-6">
        <div className="border-x border-white/10 px-4 py-16 sm:px-8 sm:py-20 lg:px-12 lg:py-24">
          <h2 id="vantagem-title" className="text-center text-[34px] leading-[1.06] font-medium tracking-[-0.035em] text-balance text-white sm:text-[46px] lg:text-[52px]">
            Nossa vantagem única
          </h2>

          <div className="mt-12 grid gap-6 lg:grid-cols-2 lg:gap-8">
            {/* Left card: Traditional fragmented workflow */}
            <div className="flex flex-col overflow-hidden rounded-[24px] bg-white text-[#0D1B2E] shadow-(--shadow-float)">
              {/* Top visual */}
              <div aria-hidden="true" className="relative flex h-[250px] flex-col justify-between overflow-hidden rounded-b-[20px] border-b border-[#0D1B2E]/8 bg-[#F8FAFC] pt-8 select-none sm:h-[270px]">
                {/* Connected red/rose bottleneck pills */}
                <div className="relative flex items-center justify-center gap-0 overflow-hidden px-2">
                  <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-[#F43F5E]/40" />
                  <div className="relative z-10 flex shrink-0 items-center gap-3">
                    {legacyBottlenecks.map(({ label, Icon }) => (
                      <span
                        key={label}
                        className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#F43F5E]/55 bg-[#FFE4E8] px-3.5 py-2 text-[13px] font-medium whitespace-nowrap text-[#E11D48] shadow-xs"
                      >
                        <Icon className="size-3.5 shrink-0" />
                        <span>{label}</span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Stacked greyed document sheets at the bottom */}
                <div className="relative mx-auto mt-6 h-[130px] w-[290px] sm:w-[330px]">
                  <div className="absolute inset-x-2 -top-2 h-full -rotate-3 rounded-t-[14px] border border-[#0D1B2E]/10 bg-white/80 shadow-xs" />
                  <div className="relative flex h-full flex-col gap-2.5 rounded-t-[14px] border border-[#0D1B2E]/12 bg-white p-5 shadow-md">
                    <p className="text-[14px] font-medium text-[#0D1B2E]/45">Minuta e Autos do Processo</p>
                    <div className="grid grid-cols-[2fr_1fr] gap-2">
                      <span className="h-4 rounded-xs bg-[#0D1B2E]/10" />
                      <span className="h-4 rounded-xs bg-[#0D1B2E]/10" />
                    </div>
                    <div className="grid grid-cols-[1.2fr_2fr] gap-2">
                      <span className="h-4 rounded-xs bg-[#0D1B2E]/10" />
                      <span className="h-4 rounded-xs bg-[#0D1B2E]/10" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom copy */}
              <div className="flex flex-1 flex-col gap-2.5 p-6 sm:p-8">
                <h3 className="text-[20px] leading-snug font-medium tracking-[-0.02em] text-[#0D1B2E]">
                  Rotina jurídica fragmentada
                </h3>
                <p className="text-[14.5px] leading-relaxed text-[#0D1B2E]/70">
                  A rotina tradicional: documentos espalhados em pastas, pesquisa em outra aba, IA genérica sem contexto dos autos, formatação manual no Word e prazos controlados em planilhas separadas. Horas perdidas alternando entre telas e conferindo fontes na mão.
                </p>
              </div>
            </div>

            {/* Right card: Lume unified platform */}
            <div className="flex flex-col overflow-hidden rounded-[24px] bg-white text-[#0D1B2E] shadow-(--shadow-float)">
              {/* Top visual: funnel stream through the Lume mark */}
              <div aria-hidden="true" className="relative isolate flex h-[250px] items-center justify-center overflow-hidden rounded-b-[20px] bg-[#131C31] px-4 select-none sm:h-[270px]">
                {/* Glowing horizon stream band */}
                <div
                  className="absolute inset-0 -z-10"
                  style={{
                    background: "linear-gradient(90deg, #3B82F6 0%, #93C5FD 35%, #E0F2FE 50%, #60A5FA 72%, #F59E0B 100%)",
                  }}
                />
                {/* Top and bottom dark curved masks forming the hourglass channel */}
                <div className="
                  pointer-events-none absolute -top-[120px] left-1/2 -z-10 h-[195px] w-[130%] -translate-x-1/2 rounded-[100%] bg-[#131C31]
                  shadow-[0_8px_24px_rgba(19,28,49,0.55)]
                " />
                <div className="
                  pointer-events-none absolute -bottom-[120px] left-1/2 -z-10 h-[195px] w-[130%] -translate-x-1/2 rounded-[100%] bg-[#131C31]
                  shadow-[0_-8px_24px_rgba(19,28,49,0.55)]
                " />

                {/* Left incoming case inputs */}
                <div className="relative flex flex-1 items-center justify-start gap-2 sm:gap-3">
                  <span className="-mt-8 grid size-11 place-items-center rounded-full bg-white text-[#0D5093] shadow-md">
                    <Layers className="size-5" />
                  </span>
                  <span className="mt-10 -ml-3 grid size-11 place-items-center rounded-full bg-white text-[#0D1B2E] shadow-md">
                    <Scale className="size-5" />
                  </span>
                  <span className="-mt-10 grid size-12 place-items-center rounded-full bg-white text-[#0D5093] shadow-md">
                    <FileSearch className="size-5" />
                  </span>
                  <span className="mt-6 -ml-2 rounded-full bg-white px-3 py-1.5 text-[11px] font-medium text-[#0D1B2E] shadow-md">
                    Autos · PDF
                  </span>
                </div>

                {/* Center Lume emblem with halo */}
                <div className="relative z-20 mx-2 grid size-24 shrink-0 place-items-center rounded-full bg-white/25 p-2.5 backdrop-blur-xs sm:size-28">
                  <div className="grid size-full place-items-center rounded-full bg-white text-[#0D5093] shadow-xl">
                    <LumeMark width={42} height={42} />
                  </div>
                </div>

                {/* Right verified deliverables with check badges */}
                <div className="relative flex flex-1 items-center justify-end gap-2.5 sm:gap-3.5">
                  <div className="relative -mt-6 grid size-11 rotate-6 place-items-center rounded-[14px] border border-[#0D5093]/20 bg-white text-[#0D1B2E] shadow-lg">
                    <FileText className="size-5 text-[#0D5093]" />
                    <span className="absolute -top-1.5 -right-1.5 grid size-4 place-items-center rounded-full bg-[#1764D2] text-white shadow-xs">
                      <Check className="size-2.5 stroke-[2.5]" />
                    </span>
                  </div>
                  <div className="relative mt-8 grid size-12 -rotate-12 place-items-center rounded-[14px] border border-[#0D5093]/20 bg-white text-[#0D1B2E] shadow-lg">
                    <Quote className="size-5 text-[#0D5093]" />
                    <span className="absolute -bottom-1.5 -left-1.5 grid size-4 place-items-center rounded-full bg-[#1764D2] text-white shadow-xs">
                      <Check className="size-2.5 stroke-[2.5]" />
                    </span>
                  </div>
                  <div className="relative -mt-2 hidden size-12 rotate-12 place-items-center rounded-[14px] border border-[#0D5093]/20 bg-white text-[#0D1B2E] shadow-lg sm:grid">
                    <ShieldCheck className="size-5 text-[#0D5093]" />
                    <span className="absolute -right-1 -bottom-1.5 grid size-4 place-items-center rounded-full bg-[#1764D2] text-white shadow-xs">
                      <Check className="size-2.5 stroke-[2.5]" />
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom copy */}
              <div className="flex flex-1 flex-col gap-2.5 p-6 sm:p-8">
                <h3 className="text-[20px] leading-snug font-medium tracking-[-0.02em] text-[#0D1B2E]">
                  Lume
                </h3>
                <p className="text-[14.5px] leading-relaxed text-[#0D1B2E]/70">
                  O Lume é a plataforma jurídica nativa em Superinteligência feita para advogados e escritórios. Mais rápido, preciso e seguro porque <strong className="font-semibold text-[#0D1B2E]">tudo parte do mesmo caso</strong>. Ao reunir leitura de autos, pesquisa, redação no modelo da banca, conferência de fontes e gestão num só lugar, você ganha horas em cada peça sem abrir mão da decisão final.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

type MainModuleCard = {
  badge: string;
  title: string;
  description: string;
  href: string;
  Illustration: () => ReactNode;
};

const mainModules: MainModuleCard[] = [
  {
    badge: "Pronto para usar",
    title: "Cofre de Casos e Documentos",
    description: "Reúna páginas, arquivos, pastas públicas ou restritas e participantes de cada caso num só espaço organizado.",
    href: "#modulos",
    Illustration: () => (
      <svg viewBox="0 0 180 96" fill="none" className="h-22 w-44 text-[#0D1B2E]" aria-hidden="true">
        <rect x="34" y="18" width="112" height="64" rx="8" className="fill-[#E2EFFC] stroke-[#0D1B2E]" strokeWidth="1.6" />
        <path d="M34 32h112" className="stroke-[#0D1B2E]/35" strokeWidth="1.4" />
        <rect x="46" y="10" width="38" height="12" rx="4" className="fill-white stroke-[#0D1B2E]" strokeWidth="1.5" />
        <rect x="48" y="42" width="48" height="28" rx="4" className="fill-white stroke-[#0D1B2E]" strokeWidth="1.4" />
        <path d="M55 51h26M55 58h18" className="stroke-[#0D5093]" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="122" cy="56" r="12" className="fill-[#0D5093]/15 stroke-[#0D1B2E]" strokeWidth="1.5" />
        <path d="M122 51v10M117 56h10" className="stroke-[#0D1B2E]" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    badge: "Com revisão",
    title: "Minutas no Modelo Word (DOCX)",
    description: "Elabore peças jurídicas aplicando automaticamente a fonte, o tamanho, as margens e o espaçamento da sua banca.",
    href: "#deixe-com-o-lume",
    Illustration: () => (
      <svg viewBox="0 0 180 96" fill="none" className="h-22 w-44 text-[#0D1B2E]" aria-hidden="true">
        <rect x="48" y="10" width="68" height="76" rx="6" className="fill-white stroke-[#0D1B2E]" strokeWidth="1.6" />
        <path d="M60 26h44M60 36h36M60 46h42M60 56h28" className="stroke-[#0D1B2E]/65" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M56 42v18" className="stroke-[#1764D2]" strokeWidth="2.5" strokeLinecap="round" />
        <path d="m104 58 26-26 9 9-26 26-12 3 3-12Z" className="fill-[#E2EFFC] stroke-[#0D1B2E]" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    badge: "Automático",
    title: "Conferência de Citações e Fontes",
    description: "Compare cada citação da minuta com a fonte original e revise alertas antes de protocolar a peça no tribunal.",
    href: "#deixe-com-o-lume",
    Illustration: () => (
      <svg viewBox="0 0 180 96" fill="none" className="h-22 w-44 text-[#0D1B2E]" aria-hidden="true">
        <rect x="30" y="20" width="88" height="56" rx="7" className="fill-white stroke-[#0D1B2E]" strokeWidth="1.6" />
        <path d="M44 36h46M44 48h56M44 60h34" className="stroke-[#0D1B2E]/60" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="122" cy="48" r="20" className="fill-[#E2EFFC] stroke-[#0D1B2E]" strokeWidth="1.7" />
        <path d="m114 48 5 5 11-11" className="stroke-[#0D5093]" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="m136 62 14 14" className="stroke-[#0D1B2E]" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    badge: "Integrado",
    title: "Pesquisa de Jurisprudência e Marcas",
    description: "Consulte decisões de tribunais com ementa e inteiro teor e pesquise marcas na base oficial da WIPO.",
    href: "#modulos",
    Illustration: () => (
      <svg viewBox="0 0 180 96" fill="none" className="h-22 w-44 text-[#0D1B2E]" aria-hidden="true">
        <path d="M90 16v64M66 80h48" className="stroke-[#0D1B2E]" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M52 28h76" className="stroke-[#0D1B2E]" strokeWidth="1.8" strokeLinecap="round" />
        <path d="m56 28-12 24h24L56 28ZM124 28l-12 24h24l-12-24Z" className="fill-[#E2EFFC] stroke-[#0D1B2E]" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M42 52a14 7 0 0 0 28 0H42ZM110 52a14 7 0 0 0 28 0h-28Z" className="fill-[#0D5093]/25 stroke-[#0D1B2E]" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    badge: "Sincronizado",
    title: "Tarefas, Prazos e Agenda",
    description: "Controle prazos processuais, tarefas pessoais ou de casos compartilhados e reuniões integradas ao calendário.",
    href: "#dia-a-dia",
    Illustration: () => (
      <svg viewBox="0 0 180 96" fill="none" className="h-22 w-44 text-[#0D1B2E]" aria-hidden="true">
        <rect x="42" y="18" width="96" height="64" rx="8" className="fill-white stroke-[#0D1B2E]" strokeWidth="1.6" />
        <path d="M42 34h96M64 12v12M116 12v12" className="stroke-[#0D1B2E]" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="56" y="44" width="16" height="12" rx="2.5" className="fill-[#E2EFFC] stroke-[#0D1B2E]" strokeWidth="1.3" />
        <rect x="82" y="44" width="16" height="12" rx="2.5" className="fill-[#1764D2] stroke-[#0D1B2E]" strokeWidth="1.3" />
        <rect x="108" y="44" width="16" height="12" rx="2.5" className="fill-[#E2EFFC] stroke-[#0D1B2E]" strokeWidth="1.3" />
        <rect x="56" y="62" width="16" height="10" rx="2.5" className="fill-white stroke-[#0D1B2E]/50" strokeWidth="1.2" />
        <rect x="82" y="62" width="16" height="10" rx="2.5" className="fill-white stroke-[#0D1B2E]/50" strokeWidth="1.2" />
      </svg>
    ),
  },
  {
    badge: "No seu controle",
    title: "Honorários, Parcelas e Propostas",
    description: "Monte propostas pelas tabelas da OAB, divida honorários em parcelas e registre cada recebimento com histórico.",
    href: "#modulos",
    Illustration: () => (
      <svg viewBox="0 0 180 96" fill="none" className="h-22 w-44 text-[#0D1B2E]" aria-hidden="true">
        <ellipse cx="58" cy="48" rx="18" ry="22" transform="rotate(-18 58 48)" className="fill-[#E2EFFC] stroke-[#0D1B2E]" strokeWidth="1.6" />
        <ellipse cx="92" cy="48" rx="18" ry="22" transform="rotate(-18 92 48)" className="fill-white stroke-[#0D1B2E]" strokeWidth="1.6" />
        <ellipse cx="126" cy="48" rx="18" ry="22" transform="rotate(-18 126 48)" className="fill-[#0D5093]/20 stroke-[#0D1B2E]" strokeWidth="1.6" />
        <path d="M54 48h8M88 48h8M122 48h8" className="stroke-[#0D5093]" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    badge: "Acesso seguro",
    title: "Portal do Cliente e gov.br",
    description: "Compartilhe somente os documentos e cobranças que escolher publicar e oriente a assinatura manual pelo gov.br.",
    href: "#nada-sai-sem-voce",
    Illustration: () => (
      <svg viewBox="0 0 180 96" fill="none" className="h-22 w-44 text-[#0D1B2E]" aria-hidden="true">
        <rect x="38" y="18" width="104" height="60" rx="8" className="fill-white stroke-[#0D1B2E]" strokeWidth="1.6" />
        <circle cx="68" cy="44" r="10" className="fill-[#E2EFFC] stroke-[#0D1B2E]" strokeWidth="1.5" />
        <path d="M54 64c3-7 9-10 14-10s11 3 14 10" className="stroke-[#0D1B2E]" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M96 38h32M96 48h24M96 58h28" className="stroke-[#0D5093]" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    badge: "Para protocolo",
    title: "Preparo de Anexos para o PJe",
    description: "Transforme PDFs escaneados e documentos citados na petição em anexos separados e prontos para protocolo.",
    href: "#deixe-com-o-lume",
    Illustration: () => (
      <svg viewBox="0 0 180 96" fill="none" className="h-22 w-44 text-[#0D1B2E]" aria-hidden="true">
        <rect x="34" y="24" width="38" height="48" rx="5" transform="rotate(-8 34 24)" className="fill-[#E2EFFC] stroke-[#0D1B2E]" strokeWidth="1.5" />
        <rect x="71" y="18" width="38" height="48" rx="5" className="fill-white stroke-[#0D1B2E]" strokeWidth="1.6" />
        <rect x="108" y="22" width="38" height="48" rx="5" transform="rotate(8 108 22)" className="fill-[#E2EFFC] stroke-[#0D1B2E]" strokeWidth="1.5" />
        <path d="M80 34h20M80 42h14M80 50h18" className="stroke-[#0D5093]" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
];

/**
 * 3x3 grid section ("Explore nossos módulos principais") with 8 module cards and a 9th stacked specialized card.
 */
export function ExploreModulesSection() {
  return (
    <section id="explorar-modulos" aria-labelledby="explorar-modulos-title" data-reveal className="scroll-mt-20 border-b border-[#0D1B2E]/10 bg-[#FAFCFE]">
      {/* Header block inside the grid lines */}
      <div className="border-b border-[#0D1B2E]/10">
        <div className="mx-auto max-w-[1320px] px-3 sm:px-6">
          <div className="border-x border-[#0D1B2E]/10 px-4 pt-16 pb-10 sm:px-10 sm:pt-20 sm:pb-12">
            <h2 id="explorar-modulos-title" className="text-[34px] leading-[1.06] font-medium tracking-[-0.035em] text-balance text-[#0D1B2E] sm:text-[46px] lg:text-[52px]">
              Explore nossos módulos principais
            </h2>
            <p className="mt-3 max-w-[700px] text-[17px] leading-relaxed text-[#0D1B2E]/65 sm:text-[18px]">
              Não contrate sistemas pesados demais para hoje nem limitados demais para amanhã. Ative os módulos conforme o seu escritório cresce.
            </p>
          </div>
        </div>
      </div>

      {/* 3x3 Grid */}
      <div className="mx-auto max-w-[1320px] px-3 sm:px-6">
        <div className="border-x border-[#0D1B2E]/10 px-4 py-10 sm:px-8 sm:py-14">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {mainModules.map(({ badge, title, description, href, Illustration }) => (
              <div
                key={title}
                className="flex flex-col rounded-[24px] border border-[#0D1B2E]/10 bg-white p-2 shadow-xs transition-shadow hover:shadow-(--shadow-float)"
              >
                {/* Top illustration box with pill badge */}
                <div className="relative flex h-[132px] items-center justify-center overflow-hidden rounded-t-[18px] border-b border-[#0D1B2E]/8 bg-[#F8FAFC] px-4 pt-4">
                  <span className="absolute top-3 left-3 rounded-full bg-linear-to-r from-[#1764D2] to-[#2F84EA] px-2.5 py-0.5 text-[11px] font-medium text-white shadow-2xs">
                    {badge}
                  </span>
                  <Illustration />
                </div>

                {/* Middle text */}
                <div className="flex flex-1 flex-col gap-2 px-4 py-5">
                  <h3 className="text-[19px] leading-snug font-medium tracking-[-0.02em] text-[#0D1B2E]">
                    {title}
                  </h3>
                  <p className="text-[13.5px] leading-relaxed text-[#0D1B2E]/65">
                    {description}
                  </p>
                </div>

                {/* Bottom button */}
                <div className="border-t border-[#0D1B2E]/8 p-2">
                  <a
                    href={href}
                    className="flex h-10 w-full items-center justify-center rounded-[12px] border border-[#0D1B2E]/12 bg-white px-4 text-[13.5px] font-medium text-[#0D1B2E] shadow-2xs transition-colors outline-none hover:bg-[#F3F6FA] focus-visible:ring-2 focus-visible:ring-ring max-md:h-11"
                  >
                    Saiba mais
                  </a>
                </div>
              </div>
            ))}

            {/* 9th Card: Stacked specialized modules card */}
            <div className="flex flex-col justify-between rounded-[24px] border border-[#0D1B2E]/10 bg-[#F3F6FA] p-4 shadow-xs sm:col-span-2 lg:col-span-1">
              <div className="relative mx-auto my-auto flex w-full max-w-[340px] flex-col items-center pt-4 pb-6">
                {/* Bottom stacked deck layers */}
                <div aria-hidden="true" className="absolute bottom-2 h-24 w-[84%] rounded-[18px] border border-[#0D1B2E]/8 bg-white/60 shadow-xs" />
                <div aria-hidden="true" className="absolute bottom-4 h-28 w-[92%] rounded-[18px] border border-[#0D1B2E]/10 bg-white/85 shadow-sm" />

                {/* Front card */}
                <div className="relative z-10 w-full rounded-[20px] border border-[#0D1B2E]/10 bg-white p-5 shadow-md">
                  <span className="inline-block rounded-full bg-[#EFF3F8] px-2.5 py-0.5 text-[11px] font-medium text-[#0D1B2E]/70">
                    Integrações e auditoria
                  </span>
                  <h3 className="mt-3 text-[19px] leading-snug font-medium tracking-[-0.02em] text-[#0D1B2E]">
                    Cálculos, E-mails e Trilha de Auditoria
                  </h3>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-[#0D1B2E]/65">
                    Memória de cálculo detalhada, caixa do Gmail conectada ao caso, WhatsApp Business e registros imutáveis de cada acesso.
                  </p>
                </div>
              </div>

              <div className="pb-2 text-center">
                <a
                  href="#seguranca"
                  className="inline-flex min-h-9 items-center justify-center px-3 text-[13.5px] font-medium text-[#1764D2] underline underline-offset-4 transition-colors outline-none hover:text-[#0D5093] focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
                >
                  Ver recursos especializados
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
