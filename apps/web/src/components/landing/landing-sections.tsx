"use client";

import { useRef, useState } from "react";
import { CLIENT_COPY } from "@/components/landing/client-copy";
import { useScene, useWide } from "@/components/landing/atelier/motion";
import { cn } from "@/lib/utils";

export { HeroVideo, ShowreelVideo } from "@/components/landing/landing-hero";


const stages = [
  { title: "Triagem e atendimento", text: "Receba o cliente, organize o caso no Cofre e conduza a análise inicial com playbooks e propostas.", tags: ["Clientes", "Portal do cliente", "Cofre", "Propostas OAB", "Playbooks"] },
  { title: "Pesquisa e estratégia", text: "Leia autos longos por texto ou voz, pesquise julgados com a Justisia e monte cálculos com memória detalhada.", tags: ["Justisia", "Autos OCR", "Jurisprudência", "Marcas WIPO", "Cálculos jurídicos"] },
  { title: "Redação e protocolo", text: "Redija no modelo Word do escritório, revise citações e comentários no texto e separe os anexos para o PJe.", tags: ["Minutas DOCX", "Modelos de petição", "Citações", "Revisão", "Anexos PJe"] },
  { title: "Acompanhamento e gestão", text: "Controle prazos, publicações do DJEN, honorários, e-mails e toda a auditoria do escritório.", tags: ["Agenda e prazos", "Processos", "Honorários", "E-mails e mensagens", "Auditoria", "Integrações"] },
];

/** What a module of a stage includes, opened under it. */
const moduleDetails: Record<string, { title: string; description: string }> = {
  "Clientes": {
    title: "Cadastro, casos e histórico de clientes",
    description: "Reúna dados de contato, áreas de atuação, observações, casos vinculados no Cofre e todas as tarefas e reuniões de cada cliente.",
  },
  "Portal do cliente": CLIENT_COPY.pill,
  "Cofre": {
    title: "Cofre de casos, arquivos e notas",
    description: "Organize cada caso com pastas públicas ou restritas, notas, prazos, tarefas, importação do Google Drive e compartilhamento entre escritórios.",
  },
  "Propostas OAB": {
    title: "Propostas e tabelas de honorários OAB",
    description: "Consulte tabelas da OAB e monte propostas versionadas com contratação, êxito estimado e total antes de fechar com o cliente. Incluído no Financeiro do plano.",
  },
  "Playbooks": {
    title: "Roteiros jurídicos prontos para a Justisia",
    description: "Acione 13 playbooks de LGPD, Trabalhista, Contratos, Contencioso e Consumidor com critérios objetivos, semáforo de risco e prazos conferidos.",
  },
  "Justisia": {
    title: "A agente jurídica ao lado de todas as telas",
    description: "Peça por texto, áudio ou anexo sem repetir contexto: a Justisia vê o caso ou documento aberto, lê referências com @ e segue as regras e a memória do escritório.",
  },
  "Autos OCR": {
    title: "Leitura integral de autos e PDFs digitalizados",
    description: "A Justisia extrai texto de PDFs escaneados, arquivos Word com imagens e documentos longos para analisar o caso com base nos autos reais.",
  },
  "Jurisprudência": {
    title: "Busca de julgados na conversa com a Justisia",
    description: "Pesquise precedentes com ementa, inteiro teor, pertinência ao caso e link para a fonte oficial antes de levar à minuta.",
  },
  "Marcas WIPO": {
    title: "Consulta de marcas na base WIPO",
    description: "Peça à Justisia buscas de marcas nominativas ou figurativas no Global Brand Database para apoiar a análise inicial do caso.",
  },
  "Cálculos jurídicos": {
    title: "16 calculadoras com memória de cálculo",
    description: "Monte cenários versionados de correção monetária, trabalhista, revisional bancário, família, tributário, previdenciário e penal, com índices oficiais e exportação. Módulo extra.",
  },
  "Minutas DOCX": {
    title: "Minutas no modelo Word do escritório",
    description: "A Justisia redige e edita peças no editor integrado e exporta em DOCX ou PDF preservando a fonte, as margens e o espaçamento do seu modelo.",
  },
  "Modelos de petição": {
    title: "Biblioteca de modelos-base e próprios",
    description: "Parta de modelos jurídicos estruturados ou organize os modelos do próprio escritório por área e tipo de peça. Módulo extra.",
  },
  "Citações": {
    title: "Conferência de cada citação na fonte",
    description: "Cada citação aparece marcada no texto conforme o resultado da checagem — confere, em parte, sem fonte ou contradiz — com link direto para conferência.",
  },
  "Revisão": {
    title: "Revisão por comentários ao lado do texto",
    description: "Revise pontos apontados pela Justisia, adicione seus comentários em qualquer trecho e envie os ajustes direto para a próxima versão da peça.",
  },
  "Anexos PJe": {
    title: "Separação automática de anexos para o PJe",
    description: "Recorte PDFs digitalizados na ordem citada na petição e salve os arquivos já nomeados e numerados no padrão do PJe.",
  },
  "Agenda e prazos": {
    title: "Prazos, tarefas e agenda sincronizada",
    description: "Acompanhe prazos vencidos, do dia e da semana no Início e na Agenda, com tarefas compartilhadas nos casos e sincronização com o Google Agenda.",
  },
  "Processos": {
    title: "Publicações do DJEN por OAB",
    description: "Acompanhe publicações das OABs do escritório, faça consultas avulsas de até 31 dias e vincule cada processo ao caso correspondente. Módulo extra.",
  },
  "Honorários": {
    title: "Parcelas, recebimentos e saldos do escritório",
    description: "Transforme propostas em parcelas, acompanhe vencimentos em aberto ou vencidos e registre baixas com histórico completo. Módulo extra.",
  },
  "E-mails e mensagens": {
    title: "Gmail integrado e mensagens entre escritórios",
    description: "Leia o Gmail dentro da Justisia, gere resumos por período, identifique prioridades, prepare rascunhos de resposta e troque mensagens e documentos com outros escritórios.",
  },
  "Auditoria": {
    title: "Trilha de atividade e segurança do escritório",
    description: "Consulte entradas, dispositivos, downloads, compartilhamentos e ações da Justisia por pessoa e período, com exportação em CSV.",
  },
  "Integrações": {
    title: "Personalização da Justisia e conta Google",
    description: "Defina regras, base de conhecimento e modelo Word para a Justisia, gerencie permissões e conecte Gmail, Google Agenda e Google Drive.",
  },
};

type Open = { stage: number; tag: string } | null;

/** A stage's words, its module chips and, under them, what the chosen module includes. */
function StageBody({ stage, open, setOpen, headingLevel }: { stage: number; open: Open; setOpen: (next: Open) => void; headingLevel?: boolean }) {
  const { title, text, tags } = stages[stage];
  const detail = open?.stage === stage ? moduleDetails[open.tag] : null;
  return (
    <div>
      {headingLevel && <h3 className="jx-display text-[clamp(38px,9vw,64px)] text-[var(--jx-paper-ink)]">{title}</h3>}
      <p className={cn("max-w-[40ch] text-[17px] leading-relaxed text-pretty text-[var(--jx-paper-ink)] lg:text-[19px]", headingLevel && "mt-6")}>{text}</p>
      <div className="mt-8 flex flex-wrap gap-1.5" aria-label={`Módulos de ${title.toLowerCase()}`} role="group">
        {tags.map(tag => {
          const selected = open?.stage === stage && open.tag === tag;
          return (
            <button key={tag} type="button" aria-pressed={selected} onClick={() => setOpen(selected ? null : { stage, tag })}
              className={cn("inline-flex min-h-11 items-center border px-3 text-[13.5px] font-medium backdrop-blur-sm transition-colors duration-150 ease-(--ease) md:min-h-9",
                selected ? "border-[var(--jx-sky-deep)] bg-[var(--jx-sky-deep)] text-white" : "border-[var(--jx-paper-line-strong)] bg-[rgb(255_255_255/0.78)] text-[var(--jx-paper-ink)] hover:border-[var(--jx-paper-ink)] hover:bg-white")}>
              {tag}
            </button>
          );
        })}
      </div>
      <div aria-live="polite">
        {detail && (
          <div className="jx-crop mt-6 max-w-[52ch] border border-[var(--jx-paper-line)] border-l-2 border-l-[var(--jx-sky-deep)] bg-[rgb(255_255_255/0.9)] px-5 py-4 shadow-(--shadow-sheet) backdrop-blur-md">
            <p className="text-[15px] font-medium text-[var(--jx-paper-ink)]">{detail.title}</p>
            <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--jx-paper-dim)]">{detail.description}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Papers({ className }: { className?: string }) {
  return (
    <div className={cn("absolute inset-0 overflow-hidden", className)}>
      <div data-papers className="absolute -inset-[4%] will-change-transform">
        {/* eslint-disable-next-line @next/next/no-img-element -- a full-bleed painting */}
        <img src="/landing/papeis-2560.webp" srcSet="/landing/papeis-1280.webp 1280w, /landing/papeis-2560.webp 2560w" sizes="100vw"
          alt="" loading="lazy" decoding="async" className="jx-cover object-[60%_50%]" />
      </div>
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgb(244_244_240/0.92)_0%,rgb(244_244_240/0.74)_42%,rgb(244_244_240/0.28)_74%,rgb(244_244_240/0.46)_100%)]" />
    </div>
  );
}

/**
 * The stages of a case over a painted sky of papers in the wind. On a computer with motion allowed
 * the section holds the screen while the page scrolls through it: the four stage names stand on the
 * left as outlined capitals, the one being read fills in, and its words and modules take the right;
 * the papers drift behind. On a phone, or under reduced motion, the four stages stand one under the
 * other. A module opens what it includes in place, under its own stage; one at a time.
 */
export function LandingStages() {
  const [open, setOpen] = useState<Open>(null);
  const [active, setActive] = useState(0);
  const section = useRef<HTMLElement>(null);
  const wide = useWide();

  const motion = useScene(section, ({ gsap, ScrollTrigger }, root) => {
    gsap.fromTo("[data-papers]", { scale: 1.16, xPercent: -3, yPercent: 3 }, {
      scale: 1, xPercent: 3, yPercent: -3, ease: "none",
      scrollTrigger: { trigger: root, start: "top bottom", end: "bottom top", scrub: 0.6 },
    });
    ScrollTrigger.create({
      trigger: root, start: "top top", end: "bottom bottom",
      onUpdate: ({ progress }) => setActive(Math.min(stages.length - 1, Math.floor(progress * stages.length * 0.999))),
    });
  }, { enabled: wide, deps: [wide] });

  const pinned = motion && wide;

  return (
    <section ref={section} id="jornada" aria-labelledby="jornada-title" className={cn("jx-light relative scroll-mt-16 border-t border-[var(--jx-paper-line)]", pinned ? "h-[420dvh]" : "overflow-hidden")}>
      {!pinned ? <>
        <Papers className="bottom-auto h-[70vh] [mask-image:linear-gradient(to_bottom,#000_55%,transparent)]" />
        <div className="relative px-[var(--jx-gutter)] pt-28 pb-28 sm:pt-36">
          <h2 id="jornada-title" className="jx-label text-[var(--jx-paper-dim)]">Etapas do caso</h2>
          <ol className="mt-12 grid gap-20">
            {stages.map((item, stage) => (
              <li key={item.title} className="max-w-[680px]">
                <StageBody stage={stage} open={open} setOpen={setOpen} headingLevel />
              </li>
            ))}
          </ol>
        </div>
      </> : (
      <div className="sticky top-0 h-dvh overflow-hidden">
        <Papers />
        <div className="relative grid h-full grid-cols-6 gap-x-[var(--jx-gutter)] px-[var(--jx-gutter)] pt-28 pb-14">
          <div className="col-span-3 flex flex-col justify-between">
            <h2 id="jornada-title" className="jx-label text-[var(--jx-paper-dim)]">Etapas do caso</h2>
            <ol className="grid gap-2">
              {stages.map(({ title }, stage) => (
                <li key={title} className="flex items-start gap-4">
                  <span aria-hidden="true" className={cn("mt-[0.55em] h-px w-8 shrink-0 transition-[background-color,width] duration-500", stage === active ? "w-14 bg-[var(--jx-sky-deep)]" : "bg-[var(--jx-paper-line-strong)]")} />
                  <h3 data-active={stage === active} className="jx-display jx-outline text-[clamp(36px,3.7vw,68px)] leading-[0.94]" aria-current={stage === active ? "step" : undefined}>{title}</h3>
                </li>
              ))}
            </ol>
          </div>
          <div className="col-span-3 col-start-4 grid items-end pl-[8.333%]">
            {stages.map(({ title }, stage) => (
              <div key={title} className={cn("[grid-area:1/1] transition-[opacity,translate,visibility] duration-500 ease-(--ease)", stage === active ? "visible translate-y-0 opacity-100" : "invisible translate-y-6 opacity-0")}
                aria-hidden={stage !== active}>
                <StageBody stage={stage} open={open} setOpen={setOpen} />
              </div>
            ))}
          </div>
        </div>
      </div>
      )}
    </section>
  );
}
