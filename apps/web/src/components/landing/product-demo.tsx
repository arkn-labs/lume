"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { ArrowUpIcon, ArrowUpRightIcon, BellIcon, CalendarBlankIcon, ChatCircleIcon, CheckCircleIcon, CheckIcon, CircleIcon, CircleNotchIcon, ClockCounterClockwiseIcon, FileTextIcon, FolderIcon, HouseIcon, ImageIcon, MagnifyingGlassIcon, MicrophoneIcon, NotePencilIcon, PlusIcon, SidebarSimpleIcon, SquaresFourIcon, WarningCircleIcon, type AppIcon } from "@/components/ui/icons";
import { appMono } from "@/components/landing/fonts";
import { LumeLogo } from "@/components/lume-logo";
import { cn } from "@/lib/utils";

if (typeof window !== "undefined") gsap.registerPlugin(useGSAP, ScrollTrigger);

/*
 * The product on the landing: the office as it is in the app (the sky ground, the Lume's glass panel,
 * the canvas with its tabs), redrawn from components/shell and components/lume-panel and played by the
 * scroll. The data is a demonstration, said as much beside it: Helena Montenegro's office and the Silva
 * case, from the "Lume · Agente e Canvas" prototype. It is decorative (aria-hidden); the steps beside
 * it say in words what it shows.
 */

/** Where `t` (0 to 1, the section's scroll) is between `a` and `b`, from 0 to 1. */
const seg = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));

/** The demonstration's moments, on the section's scroll. */
const T = {
  type: [0.04, 0.14],
  send: 0.155,
  reply: 0.18,
  plan: 0.2,
  read: [0.2, 0.33],
  agenda: [0.33, 0.38],
  write: [0.38, 0.72],
  tab: 0.41,
  text: [0.45, 0.65],
  cites: [0.63, 0.71],
  message: [0.72, 0.78],
  approval: 0.78,
  closing: 0.84,
} as const;

/** The steps beside the demonstration, each over its stretch of the scroll. */
export const DEMO_PHASES = [
  { at: 0, title: "Você pede em uma frase.", text: "Com o caso aberto, a Justisia já sabe de onde partir." },
  { at: T.plan, title: "A Justisia lê os autos e monta um plano.", text: "Você acompanha cada passo: o que ela leu, o que reservou na agenda, o que falta." },
  { at: T.tab, title: "Escreve no modelo do escritório e confere as citações.", text: "A minuta sai com a fonte, as margens e o espaçamento do Word do escritório, cada citação comparada à fonte." },
  { at: T.message[0], title: "E só envia com a sua confirmação.", text: "Mensagens, envios e protocolos esperam por você." },
] as const;
export const phaseAt = (t: number) => DEMO_PHASES.reduce((found, phase, index) => (t >= phase.at ? index : found), 0);

const REQUEST = "Prepare a réplica do caso Silva e avise o Felipe.";
const CASE = "Silva vs. Construtora Horizonte";

type StepState = "pending" | "running" | "done" | "needs";
type Step = { module: string; Icon: AppIcon; title: string; detail?: string; state: StepState; open?: boolean };

function steps(t: number, section: number): Step[] {
  const state = (a: number, b: number, needs = false): StepState => (t < a ? "pending" : t < b ? "running" : needs ? "needs" : "done");
  const written = state(T.write[0], T.write[1]);
  return [
    { module: "Cofre", Icon: FolderIcon, title: "Ler a contestação e o laudo técnico", state: state(T.read[0], T.read[1]), detail: t >= T.read[1] ? "15 arquivos lidos · 3 argumentos da ré" : undefined, open: t >= T.read[1] },
    { module: "Agenda", Icon: CalendarBlankIcon, title: "Reservar um horário para revisar a minuta", state: state(T.agenda[0], T.agenda[1]), detail: t >= T.agenda[1] ? "Quinta, 08/10, às 10:00, um dia antes do prazo" : undefined, open: t >= T.agenda[1] },
    { module: "Documentos", Icon: FileTextIcon, title: "Escrever a minuta da réplica", state: written, detail: written === "running" ? `Escrevendo a seção ${section} de 3` : written === "done" ? "3 citações conferidas com a fonte" : undefined, open: written === "done" },
    { module: "Mensagens", Icon: ChatCircleIcon, title: "Preparar o aviso ao cliente", state: state(T.message[0], T.message[1], true), detail: t >= T.message[1] ? "Precisa de você: aprovar a mensagem abaixo" : undefined },
  ];
}

/* ------------------------------------------------------------------------------------------------ */

/** The draft, as the Lume writes it: words, section headings and the citations it checks. */
type Token = { text: string; heading?: boolean; cite?: number };
const words = (line: string): Token[] => line.split(" ").map((text) => ({ text }));
const DRAFT: Token[] = [
  ...words("FELIPE ANTUNES DA SILVA, já qualificado nos autos, vem apresentar RÉPLICA à contestação da CONSTRUTORA HORIZONTE LTDA., pelos fundamentos a seguir."),
  { text: "1. Da tempestividade", heading: true },
  ...words("A contestação foi juntada em 18/09/2026. O prazo de 15 dias úteis dos"),
  { text: "arts. 350 e 351 do CPC", cite: 0 },
  ...words("termina em 09/10/2026, de modo que esta réplica é tempestiva."),
  { text: "2. Dos vícios construtivos", heading: true },
  ...words("O laudo de vistoria constatou infiltrações desde agosto de 2024. O construtor responde pela solidez e segurança da obra"),
  { text: "(art. 618 do Código Civil)", cite: 1 },
  ...words("."),
  { text: "3. Da inversão do ônus da prova", heading: true },
  ...words("Presentes a verossimilhança e a hipossuficiência do autor, cabe a inversão do ônus da prova"),
  { text: "(art. 6º, VIII, do CDC)", cite: 2 },
  ...words("."),
];
const CITATIONS = ["Arts. 350 e 351 do CPC", "Art. 618 do Código Civil", "Art. 6º, VIII, do CDC"];
const citeAt = (index: number) => T.cites[0] + index * ((T.cites[1] - T.cites[0]) / CITATIONS.length);

/** How much of the draft is written at `t`, and the section the Lume is in. */
function drafted(t: number) {
  const shown = seg(t, T.text[0], T.text[1]) * DRAFT.length;
  const headings = DRAFT.slice(0, Math.ceil(shown)).filter((token) => token.heading).length;
  return { shown, section: Math.max(1, headings) };
}

/* ------------------------------------------------------------------------------------------------ */

function StepIcon({ state }: { state: StepState }) {
  const Icon = state === "done" ? CheckCircleIcon : state === "running" ? CircleNotchIcon : state === "needs" ? WarningCircleIcon : CircleIcon;
  return <Icon className={cn("mt-px size-4 shrink-0", state === "done" ? "text-foreground" : state === "pending" ? "text-border-strong" : "text-brand-ink", state === "running" && "animate-spin motion-reduce:animate-none")} />;
}

function PlanCard({ t, section }: { t: number; section: number }) {
  const list = steps(t, section);
  const done = list.filter((step) => step.state === "done").length;
  const needs = list.some((step) => step.state === "needs");
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-center gap-x-2 border-b border-border px-3.5 py-2.5 text-[13px]">
        <h3 className="text-[15px]">Plano da Justisia</h3>
        <span className="text-muted-foreground">{done} de 4 concluídas{needs && " · 1 precisa de você"}</span>
      </header>
      <ol className="flex flex-col p-1.5">
        {list.map(({ module, Icon, title, detail, state, open }) => (
          <li key={title} className="flex items-start gap-2.5 rounded-md p-2">
            <StepIcon state={state} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-center gap-[5px] text-xs font-medium text-muted-foreground"><Icon className="size-3" />{module}</span>
              <span className={cn("text-[13.5px] leading-[1.4]", state === "pending" ? "text-muted-foreground" : "text-foreground")}>{title}</span>
              {detail && <span className="text-[12.5px] leading-[1.45] text-muted-foreground">{detail}</span>}
            </span>
            {open && <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-sm px-2 text-[12.5px] text-muted-foreground">Abrir<ArrowUpRightIcon className="size-3.5" /></span>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Approval({ t }: { t: number }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-brand bg-card p-4" style={{ opacity: seg(t, T.approval, T.approval + 0.02) }}>
      <p className="flex items-start gap-2 text-[13px] leading-5 text-muted-foreground">
        <ChatCircleIcon className="mt-0.5 size-4 shrink-0" />
        <span>Mensagem para <span className="text-foreground">Felipe Antunes da Silva</span></span>
      </p>
      <p className="text-sm leading-[1.55] text-foreground">Olá, Felipe! A Construtora Horizonte apresentou a contestação e já estamos preparando a réplica. O prazo vence na sexta, 09/10. Assim que protocolarmos, aviso você por aqui.</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="basis-full text-[12.5px] text-muted-foreground">A Justisia só faz isso com a sua confirmação.</span>
        <span className="ml-auto inline-flex h-8 items-center rounded-full border border-input px-4 text-[13.5px]">Cancelar</span>
        <span className="inline-flex h-8 items-center rounded-full bg-primary px-4 text-[13.5px] text-primary-foreground">Confirmar</span>
      </div>
    </div>
  );
}

/** The Lume's panel: the empty greeting, then the request, the plan it works through and what waits for the person. */
function Panel({ t, phone = false }: { t: number; phone?: boolean }) {
  const { section } = drafted(t);
  const sent = t >= T.send;
  const typed = REQUEST.slice(0, Math.round(seg(t, T.type[0], T.type[1]) * REQUEST.length));
  const list = steps(t, section);
  const working = sent && list.some((step) => step.state === "running");
  const waiting = list[3].state === "needs";
  return (
    <div className="glass relative flex h-full flex-col overflow-hidden rounded-4xl">
      <header className="flex h-[52px] shrink-0 items-center gap-2 pr-2.5 pl-4">
        <LumeLogo className="h-[18px] text-foreground" />
        <span className="shrink-0 text-[15px] font-medium">Justisia</span>
        {working && <span className="lume-working-label truncate text-[13px] text-muted-foreground">trabalhando · {list.filter((step) => step.state === "done").length} de 4 tarefas</span>}
        {waiting && <span className="text-[13px] text-brand-ink">espera você</span>}
        <span className="flex-1" />
        <ClockCounterClockwiseIcon className="mx-1.5 size-4 shrink-0 text-muted-foreground" />
        <NotePencilIcon className="mx-1.5 size-4 shrink-0 text-muted-foreground" />
        {!phone && <SidebarSimpleIcon className="mx-1.5 size-4 shrink-0 text-muted-foreground" />}
      </header>

      {/* The thread keeps its newest message at the foot, the oldest leaving at the top, as it scrolls. */}
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-4 overflow-hidden px-4 pb-4 mask-[linear-gradient(to_bottom,transparent,#000_56px)] [&>*]:shrink-0">
        {!sent ? (
          <div className="flex flex-col gap-3 pb-2">
            <span className="flex"><LumeLogo className="h-7" /></span>
            <p className="text-[22px] leading-tight tracking-[-0.015em]">Boa tarde, Helena.</p>
            <p className="text-[14.5px] leading-normal text-muted-foreground">Chegou uma intimação nova do TJSP e a réplica do caso Silva vence na sexta. Por onde começamos?</p>
            <ul className="mt-1 flex flex-col">
              {[[FileTextIcon, "Preparar a réplica do caso Silva e avisar o cliente"], [ChatCircleIcon, "Resumir a intimação nova do TJSP"], [CalendarBlankIcon, "O que vence nesta semana?"]].map(([Icon, text]) => {
                const Glyph = Icon as AppIcon;
                return <li key={text as string} className="flex min-h-9 items-center gap-2.5 text-[13.5px]"><Glyph className="size-4 shrink-0 text-muted-foreground" />{text as string}</li>;
              })}
            </ul>
          </div>
        ) : (
          <>
            <p className="ml-auto max-w-[86%] rounded-[20px] bg-muted px-4 py-2.5 text-[15px] leading-[1.55]">{REQUEST}</p>
            {t >= T.reply && <p className="text-[15px] leading-[1.6]">Combinado. Divido o trabalho e acompanho tudo daqui. O andamento aparece no canvas.</p>}
            {t >= T.plan && <PlanCard t={t} section={section} />}
            {t >= T.approval && <Approval t={t} />}
            {t >= T.closing && <p className="text-[15px] leading-[1.6]" style={{ opacity: seg(t, T.closing, T.closing + 0.03) }}>A minuta está pronta para revisão e reservei quinta às 10:00. Falta só você aprovar a mensagem para o Felipe.</p>}
          </>
        )}
      </div>

      <div className="shrink-0 px-3 pb-3">
        <div className="flex flex-col gap-1.5 rounded-xl border border-border-strong bg-card pt-3 pr-2.5 pb-2 pl-4 shadow-(--shadow-float)">
          <p className="min-h-[21px] truncate text-[14.5px] leading-normal">
            {!sent && typed ? <>{typed}<span className="ml-px inline-block h-[1.05em] w-[2px] translate-y-[3px] bg-brand" /></> : <span className="text-subtle-foreground">Peça algo à Justisia</span>}
          </p>
          <div className="flex items-center gap-1">
            <PlusIcon className="mx-1.5 size-4 text-muted-foreground" />
            <span className="inline-flex h-[26px] min-w-0 items-center gap-1.5 rounded-sm bg-muted px-[9px] text-[12.5px] text-muted-foreground"><FolderIcon className="size-3.5 shrink-0" /><span className="truncate">{CASE}</span></span>
            <span className="flex-1" />
            <MicrophoneIcon className="mx-1.5 size-4 text-muted-foreground" />
            <span className={cn("grid size-8 place-items-center rounded-full", typed && !sent ? "bg-primary text-primary-foreground" : "bg-primary/85 text-primary-foreground")}><ArrowUpIcon className="size-4" /></span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------ */

const FILES = [
  { name: "Contestação da Construtora Horizonte.pdf", meta: "PDF · 2,1 MB · juntada em 18/09", read: T.read[0] + 0.02 },
  { name: "Laudo técnico de vistoria.pdf", meta: "PDF · 4,8 MB", read: T.read[0] + 0.055 },
  { name: "Laudo complementar.pdf", meta: "PDF · 900 KB · enviado por Rafael", read: T.read[0] + 0.09 },
  { name: "Fotos da infiltração", meta: "12 imagens", photos: true },
  { name: "Contrato de compra e venda.pdf", meta: "PDF · 1,2 MB" },
  { name: "Procuração.pdf", meta: "publicada no portal do cliente" },
];

/** The case open in the canvas: its pages and its files, the ones the Lume reads lighting up as it reads them. */
function CaseView({ t }: { t: number }) {
  return (
    <div className="flex flex-col gap-6 px-8 pt-7">
      <div className="flex flex-col gap-2">
        <h4 className="text-[26px] leading-tight tracking-[-0.02em]">{CASE}</h4>
        <p className="max-w-[60ch] text-[13.5px] leading-normal text-muted-foreground">Indenização por vícios construtivos no apartamento 1204, bloco B, entregue em março de 2024. A construtora contestou em 18/09.</p>
        <div className="mt-1 flex items-center gap-1">
          {["HM", "RA", "CD"].map((initials) => <span key={initials} className="grid size-7 place-items-center rounded-full bg-muted text-[11px] text-muted-foreground">{initials}</span>)}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {[["Réplica à contestação", t >= T.tab ? "Nota · rascunho da Justisia" : null], ["Sobre o caso", "Nota · atualizada pela Justisia há 1 h"], ["Cronologia dos fatos", "Nota · 12 eventos"]].filter(([, meta]) => meta).map(([title, meta]) => (
          <div key={title} className="flex flex-col gap-0.5 rounded-lg border border-border bg-card px-3.5 py-3">
            <span className="flex items-center gap-1.5 text-[13.5px]"><FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />{title}</span>
            <span className="text-[12px] text-muted-foreground">{meta}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {FILES.map((file) => {
          const lit = file.read !== undefined && t >= file.read;
          return (
            <div key={file.name} className={cn("relative flex flex-col overflow-hidden rounded-lg border bg-card", lit ? "border-brand" : "border-border")}>
              <div className="grid h-[88px] place-items-center bg-muted/70">
                {file.photos ? (
                  <div className="grid w-[78%] grid-cols-3 gap-1">{Array.from({ length: 6 }, (_, i) => <span key={i} className="h-7 rounded-[4px] bg-border-strong/60" />)}</div>
                ) : (
                  <div className="flex h-[70px] w-[54%] flex-col gap-1.5 rounded-t-[4px] bg-card px-2.5 pt-2.5">{[88, 100, 72, 94, 60].map((w, i) => <span key={i} className="h-[3px] rounded-full bg-border-strong/70" style={{ width: `${w}%` }} />)}</div>
                )}
              </div>
              <div className="flex flex-col gap-0.5 px-3 py-2.5">
                <span className="flex min-w-0 items-center gap-1.5 text-[12.5px]">{file.photos ? <ImageIcon className="size-3.5 shrink-0 text-muted-foreground" /> : <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />}<span className="truncate">{file.name}</span></span>
                <span className="truncate text-[11.5px] text-muted-foreground">{file.meta}</span>
              </div>
              {lit && <span className="absolute top-2 right-2 inline-flex h-6 items-center gap-1 rounded-full bg-card px-2 text-[11.5px] text-brand-ink shadow-(--shadow-float)"><CheckIcon className="size-3" />Lido pela Justisia</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The draft in its own tab: the Lume writing it, then every citation checked against its source. */
function DraftView({ t, compact = false }: { t: number; compact?: boolean }) {
  const { shown, section } = drafted(t);
  const writing = t < T.text[1];
  const ready = t >= T.write[1];
  return (
    <div className={cn("flex flex-col pt-6", compact ? "px-5" : "px-10")}>
      {!compact && <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground"><FolderIcon className="size-3.5" />{CASE}<span className="text-subtle-foreground">/</span><span className="text-foreground">Réplica à contestação</span></p>}
      <p className={cn("flex items-center gap-2 text-[13px]", !compact && "mt-5", ready ? "text-brand-ink" : "text-muted-foreground")}>
        {ready ? <CheckCircleIcon className="size-4" /> : <span className="size-2 rounded-full bg-brand" />}
        {ready ? "Minuta pronta para revisão · 3 citações conferidas" : t < T.cites[0] ? `A Justisia está escrevendo · seção ${section} de 3` : "A Justisia está conferindo as citações"}
      </p>
      <h4 className="mt-3 text-[26px] leading-tight tracking-[-0.02em]">Réplica à contestação</h4>
      <p className="mt-3 text-[11px] leading-relaxed tracking-[0.06em] text-muted-foreground uppercase">Excelentíssimo(a) Senhor(a) Doutor(a) Juiz(a) de Direito da 3ª Vara Cível do Foro Central da Comarca de São Paulo, SP</p>
      <p className="mt-2 font-mono text-[12px] text-muted-foreground tabular-nums">Processo nº 1012345-67.2026.8.26.0100</p>
      <div className="mt-4 text-[13.5px] leading-[1.65]">
        {DRAFT.map((token, index) => {
          if (index >= Math.ceil(shown)) return null;
          const fade = Math.min(1, shown - index);
          if (token.heading) return <p key={index} className="mt-3 mb-0.5 font-medium" style={{ opacity: fade }}>{token.text}</p>;
          if (token.cite !== undefined) {
            const checked = t >= citeAt(token.cite);
            return <span key={index} style={{ opacity: fade }} className={cn("rounded-[3px] shadow-[inset_0_-1.5px_0_var(--brand)]", checked && "bg-brand-soft")}>{token.text} </span>;
          }
          return <span key={index} style={{ opacity: fade }}>{token.text} </span>;
        })}
        {writing && shown > 0 && <span className="inline-block h-[1.05em] w-[2px] translate-y-[2px] bg-brand" />}
      </div>
      {t >= T.cites[0] && (
        <div className="mt-5 flex flex-col gap-2 border-t border-border pt-4">
          <p className="text-[12.5px] font-medium text-muted-foreground">Citações conferidas</p>
          {CITATIONS.map((citation, index) => {
            const checked = t >= citeAt(index);
            return (
              <p key={citation} className="flex items-center gap-2 text-[13px]">
                {checked ? <CheckCircleIcon className="size-4 text-brand-ink" /> : <CircleNotchIcon className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" />}
                {citation}
                <span className="flex-1" />
                {checked && <span className="text-[12px] text-muted-foreground">confere com a fonte</span>}
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function Tab({ Icon, title, active, live }: { Icon: AppIcon; title: string; active?: boolean; live?: boolean }) {
  return (
    <span className={cn("flex h-8 shrink-0 items-center gap-[7px] rounded-full px-3 text-[13.5px]", active ? "glass text-foreground" : "text-muted-foreground")}>
      {live ? <span className="size-2 rounded-full bg-brand" /> : <Icon className="size-3.5 shrink-0 text-muted-foreground" />}
      <span className="max-w-[180px] truncate">{title}</span>
    </span>
  );
}

/** The canvas: the case at first, then the draft the Lume opens in a tab of its own. */
function Canvas({ t, bare = false }: { t: number; bare?: boolean }) {
  const draft = t >= T.tab;
  return (
    <div className="glass relative flex h-full min-w-0 flex-col overflow-hidden rounded-4xl">
      {bare && (
        <div className="flex h-12 shrink-0 items-center gap-1 border-b border-border px-3">
          <Tab Icon={FolderIcon} title={CASE} active={!draft} />
          {draft && <Tab Icon={FileTextIcon} title="Réplica à contestação" active live={t < T.write[1]} />}
        </div>
      )}
      <div className="relative min-h-0 flex-1 overflow-hidden">{draft ? <DraftView t={t} compact={bare} /> : <CaseView t={t} />}</div>
    </div>
  );
}

/** The office on a computer: the bar with its tabs, the panel and the canvas floating on the office sky. */
export function DemoWindow({ t }: { t: number }) {
  const draft = t >= T.tab;
  return (
    <div className="flex size-full flex-col overflow-hidden rounded-[22px] font-serif text-foreground" style={{ background: "var(--office-sky)", ["--font-geist-mono" as string]: appMono.style.fontFamily }}>
      <div className="flex h-12 shrink-0 items-center gap-1 px-3">
        <SquaresFourIcon className="mx-2 size-4 text-muted-foreground" />
        <span className="w-[320px]" />
        <Tab Icon={HouseIcon} title="Início" />
        <Tab Icon={FolderIcon} title={CASE} active={!draft} />
        {draft && <Tab Icon={FileTextIcon} title="Réplica à contestação" active live={t < T.write[1]} />}
        <span className="flex-1" />
        <span className="inline-flex h-8 items-center gap-2 rounded-full border border-border bg-card/70 px-3 text-[13px] text-muted-foreground"><MagnifyingGlassIcon className="size-3.5" />Buscar<span className="rounded-sm bg-muted px-1.5 font-mono text-[11px]">Ctrl K</span></span>
        <BellIcon className="mx-2.5 size-4 text-muted-foreground" />
      </div>
      <div className="flex min-h-0 flex-1 gap-2.5 px-2.5 pb-2.5">
        <div className="w-[392px] shrink-0"><Panel t={t} /></div>
        <div className="min-w-0 flex-1"><Canvas t={t} /></div>
      </div>
    </div>
  );
}

/** The office on a phone: the chat, and the canvas in its place while the Lume writes, as the app does. */
export function DemoPhone({ t }: { t: number }) {
  const canvas = t >= T.tab && t < T.write[1] + 0.02;
  return (
    <div className="size-full overflow-hidden rounded-[30px] p-1.5 font-serif text-foreground shadow-(--shadow-float)" style={{ background: "var(--office-sky)", ["--font-geist-mono" as string]: appMono.style.fontFamily }}>
      {canvas ? <Canvas t={t} bare /> : <Panel t={t} phone />}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------ */

/** Draws its child at a fixed size and scales it to fit the box, like a screenshot that stays live. */
export function FitScale({ width, height, className, children }: { width: number; height: number; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      setScale(Math.min(w / width, h > 0 ? h / height : Number.POSITIVE_INFINITY, 1.25));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [width, height]);
  return (
    <div ref={box} className={cn("relative overflow-visible", className)}>
      <div className="absolute top-1/2 left-1/2" style={{ width, height, transform: `translate(-50%, -50%) scale(${scale})`, visibility: scale ? "visible" : "hidden" }}>{children}</div>
    </div>
  );
}

/**
 * "Pergunte ao Lume": the steps on the left and the office on the right, playing as the page scrolls.
 * With motion allowed the section holds the screen while the scroll runs the demonstration through;
 * under reduced motion it is a plain block showing where the demonstration ends, the message waiting.
 */
export function LandingDemo() {
  const [scrolly, setScrolly] = useState(false);
  const [t, setT] = useState(1);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const sync = () => setScrolly(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useGSAP(() => {
    if (!scrolly || !section.current) {
      setT(1);
      return;
    }
    const clock = { t: 0 };
    setT(0);
    // The demonstration takes most of the scroll; the last stretch holds the message waiting.
    const timeline = gsap.timeline({ defaults: { ease: "none" } }).to(clock, { t: 1, duration: 0.86, onUpdate: () => setT(clock.t) }).to({}, { duration: 0.14 });
    ScrollTrigger.create({ trigger: section.current, start: "top top", end: "bottom bottom", scrub: 0.5, animation: timeline });
    ScrollTrigger.refresh();
  }, { dependencies: [scrolly], scope: section, revertOnUpdate: true });

  const active = phaseAt(t);
  return (
    <section ref={section} id="dia-a-dia" aria-labelledby="dia-a-dia-title" className={cn("scroll-mt-24 px-3 sm:px-6", scrolly ? "h-[460dvh]" : "py-24 lg:py-32")}>
      <div className={cn("mx-auto grid w-full max-w-[1320px] gap-8 px-2 lg:grid-cols-[minmax(0,4fr)_minmax(0,9fr)] lg:items-center lg:gap-14",
        scrolly && "sticky top-0 h-dvh grid-rows-[auto_minmax(0,1fr)] pt-24 pb-6 lg:grid-rows-1 lg:py-10")}>
        <div className="flex flex-col gap-6 lg:gap-8">
          <h2 id="dia-a-dia-title" className="max-w-[18ch] text-[30px] leading-[1.08] tracking-[-0.03em] text-balance sm:text-[40px] xl:text-[48px]">Pergunte à Justisia sem sair da tela em que está</h2>
          <ol className="flex flex-col gap-5">
            {DEMO_PHASES.map(({ title, text }, index) => (
              <li key={title} className={cn("flex flex-col gap-1 transition-colors duration-150 ease-(--ease)", scrolly && index !== active && "max-lg:hidden")}>
                <span className={cn("text-[17px] leading-snug tracking-[-0.01em] lg:text-[19px]", scrolly && index !== active ? "text-muted-foreground/60" : "text-foreground")}>{title}</span>
                <span className={cn("max-w-[44ch] text-[14.5px] leading-relaxed text-pretty lg:text-[15px]", scrolly && index !== active ? "text-muted-foreground/50" : "text-muted-foreground")}>{text}</span>
              </li>
            ))}
          </ol>
          <p className="text-[13.5px] text-subtle-foreground max-lg:hidden">No navegador do computador e do celular, ou instalado na tela inicial.</p>
        </div>
        <div aria-hidden="true" className={cn("relative flex min-h-0 flex-col gap-3 lg:justify-center", scrolly && "h-full")}>
          <FitScale width={1120} height={720} className="aspect-[1120/720] w-full max-lg:hidden">
            <DemoWindow t={t} />
          </FitScale>
          <FitScale width={390} height={700} className={cn("lg:hidden", scrolly ? "min-h-0 flex-1" : "h-[640px] w-full")}>
            <DemoPhone t={t} />
          </FitScale>
          <span className="self-end rounded-full bg-muted px-3 py-1 text-[12.5px] text-muted-foreground">Demonstração com dados fictícios</span>
        </div>
      </div>
    </section>
  );
}
