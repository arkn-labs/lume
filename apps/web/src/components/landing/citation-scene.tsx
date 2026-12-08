"use client";

import { Fragment, useRef, useState } from "react";
import { CheckCircleIcon, FolderIcon, WarningCircleIcon } from "@/components/ui/icons";
import { appMono } from "@/components/landing/fonts";
import { useScene } from "@/components/landing/atelier/motion";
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

const officeGround = { ["--font-geist-mono" as string]: appMono.style.fontFamily };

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

function toneBar(tone: CitationTone) {
  return tone === "success" ? "bg-success" : tone === "danger" ? "bg-destructive" : "bg-warning";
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

const INTRO = "Em vez de entregar um texto pronto para você conferir julgado por julgado na mão, a Justisia compara cada referência com a fonte e aponta no texto o que confere, o que sustenta em parte, o que não tem fonte e o que contradiz.";

/**
 * The bank of painted clouds that rises over the hero and carries the section's heading; the
 * paragraph lights word by word as the page scrolls through it. Under reduced motion it is a plain
 * block with the whole paragraph.
 */
function CloudIntro() {
  const scene = useRef<HTMLDivElement>(null);
  const motion = useScene(scene, ({ gsap }, root) => {
    gsap.set("[data-word]", { opacity: 0.16 });
    const timeline = gsap.timeline({ defaults: { ease: "none" } })
      .fromTo("[data-clouds]", { yPercent: 6, scale: 1.12 }, { yPercent: -4, scale: 1, duration: 1 }, 0)
      .fromTo("[data-intro-title]", { y: 60 }, { y: -30, duration: 1 }, 0)
      .to("[data-word]", { opacity: 1, duration: 0.05, stagger: { amount: 0.55 } }, 0.22);
    gsap.timeline({ scrollTrigger: { trigger: root, start: "top top", end: "bottom bottom", scrub: 0.6 } }).add(timeline);
  });

  return (
    <div ref={scene} className={cn("relative z-10 -mt-[16vh]", motion ? "h-[230dvh]" : "")}>
      <div className={cn("jx-clouds relative overflow-hidden", motion ? "sticky top-0 h-dvh" : "pt-[30vh] pb-28")}>
        <div data-clouds className="absolute inset-0 will-change-transform">
          {/* eslint-disable-next-line @next/next/no-img-element -- a full-bleed painting */}
          <img src="/landing/nuvens-2560.webp" srcSet="/landing/nuvens-1280.webp 1280w, /landing/nuvens-2560.webp 2560w" sizes="100vw" alt=""
            loading="lazy" decoding="async" className="jx-cover jx-sway" />
        </div>
        <div className="absolute inset-0 bg-[rgb(244_244_240/0.36)]" />
        <div className={cn("relative flex flex-col justify-center gap-10 px-[var(--jx-gutter)] text-[var(--jx-paper-ink)]", motion && "h-full pt-16")}>
          <h2 id="citacoes-title" data-intro-title className="jx-display max-w-[16ch] text-[clamp(42px,7.4vw,132px)]">
            Cada citação marcada antes do protocolo
          </h2>
          <p className="max-w-[40ch] self-end font-serif text-[clamp(21px,2.4vw,38px)] leading-[1.24] tracking-[-0.012em] text-pretty lg:mr-[8.333%]">
            {INTRO.split(" ").map((word, index) => (
              <Fragment key={index}>{index > 0 && " "}<span data-word>{word}</span></Fragment>
            ))}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Interactive proof of the hero's promise: the clouds carry the heading in, then a fictional draft in
 * the office's Word format lies on paper beside Justisia's citation review column, with every status
 * drawn as in the real editor.
 */
export function LandingCitationProof() {
  const [selected, setSelected] = useState<CitationId>("resp");

  return (
    <section id="citacoes" aria-labelledby="citacoes-title" className="relative scroll-mt-16">
      <CloudIntro />

      <div className="jx-light relative px-[var(--jx-gutter)] pt-24 pb-28 sm:pt-32 sm:pb-36">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-0">
          {/* The draft: a sheet of the office's paper. */}
          <div className="jx-crop relative flex min-w-0 flex-col bg-card p-6 shadow-(--shadow-float) sm:p-10 lg:p-14" style={officeGround}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4 text-[13px] text-muted-foreground">
              <span className="flex min-w-0 items-center gap-1.5">
                <FolderIcon className="size-3.5 shrink-0" />
                <span className="truncate">Silva vs. Construtora Horizonte</span>
                <span aria-hidden="true" className="text-subtle-foreground">/</span>
                <span className="truncate font-medium text-foreground">Réplica à contestação.docx</span>
              </span>
            </div>

            <div className="mt-8 font-serif text-foreground">
              <p className="text-[11px] leading-relaxed tracking-[0.06em] text-muted-foreground uppercase">
                Excelentíssimo(a) Senhor(a) Doutor(a) Juiz(a) de Direito da 3ª Vara Cível
              </p>
              <p className="mt-1.5 font-mono text-[12px] text-muted-foreground tabular-nums">
                Processo nº 1012345-67.2026.8.26.0100
              </p>

              <h3 className="mt-6 text-[24px] leading-snug font-normal tracking-[-0.015em] sm:text-[28px]">
                Réplica à contestação
              </h3>

              <div className="mt-5 space-y-5 text-[15.5px] leading-[1.75] text-pretty sm:text-[16.5px]">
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

            <p className="mt-auto border-t border-border pt-4 text-[13px] text-muted-foreground max-lg:mt-8 lg:pt-5">
              Toque ou clique em uma citação marcada para ver o parecer da conferência ao lado. As marcações não entram no arquivo Word exportado.
            </p>
          </div>

          {/* Review column: mirrors `document/checked-citations.tsx` and `citation-summary.tsx`. */}
          <div className="flex min-w-0 flex-col border border-border bg-pane p-5 sm:p-8 lg:border-l-0 lg:p-10" style={officeGround}>
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-[17px] leading-snug font-medium tracking-[-0.015em]">Citações</h3>
                <span className="text-[12.5px] text-muted-foreground tabular-nums">4 conferidas</span>
              </div>
              <div role="img" aria-label="1 confere, 1 em parte, 1 sem fonte e 1 contradiz" className="mt-3 flex h-1.5 w-full gap-[3px]">
                {SUMMARY_COUNTS.map((item) => (
                  <span key={item.label} className={cn("min-w-2 flex-1", item.bar)} />
                ))}
              </div>
              <p className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1 text-[13px]">
                {SUMMARY_COUNTS.map((item) => (
                  <span key={item.label} className={cn("font-medium", item.text)}>{item.label}</span>
                ))}
              </p>
            </div>

            <div className="mt-6 flex flex-1 flex-col border-t border-line" role="group" aria-label="Lista de citações conferidas">
              {DEMO_CITATIONS.map((item) => {
                const active = selected === item.id;
                const Icon = item.tone === "success" ? CheckCircleIcon : WarningCircleIcon;
                return (
                  <button key={item.id} type="button" aria-pressed={active} onClick={() => setSelected(item.id)}
                    className={cn("relative flex w-full cursor-pointer flex-col gap-1.5 border-b border-line py-4 pl-4 text-left", active ? "bg-accent" : "hover:bg-accent", colorShift, focusRing)}>
                    <span aria-hidden="true" className={cn("absolute inset-y-0 left-0 w-[2px] transition-opacity duration-300", toneBar(item.tone), active ? "opacity-100" : "opacity-0")} />
                    <span className={cn("flex items-center gap-1.5 text-[12.5px] font-medium", toneText(item.tone))}>
                      <Icon className="size-4 shrink-0" />
                      {item.label}
                    </span>
                    <span className="pr-3 text-[15px] leading-snug font-medium text-foreground">{item.quote}</span>
                    <span className="pr-3 text-[12.5px] text-muted-foreground">{item.source}</span>
                    {active && (
                      <span className="mt-0.5 pr-3 text-[13.5px] leading-relaxed text-pretty text-foreground/85">{item.note}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <p className="mt-5 text-right text-[13px] text-muted-foreground">Demonstração com dados fictícios</p>

        <dl className="mt-16 grid border-t border-line sm:grid-cols-2 lg:mt-20 lg:grid-cols-4">
          {MECHANIC_FACTS.map(({ label, value }, index) => (
            <div key={label} className={cn("border-b border-line py-7 sm:px-6 lg:border-b-0 lg:px-8", index % 2 === 1 && "sm:border-l", index > 0 && "lg:border-l", "sm:first:pl-0")}>
              <dt className="jx-label text-muted-foreground">{label}</dt>
              <dd className="mt-3 max-w-[30ch] text-[17px] leading-snug tracking-[-0.01em] text-pretty">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
