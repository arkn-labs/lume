"use client";

import { useEffect, useRef, useState } from "react";
import { CLIENT_COPY } from "@/components/landing/client-copy";
import { PaperSky } from "@/components/landing/paper-sky";
import { loadGsap, useNearViewport } from "@/components/landing/use-gsap-when-near";
import { cn } from "@/lib/utils";

export { HeroVideo, LandingAnnouncement, LandingHeader, ShowreelVideo } from "@/components/landing/landing-hero";

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";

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

/**
 * The stages of a case, on the page itself, with papers riding the wind behind the text and in front
 * of it and clouds drifting at the section's foot (PaperSky). With motion allowed the section holds
 * the screen while the page scrolls through it: one stage at a time rises in large at the top left,
 * drifts with the scroll and gives way to the next, as the papers cross from the bottom left to the
 * top right. Under reduced motion the four stages stand one under the other. A module opens what it
 * includes in place, under its own stage; one at a time.
 */
export function LandingStages() {
  const [open, setOpen] = useState<{ stage: number; tag: string } | null>(null);
  const [scrolly, setScrolly] = useState(false);
  const section = useRef<HTMLElement>(null);
  const near = useNearViewport(section);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const sync = () => setScrolly(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const root = section.current;
    if (!near || !scrolly || !root) return;
    let cancelled = false;
    let ctx: { revert(): void } | undefined;
    void loadGsap().then(({ gsap, ScrollTrigger }) => {
      if (cancelled) return;
      ctx = gsap.context(() => {
        const articles = gsap.utils.toArray<HTMLElement>("[data-stage-text]", root);
        const last = articles.length - 1;
        const timeline = gsap.timeline({ defaults: { ease: "none" } });
        articles.forEach((article, index) => {
          // Each stage drifts up through its stretch of the scroll, and crosses to the next at its end.
          timeline.fromTo(article.firstElementChild, { y: 28 }, { y: -28, duration: index ? 1.25 : 1 }, Math.max(0, index - 0.25));
          // One leaves before the next comes, so two stages never share the screen.
          if (index > 0) timeline.fromTo(article, { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.16, ease: "power1.out" }, index - 0.08);
          if (index < last) timeline.to(article, { autoAlpha: 0, y: -40, duration: 0.16, ease: "power1.in" }, index + 0.76);
        });
        timeline.set({}, {}, articles.length);
        ScrollTrigger.create({ trigger: root, start: "top top", end: "bottom bottom", scrub: 0.6, animation: timeline });
        ScrollTrigger.refresh();
      }, root);
    });
    return () => { cancelled = true; ctx?.revert(); };
  }, [near, scrolly]);

  return (
    <section ref={section} id="jornada" aria-labelledby="jornada-title" className={cn("scroll-mt-24", scrolly && "h-[420dvh]")}>
      <div className={cn("relative isolate overflow-hidden", scrolly ? "sticky top-0 h-dvh" : "pb-[min(30vh,28vw)]")}>
        <PaperSky className="-z-10" track="#jornada" />
        <h2 id="jornada-title" className="sr-only">Etapas do caso</h2>
        <ol className={cn("mx-auto grid max-w-[1320px] px-5 sm:px-10 lg:px-16", scrolly ? "pt-28 lg:pt-32" : "gap-16 pt-24 lg:pt-32")}>
          {stages.map(({ title, text, tags }, stage) => {
            const detail = open?.stage === stage ? moduleDetails[open.tag] : null;
            return (
              <li key={title} data-stage-text className={cn("max-w-[680px]", scrolly && "self-start [grid-area:1/1]")}>
                <div>
                  <h3 className="text-[40px] leading-[1.05] tracking-[-0.03em] text-balance sm:text-[52px] lg:text-[64px]">{title}</h3>
                  <p className="mt-5 max-w-[42ch] text-[17px] leading-relaxed text-pretty text-muted-foreground lg:text-[19px]">{text}</p>
                  <div className="mt-8 flex flex-wrap gap-1.5" aria-label={`Módulos de ${title.toLowerCase()}`} role="group">
                    {tags.map(tag => {
                      const selected = open?.stage === stage && open.tag === tag;
                      return (
                        <button key={tag} type="button" aria-pressed={selected}
                          onClick={() => setOpen(selected ? null : { stage, tag })}
                          className={cn("inline-flex min-h-11 items-center rounded-[7px] border px-3 text-[13.5px] font-medium transition-colors duration-150 ease-(--ease) md:min-h-8", focusRing,
                            selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card/85 text-foreground hover:border-border-strong hover:bg-selected")}>
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                  <div aria-live="polite">
                    {detail && (
                      <div className="horizon-card mt-5 max-w-[52ch] rounded-[10px] border border-border bg-card/90 p-4 backdrop-blur-md">
                        <p className="text-[15px] font-medium text-foreground">{detail.title}</p>
                        <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">{detail.description}</p>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <PaperSky layer="front" track="#jornada" />
      </div>
    </section>
  );
}
