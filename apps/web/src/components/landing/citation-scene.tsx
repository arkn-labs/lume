"use client";

import { useState } from "react";
import { CheckCircleIcon, FileTextIcon, FolderIcon, WarningCircleIcon } from "@/components/ui/icons";
import { appMono } from "@/components/landing/fonts";
import { colorShift, focusRing } from "@/components/landing/public-frame";
import { cn } from "@/lib/utils";

type CitationId = "cpc" | "sumula" | "resp" | "cc";
type CitationTone = "success" | "warning" | "danger";

type DemoCitation = {
  id: CitationId;
  quote: string;
  label: string;
  tone: CitationTone;
  source: string;
  note: string;
};

/**
 * Fictional draft used strictly as a visual demonstration of Justisia's citation check
 * ("Demonstração com dados fictícios"), matching the Silva case shown across the landing.
 */
const DEMO_CITATIONS: readonly DemoCitation[] = [
  {
    id: "resp",
    quote: "REsp 9.999.999/SP",
    label: "Fonte não encontrada",
    tone: "warning",
    source: "Sem correspondência nas fontes consultadas",
    note: "Número não localizado na base do tribunal nem nos autos. Revise ou remova antes do protocolo.",
  },
  {
    id: "cc",
    quote: "art. 206, § 1º, do Código Civil",
    label: "A fonte diz o contrário",
    tone: "danger",
    source: "planalto.gov.br · Lei 10.406/2002",
    note: "O dispositivo prevê prazo prescricional de um ano para hipóteses específicas, não de cinco anos.",
  },
  {
    id: "sumula",
    quote: "Súmula 543 do STJ",
    label: "A fonte sustenta só em parte",
    tone: "warning",
    source: "stj.jus.br · Súmula 543",
    note: "Trata de devolução de parcelas na resolução contratual, não diretamente de vícios construtivos.",
  },
  {
    id: "cpc",
    quote: "arts. 350 e 351 do CPC",
    label: "Confere com a fonte consultada",
    tone: "success",
    source: "planalto.gov.br · Lei 13.105/2015",
    note: "Prevê o prazo de 15 dias úteis para manifestação do autor sobre a contestação.",
  },
];

const BY_ID: Record<CitationId, DemoCitation> = {
  cpc: DEMO_CITATIONS[3],
  sumula: DEMO_CITATIONS[2],
  resp: DEMO_CITATIONS[0],
  cc: DEMO_CITATIONS[1],
};

const SUMMARY_COUNTS = [
  { label: "1 confere", tone: "success" as const, bar: "bg-success", text: "text-success-ink" },
  { label: "1 em parte", tone: "warning" as const, bar: "bg-warning", text: "text-warning-ink" },
  { label: "1 sem fonte", tone: "warning" as const, bar: "bg-warning", text: "text-warning-ink" },
  { label: "1 contradiz", tone: "danger" as const, bar: "bg-destructive", text: "text-destructive" },
];

const MECHANIC_FACTS = [
  {
    label: "Conferência na fonte",
    value: "Normas e julgados são comparados ao texto original antes de você exportar a peça.",
  },
  {
    label: "Quatro marcações claras",
    value: "Confere em verde, em parte ou sem fonte em âmbar, e contradição em vermelho no próprio texto.",
  },
  {
    label: "Modelo Word do escritório",
    value: "A minuta sai em DOCX ou PDF com a fonte, as margens e o espaçamento do seu papel timbrado.",
  },
  {
    label: "Revisão no seu controle",
    value: "Nada vai ao protocolo nem ao cliente sem a sua leitura e confirmação explícita.",
  },
];

const officeGround = {
  background: "var(--office-sky)",
  ["--font-geist-mono" as string]: appMono.style.fontFamily,
};

function markClass(tone: CitationTone, active: boolean) {
  if (tone === "success") {
    return cn(
      "shadow-[inset_0_-2px_0_var(--success)]",
      active && "bg-success/15",
    );
  }
  if (tone === "danger") {
    return cn(
      "shadow-[inset_0_-2px_0_var(--destructive)]",
      active ? "bg-destructive/22" : "bg-destructive/10",
    );
  }
  return cn(
    "shadow-[inset_0_-2px_0_var(--warning)]",
    active ? "bg-warning/25" : "bg-warning/12",
  );
}

function toneText(tone: CitationTone) {
  return tone === "success" ? "text-success-ink" : tone === "danger" ? "text-destructive" : "text-warning-ink";
}

function CitationMark({
  id,
  selected,
  onSelect,
}: {
  id: CitationId;
  selected: CitationId;
  onSelect: (id: CitationId) => void;
}) {
  const item = BY_ID[id];
  const active = selected === id;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onSelect(id)}
      className={cn(
        "inline cursor-pointer rounded-[3px] px-0.5 text-left font-serif text-inherit",
        markClass(item.tone, active),
        colorShift,
        focusRing,
      )}
    >
      {item.quote}
    </button>
  );
}

/**
 * Interactive proof of the hero's promise: a fictional draft in the office's Word format
 * beside Justisia's citation review column, with every status drawn as in the real editor.
 */
export function LandingCitationProof() {
  const [selected, setSelected] = useState<CitationId>("resp");

  return (
    <section id="citacoes" aria-labelledby="citacoes-title" className="scroll-mt-24 px-5 pt-24 pb-12 sm:px-8 lg:pt-32 lg:pb-16">
      <div className="mx-auto max-w-[1240px]">
        <div className="max-w-[64ch]">
          <h2 id="citacoes-title" className="text-[40px] leading-[1.05] tracking-[-0.03em] text-balance sm:text-[52px] lg:text-[64px]">
            Cada citação marcada antes do protocolo
          </h2>
          <p className="mt-5 text-[17px] leading-relaxed text-pretty text-muted-foreground lg:text-[18px]">
            Em vez de entregar um texto pronto para você conferir julgado por julgado na mão, a Justisia compara cada referência com a fonte e aponta no texto o que confere, o que sustenta em parte, o que não tem fonte e o que contradiz.
          </p>
        </div>

        <div className="mt-12 rounded-4xl p-3 sm:p-5 lg:mt-16" style={officeGround}>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-4">
            {/* Document sheet: Lora serif, matching the office editor and Word template preview. */}
            <div className="flex min-w-0 flex-col rounded-xl bg-card p-6 shadow-(--shadow-sheet) sm:p-8 lg:p-10">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4 text-[13px] text-muted-foreground">
                <span className="flex min-w-0 items-center gap-1.5">
                  <FolderIcon className="size-3.5 shrink-0" />
                  <span className="truncate">Silva vs. Construtora Horizonte</span>
                  <span aria-hidden="true" className="text-subtle-foreground">/</span>
                  <span className="truncate font-medium text-foreground">Réplica à contestação.docx</span>
                </span>
                <span className="flex items-center gap-1.5 text-[12.5px] text-brand-ink">
                  <FileTextIcon className="size-3.5 shrink-0" />
                  Modelo Escritório Montenegro
                </span>
              </div>

              <div className="mt-6 font-serif text-foreground">
                <p className="text-[11px] leading-relaxed tracking-[0.06em] text-muted-foreground uppercase">
                  Excelentíssimo(a) Senhor(a) Doutor(a) Juiz(a) de Direito da 3ª Vara Cível
                </p>
                <p className="mt-1.5 font-mono text-[12px] text-muted-foreground tabular-nums">
                  Processo nº 1012345-67.2026.8.26.0100
                </p>

                <h3 className="mt-5 text-[22px] leading-snug font-normal tracking-[-0.015em] sm:text-[25px]">
                  Réplica à contestação
                </h3>

                <div className="mt-4 space-y-4 text-[15px] leading-[1.7] text-pretty sm:text-[15.5px]">
                  <p>
                    <strong className="font-medium">1. Da tempestividade.</strong> A contestação foi juntada em 18/09/2026. Observado o prazo de 15 dias úteis dos{" "}
                    <CitationMark id="cpc" selected={selected} onSelect={setSelected} />
                    , esta réplica é tempestiva.
                  </p>
                  <p>
                    <strong className="font-medium">2. Dos vícios construtivos.</strong> O laudo técnico constatou infiltrações no imóvel entregue pela ré, aplicando-se o entendimento da{" "}
                    <CitationMark id="sumula" selected={selected} onSelect={setSelected} />
                    {" "}e do precedente{" "}
                    <CitationMark id="resp" selected={selected} onSelect={setSelected} />
                    .
                  </p>
                  <p>
                    <strong className="font-medium">3. Da prescrição.</strong> Não procede a preliminar de prescrição, pois o prazo quinquenal decorre do{" "}
                    <CitationMark id="cc" selected={selected} onSelect={setSelected} />
                    .
                  </p>
                </div>
              </div>

              <p className="mt-6 border-t border-border pt-4 text-[13px] text-muted-foreground">
                Toque ou clique em uma citação marcada para ver o parecer da conferência ao lado. As marcações não entram no arquivo Word exportado.
              </p>
            </div>

            {/* Review column: mirrors `document/checked-citations.tsx` and `citation-summary.tsx`. */}
            <div className="flex min-w-0 flex-col rounded-xl bg-card p-5 shadow-(--shadow-sheet) sm:p-6">
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-serif text-[19px] leading-snug font-normal tracking-[-0.015em]">Citações</h3>
                  <span className="text-[12.5px] text-muted-foreground tabular-nums">4 conferidas</span>
                </div>
                <div
                  role="img"
                  aria-label="1 confere, 1 em parte, 1 sem fonte e 1 contradiz"
                  className="mt-2.5 flex h-2 w-full gap-[3px]"
                >
                  {SUMMARY_COUNTS.map((item) => (
                    <span key={item.label} className={cn("min-w-2 flex-1 rounded-full", item.bar)} />
                  ))}
                </div>
                <p className="mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1 text-[13px]">
                  {SUMMARY_COUNTS.map((item) => (
                    <span key={item.label} className={cn("font-medium", item.text)}>
                      {item.label}
                    </span>
                  ))}
                </p>
              </div>

              <div className="mt-5 flex flex-1 flex-col gap-2.5" role="group" aria-label="Lista de citações conferidas">
                {DEMO_CITATIONS.map((item) => {
                  const active = selected === item.id;
                  const Icon = item.tone === "success" ? CheckCircleIcon : WarningCircleIcon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelected(item.id)}
                      className={cn(
                        "flex w-full cursor-pointer flex-col gap-1.5 rounded-lg bg-canvas p-3.5 text-left",
                        active && "ring-1 ring-inset ring-border-strong bg-muted/85",
                        colorShift,
                        focusRing,
                      )}
                    >
                      <span className={cn("flex items-center gap-1.5 text-[13px] font-medium", toneText(item.tone))}>
                        <Icon className="size-4 shrink-0" />
                        {item.label}
                      </span>
                      <span className="font-serif text-[15px] leading-snug text-foreground">{item.quote}</span>
                      <span className="text-[12.5px] text-muted-foreground">{item.source}</span>
                      {active && (
                        <span className="mt-0.5 text-[13.5px] leading-relaxed text-foreground/85 text-pretty">
                          {item.note}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <p className="mt-4 text-right text-[13px] text-muted-foreground">Demonstração com dados fictícios</p>

        <dl className="mt-10 grid border-t border-line sm:grid-cols-2 sm:gap-x-10 lg:mt-12 lg:grid-cols-4">
          {MECHANIC_FACTS.map(({ label, value }) => (
            <div key={label} className="border-b border-line py-5 lg:border-b-0">
              <dt className="text-[13.5px] text-muted-foreground">{label}</dt>
              <dd className="mt-1.5 max-w-[34ch] text-[16px] leading-snug text-pretty">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
