"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { XIcon } from "@/components/ui/icons";
import { PaperSky } from "@/components/landing/paper-sky";
import { cn } from "@/lib/utils";

if (typeof window !== "undefined") gsap.registerPlugin(useGSAP, ScrollTrigger);

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The hero's film: clouds passing Lady Justice (public/media/themis-nuvens.mp4), cut at half speed,
 * silent and looping seamlessly. Under reduced motion it holds its first frame, the poster.
 * A computer gets the 1080p cut (2.2 MB); a phone or tablet, where the hero is a smaller frame, the
 * 720p one (0.9 MB). A browser that ignores `media` on <source> takes the first, as before.
 */
export function HeroVideo({ className }: { className?: string }) {
  const film = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = film.current;
    if (!video) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      if (query.matches) { video.pause(); video.currentTime = 0; }
      else video.play().catch(() => undefined);
    };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return (
    <video ref={film} poster="/media/themis-nuvens.jpg" autoPlay muted loop playsInline preload="auto"
      disablePictureInPicture aria-hidden="true" tabIndex={-1} className={className}>
      <source src="/media/themis-nuvens.mp4" type="video/mp4" media="(min-width: 1024px)" />
      <source src="/media/themis-nuvens-720.mp4" type="video/mp4" />
    </video>
  );
}

/**
 * The presentation film (public/media/lume-showreel.mp4, silent), shown at half its speed:
 * it plays while it is on screen and pauses when it leaves, with the browser's controls to pause or replay it. Under reduced motion it
 * waits on its poster until the person presses play.
 */
const SHOWREEL_RATE = 0.5;

export function ShowreelVideo({ className }: { className?: string }) {
  const film = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = film.current;
    if (!video) return;
    video.defaultPlaybackRate = SHOWREEL_RATE;
    video.playbackRate = SHOWREEL_RATE;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) video.play().catch(() => undefined);
      else video.pause();
    }, { threshold: 0.5 });
    observer.observe(video);
    return () => observer.disconnect();
  }, []);
  return (
    <video ref={film} src="/media/lume-showreel.mp4" poster="/media/lume-showreel.jpg" muted loop playsInline controls preload="metadata"
      aria-label="Apresentação do Tensor Jud, 30 segundos, sem som" className={className} />
  );
}

/** The dismissible line above the hero, in ink. */
export function LandingAnnouncement() {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div role="region" aria-label="Novidade" className="relative flex min-h-10 items-center justify-center bg-primary px-11 py-2 text-center text-[13.5px] text-primary-foreground">
      <p className="text-balance"><span className="text-primary-foreground/75">Lançamento oficial · </span><span className="font-medium">Tensor Jud v0.1.0 em beta aberto</span></p>
      <button type="button" onClick={() => setDismissed(true)} aria-label="Fechar aviso"
        className="absolute right-1 inline-flex size-11 items-center justify-center rounded-full text-primary-foreground/70 transition-colors duration-150 ease-(--ease) outline-none hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-white md:right-2 md:size-8">
        <XIcon className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * A glass pill floating under the top edge. It stays away while the hero's sky (`#${watch}`) fills the
 * top of the screen, where the hero already carries the mark and the access, and comes in once it is passed.
 */
export function LandingHeader({ watch, children }: { watch: string; children: ReactNode }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const sky = document.getElementById(watch);
    if (!sky) return;
    const observer = new IntersectionObserver(([entry]) => setShown(!entry.isIntersecting && entry.boundingClientRect.top < 0), { rootMargin: "-64px 0px 0px 0px" });
    observer.observe(sky);
    return () => observer.disconnect();
  }, [watch]);
  return (
    <header data-shown={shown} inert={!shown}
      className={cn("pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] transition-[translate,opacity] duration-500 ease-(--ease) motion-reduce:transition-none",
        !shown && "-translate-y-full opacity-0")}>
      <div className="glass pointer-events-auto flex h-14 w-max items-center gap-1 rounded-full py-1.5 pr-1.5 pl-2 md:h-12">{children}</div>
    </header>
  );
}

const stages = [
  { title: "Triagem e atendimento", text: "Receba o cliente, reúna os primeiros documentos e abra o caso.", tags: ["Clientes", "Portal do Cliente", "Propostas OAB", "Cofre"] },
  { title: "Pesquisa e estratégia", text: "Leia os autos completos, busque precedentes e monte os cálculos.", tags: ["Autos OCR", "Jurisprudência", "Marcas WIPO", "Cálculos"] },
  { title: "Redação e protocolo", text: "Escreva no modelo do escritório, confira as citações e separe os anexos para o PJe.", tags: ["Minutas DOCX", "Citações", "Revisão", "Anexos PJe"] },
  { title: "Acompanhamento e gestão", text: "Controle prazos, publicações, honorários e quem viu o quê.", tags: ["Prazos", "Publicações", "Honorários", "E-mails", "Auditoria", "+"] },
];

/** What a module of a stage includes, opened under it. */
const moduleDetails: Record<string, { title: string; description: string }> = {
  "Clientes": {
    title: "Cadastro e histórico de clientes",
    description: "Reúna dados de contato, áreas de atuação, observações, casos vinculados no Cofre e todas as tarefas e reuniões de cada cliente.",
  },
  "Portal do Cliente": {
    title: "Portal do Cliente com convite próprio",
    description: "Compartilhe somente os PDFs, arquivos e cobranças que escolher publicar, com orientação para assinatura pelo gov.br.",
  },
  "Propostas OAB": {
    title: "Propostas e tabelas de honorários OAB",
    description: "Monte cenários de contratação, êxito estimado e total, mantendo versões organizadas antes de fechar com o cliente.",
  },
  "Cofre": {
    title: "Cofre de casos e documentos",
    description: "Cada caso é um espaço com páginas, arquivos, pastas públicas ou restritas, participantes e histórico completo.",
  },
  "Autos OCR": {
    title: "Leitura integral de autos e PDFs escaneados",
    description: "O Jud extrai texto de PDFs digitalizados e documentos longos para responder perguntas com base nos autos reais do caso.",
  },
  "Jurisprudência": {
    title: "Pesquisa de jurisprudência nos tribunais",
    description: "Busque decisões com ementa, inteiro teor, relevância e link direto para a fonte oficial antes de citar.",
  },
  "Marcas WIPO": {
    title: "Busca de marcas na base WIPO",
    description: "Consulte registros e pedidos de marca no Global Brand Database com histórico privado por advogado.",
  },
  "Cálculos": {
    title: "Cálculos jurídicos com memória detalhada",
    description: "Elabore cálculos e guarde cada versão, com a tabela completa da memória de cálculo pronta para conferência.",
  },
  "Minutas DOCX": {
    title: "Minutas no modelo Word do escritório",
    description: "O Jud redige peças aplicando a fonte, o tamanho, as margens e o espaçamento do modelo DOCX da sua banca.",
  },
  "Citações": {
    title: "Conferência de citações com a fonte",
    description: "Cada citação da minuta é comparada com a fonte original; o que precisar de atenção aparece destacado para revisão.",
  },
  "Revisão": {
    title: "Quadro de revisão humana",
    description: "Acompanhe itens para revisão, em revisão e revisados, conferindo fontes, trechos alterados e checklist da peça.",
  },
  "Anexos PJe": {
    title: "Divisão e preparo de anexos para o PJe",
    description: "Separe PDFs escaneados em arquivos nomeados e prontos para protocolo a partir dos documentos citados na petição.",
  },
  "Prazos": {
    title: "Tarefas, agenda e prazos do caso",
    description: "Controle prazos processuais, tarefas pessoais ou de casos compartilhados e reuniões sincronizadas com o calendário.",
  },
  "Publicações": {
    title: "Acompanhamento de movimentações e publicações",
    description: "Vincule o número do processo ao caso para acompanhar novas publicações judiciais diretamente no escritório.",
  },
  "Honorários": {
    title: "Parcelas, baixas e saldos do escritório",
    description: "Divida honorários em parcelas, acompanhe vencimentos do mês e registre recebimentos com histórico auditável.",
  },
  "E-mails": {
    title: "Caixa de entrada integrada ao caso",
    description: "Conecte o Gmail para ler mensagens, gerar resumos por período e preparar respostas que só saem após sua confirmação.",
  },
  "Auditoria": {
    title: "Trilha de auditoria imutável do escritório",
    description: "Consulte entradas, dispositivos, downloads, compartilhamentos e ações do Jud, com exportação em CSV quando precisar.",
  },
  "+": {
    title: "Personalização e integrações do escritório",
    description: "Adicione regras e base de conhecimento próprias ao Jud, conecte Google Drive e Docs, WhatsApp Business e mensagens.",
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

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const sync = () => setScrolly(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useGSAP(() => {
    if (!scrolly || !section.current) return;
    const articles = gsap.utils.toArray<HTMLElement>("[data-stage-text]", section.current);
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
    ScrollTrigger.create({ trigger: section.current, start: "top top", end: "bottom bottom", scrub: 0.6, animation: timeline });
    // The section has just grown into its scroll; every trigger on the page measures again.
    ScrollTrigger.refresh();
  }, { dependencies: [scrolly], scope: section, revertOnUpdate: true });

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
                        <button key={tag} type="button" aria-pressed={selected} aria-label={tag === "+" ? "Mais recursos" : undefined}
                          onClick={() => setOpen(selected ? null : { stage, tag })}
                          className={cn("inline-flex min-h-11 items-center rounded-full px-4 text-[14px] transition-colors duration-150 ease-(--ease) md:min-h-9", focusRing,
                            selected ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground hover:bg-selected")}>
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                  <div aria-live="polite">
                    {detail && (
                      <div className="mt-6 max-w-[52ch]">
                        <p className="text-[16px] font-medium">{detail.title}</p>
                        <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">{detail.description}</p>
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
