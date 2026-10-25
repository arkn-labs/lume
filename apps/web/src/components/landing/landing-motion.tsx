"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Compass, FilePen, FolderOpen, Info, Layers, ShieldCheck, Sparkles, UserRound, X } from "lucide-react";
import { cn } from "@/lib/utils";

const EASE = "cubic-bezier(.16, 1, .3, 1)";

/**
 * Dismissible announcement bar at the top of the landing page.
 */
export function LandingAnnouncement() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div
      role="region"
      aria-label="Novidade"
      className="relative z-50 flex min-h-10 items-center justify-center bg-[#0D1B2E] px-11 py-2 text-center text-[13.5px] leading-snug text-white"
    >
      <p className="text-balance">
        <span className="text-white/80">Lançamento oficial · </span>
        <strong className="font-medium text-white">Lume v0.1.0 em beta aberto</strong>
      </p>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Fechar aviso"
        className="absolute right-2 inline-flex size-8 items-center justify-center rounded-full text-white/70 transition-colors outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white max-md:right-1 max-md:size-11"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Sections marked `data-reveal` fade in and rise once as they enter the viewport. What is already on
 * screen when the page loads stays put, and under reduced motion nothing moves. A section that takes
 * the keyboard focus shows at once, so focus never lands on something invisible.
 */
export function LandingMotion() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const pending = new Set([...document.querySelectorAll<HTMLElement>("[data-reveal]")].filter(element => element.getBoundingClientRect().top > window.innerHeight));
    const show = (element: HTMLElement, animate: boolean) => {
      if (!pending.delete(element)) return;
      observer.unobserve(element);
      element.style.opacity = "";
      if (animate) element.animate([{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], { duration: 700, easing: EASE });
    };
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) show(entry.target as HTMLElement, true);
    }, { rootMargin: "0px 0px -8% 0px" });
    for (const element of pending) { element.style.opacity = "0"; observer.observe(element); }
    const onFocus = (event: FocusEvent) => {
      const section = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-reveal]") : null;
      if (section) show(section, false);
    };
    document.addEventListener("focusin", onFocus);
    return () => {
      observer.disconnect();
      document.removeEventListener("focusin", onFocus);
      for (const element of pending) element.style.opacity = "";
    };
  }, []);
  return null;
}

/**
 * The fixed header. It stays out of the way while the hero's sky (`#${watch}`) fills the top of the
 * screen, where the hero already carries the mark and the access, and slides in once it is passed.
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
      className={cn("fixed inset-x-0 top-0 z-40 bg-linear-to-b from-background via-background/85 to-transparent pt-[env(safe-area-inset-top)] transition-[translate,opacity] duration-500 ease-(--ease)",
        !shown && "-translate-y-full opacity-0")}>
      {children}
    </header>
  );
}

/*
 * PLACEHOLDERS: 3 generic testimonials with generic names, roles and profile silhouettes.
 */
const testimonials = [
  {
    quote: "No minuto em que abro o caso e envio os autos, a minuta já volta no modelo do escritório, com as citações conferidas e os próximos prazos organizados.",
    name: "Advogado(a) Titular",
    role: "Sócio(a) · Escritório Cível e Empresarial",
    action: "Ver como funciona no dia a dia",
    href: "#deixe-com-o-lume",
  },
  {
    quote: "Antes de qualquer envio ou alteração nos rascunhos, o Lume mostra o plano completo e espera a minha confirmação. Tenho velocidade sem abrir mão do controle.",
    name: "Advogado(a) Associado(a)",
    role: "Contencioso Estratégico · Sociedade de Advogados",
    action: "Conhecer o controle de aprovações",
    href: "#nada-sai-sem-voce",
  },
  {
    quote: "Documentos do Cofre, prazos, honorários e o Portal do cliente conversam no mesmo lugar. Cada cliente acompanha apenas o que decidimos compartilhar.",
    name: "Advogado(a) Autônomo(a)",
    role: "Titular · Advocacia Especializada",
    action: "Explorar os módulos do escritório",
    href: "#modulos",
  },
];

/**
 * Testimonial section with 3 placeholder quotes, generic lawyer profile card and switcher controls.
 */
export function LandingTestimonials() {
  const [index, setIndex] = useState(0);
  const current = testimonials[index];

  return (
    <section id="depoimentos" aria-label="Depoimentos" data-reveal className="scroll-mt-20 border-b border-[#0D1B2E]/10 bg-[#FAFCFE]">
      <div className="mx-auto max-w-[1320px] px-3 sm:px-6">
        <div className="flex flex-col items-center border-x border-[#0D1B2E]/10 px-4 py-16 sm:px-10 sm:py-24 lg:px-16 lg:py-28">
          {/* Minimalist switcher */}
          <div className="mb-8 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIndex(prev => (prev - 1 + testimonials.length) % testimonials.length)}
              aria-label="Depoimento anterior"
              className="inline-flex size-8 items-center justify-center rounded-full text-[#0D1B2E]/40 transition-colors outline-none hover:bg-[#0D1B2E]/5 hover:text-[#0D1B2E] focus-visible:ring-2 focus-visible:ring-ring max-md:size-10"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Escolher depoimento">
              {testimonials.map((item, i) => (
                <button
                  key={item.name}
                  type="button"
                  role="tab"
                  aria-selected={i === index}
                  aria-label={`Depoimento ${i + 1} de ${testimonials.length}`}
                  onClick={() => setIndex(i)}
                  className="group inline-flex size-6 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:size-9"
                >
                  <span
                    className={cn(
                      "block h-1.5 rounded-full transition-all duration-300",
                      i === index ? "w-6 bg-[#0D5093]" : "w-1.5 bg-[#0D1B2E]/20 group-hover:bg-[#0D1B2E]/40",
                    )}
                  />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setIndex(prev => (prev + 1) % testimonials.length)}
              aria-label="Próximo depoimento"
              className="inline-flex size-8 items-center justify-center rounded-full text-[#0D1B2E]/40 transition-colors outline-none hover:bg-[#0D1B2E]/5 hover:text-[#0D1B2E] focus-visible:ring-2 focus-visible:ring-ring max-md:size-10"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>

          {/* Large centered quote */}
          <blockquote className="mx-auto max-w-[960px] text-center">
            <p className="text-[28px] leading-[1.12] font-medium tracking-[-0.035em] text-balance text-[#0D1B2E] sm:text-[40px] lg:text-[48px]">
              “{current.quote}”
            </p>
          </blockquote>

          {/* Testimonial author info matching wireframe: circle avatar, centered name & role, no container */}
          <div className="mt-8 flex flex-col items-center text-center sm:mt-10">
            <div
              aria-hidden="true"
              className="mb-3 flex size-12 items-center justify-center rounded-full bg-[#0D5093]/10 text-[#0D5093] sm:size-14"
            >
              <UserRound className="size-6 stroke-[1.8] sm:size-7" />
            </div>
            <p className="text-[15px] font-medium tracking-[-0.01em] text-[#0D1B2E] sm:text-[16px]">
              {current.name}
            </p>
            <p className="mt-0.5 text-[13px] text-[#0D1B2E]/60 sm:text-[13.5px]">
              {current.role}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export const moduleDetails: Record<string, { title: string; description: string }> = {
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
    description: "O Lume extrai texto de PDFs digitalizados e documentos longos para responder perguntas com base nos autos reais do caso.",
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
    description: "O Lume redige peças aplicando a fonte, o tamanho, as margens e o espaçamento do modelo DOCX da sua banca.",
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
    description: "Consulte entradas, dispositivos, downloads, compartilhamentos e ações do Lume, com exportação em CSV quando precisar.",
  },
  "+": {
    title: "Personalização e integrações do escritório",
    description: "Adicione regras e base de conhecimento próprias ao Lume, conecte Google Drive e Docs, WhatsApp Business e mensagens.",
  },
};

type JourneyStage = {
  title: string;
  subtitle: string;
  caption: string;
  tags: string[];
  cta: string;
  darkCta?: boolean;
  ButtonIcon: typeof FolderOpen;
  CornerArt: () => ReactNode;
};

const journeyStages: JourneyStage[] = [
  {
    title: "Triagem e Atendimento",
    subtitle: "Organize a chegada do cliente, os documentos iniciais e a abertura do caso",
    caption: "Módulos incluídos nesta etapa:",
    tags: ["Clientes", "Portal do Cliente", "Propostas OAB", "Cofre"],
    cta: "Começar nesta etapa",
    ButtonIcon: FolderOpen,
    CornerArt: () => (
      <svg viewBox="0 0 120 120" fill="none" className="size-28 text-[#0D5093]" aria-hidden="true">
        <circle cx="88" cy="34" r="46" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 3" className="opacity-35" />
        <circle cx="92" cy="30" r="32" fill="currentColor" className="opacity-12" />
        <path d="M58 26h44v52a8 8 0 0 1-8 8H66a8 8 0 0 1-8-8V26Z" stroke="currentColor" strokeWidth="1.75" className="opacity-70" />
        <path d="M68 42h24M68 52h18M68 62h20" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" className="opacity-55" />
      </svg>
    ),
  },
  {
    title: "Pesquisa e Estratégia",
    subtitle: "Analise os autos completos, busque precedentes e estruture os cálculos",
    caption: "Módulos incluídos nesta etapa:",
    tags: ["Autos OCR", "Jurisprudência", "Marcas WIPO", "Cálculos", "Cofre"],
    cta: "Começar nesta etapa",
    ButtonIcon: Compass,
    CornerArt: () => (
      <svg viewBox="0 0 120 120" fill="none" className="size-28 text-[#0D5093]" aria-hidden="true">
        <circle cx="84" cy="36" r="44" stroke="currentColor" strokeWidth="1.2" className="opacity-25" />
        <circle cx="84" cy="36" r="28" fill="currentColor" className="opacity-12" />
        <circle cx="80" cy="38" r="18" stroke="currentColor" strokeWidth="1.75" className="opacity-75" />
        <path d="m93 51 14 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="opacity-75" />
        <path d="M73 35h14M73 41h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="opacity-55" />
      </svg>
    ),
  },
  {
    title: "Redação e Protocolo",
    subtitle: "Elabore peças no modelo da banca, revise citações e separe anexos para o PJe",
    caption: "Módulos incluídos nesta etapa:",
    tags: ["Minutas DOCX", "Citações", "Revisão", "Anexos PJe", "Cofre", "Jurisprudência"],
    cta: "Começar nesta etapa",
    ButtonIcon: FilePen,
    CornerArt: () => (
      <svg viewBox="0 0 120 120" fill="none" className="size-28 text-[#0D5093]" aria-hidden="true">
        <path d="M44 18c26 6 46 26 52 52" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 3" className="opacity-35" />
        <circle cx="88" cy="32" r="34" fill="currentColor" className="opacity-12" />
        <path d="M60 66 92 34l8 8-32 32-11 3 3-11Z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" className="opacity-75" />
        <path d="M52 84h40" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" className="opacity-45" />
      </svg>
    ),
  },
  {
    title: "Acompanhamento e Gestão",
    subtitle: "Controle prazos, publicações, parcelas de honorários e o sigilo do escritório",
    caption: "Escolha os recursos para a sua rotina:",
    tags: ["Prazos", "Publicações", "Honorários", "E-mails", "Auditoria", "Portal do Cliente", "+"],
    cta: "Personalizar meu escritório",
    darkCta: true,
    ButtonIcon: Layers,
    CornerArt: () => (
      <svg viewBox="0 0 120 120" fill="none" className="size-28 text-[#0D1B2E]" aria-hidden="true">
        <circle cx="88" cy="32" r="36" fill="currentColor" className="opacity-8" />
        <path d="M78 18 102 28v20c0 16-10 28-24 34-14-6-24-18-24-34V28l24-10Z" stroke="currentColor" strokeWidth="1.75" className="opacity-75" />
        <path d="m70 46 6 6 12-13" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="opacity-75" />
      </svg>
    ),
  },
];

/**
 * 4-card section structured around the stages of a legal case, with interactive module pills.
 */
export function LandingCaseJourney() {
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const activeDetail = selectedTag ? moduleDetails[selectedTag] : null;

  return (
    <section id="jornada" aria-labelledby="jornada-title" data-reveal className="scroll-mt-20 border-b border-[#0D1B2E]/10 bg-[#FAFCFE]">
      {/* Header block inside the grid lines */}
      <div className="border-b border-[#0D1B2E]/10">
        <div className="mx-auto max-w-[1320px] px-3 sm:px-6">
          <div className="border-x border-[#0D1B2E]/10 px-4 pt-16 pb-10 sm:px-10 sm:pt-20 sm:pb-12">
            <h2 id="jornada-title" className="text-[34px] leading-[1.06] font-medium tracking-[-0.035em] text-balance text-[#0D1B2E] sm:text-[46px] lg:text-[52px]">
              Desenhado para cada etapa do seu caso
            </h2>
            <p className="mt-3 max-w-[680px] text-[17px] leading-relaxed text-[#0D1B2E]/65 sm:text-[18px]">
              Do primeiro atendimento ao protocolo e aos honorários, reunimos os módulos para cada fase do trabalho jurídico.
            </p>
          </div>
        </div>
      </div>

      {/* 4 stage cards */}
      <div className="mx-auto max-w-[1320px] px-3 sm:px-6">
        <div className="border-x border-[#0D1B2E]/10 px-4 py-10 sm:px-8 sm:py-14">
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {journeyStages.map(({ title, subtitle, caption, tags, cta, darkCta, ButtonIcon, CornerArt }) => (
              <div
                key={title}
                className="flex flex-col rounded-[24px] border border-[#0D1B2E]/10 bg-[#F3F6FA] p-2 shadow-(--shadow-float)"
              >
                {/* Top elevated inner white card with corner art */}
                <div className="relative isolate flex min-h-[176px] flex-col justify-end overflow-hidden rounded-[18px] border border-[#0D1B2E]/6 bg-white p-5 shadow-xs">
                  <div className="pointer-events-none absolute -top-2 -right-2 -z-10">
                    <CornerArt />
                  </div>
                  <h3 className="pr-14 text-[24px] leading-[1.12] font-medium tracking-[-0.025em] text-[#0D1B2E]">
                    {title}
                  </h3>
                  <p className="mt-2 max-w-[240px] text-[13.5px] leading-snug text-[#0D1B2E]/65">
                    {subtitle}
                  </p>
                </div>

                {/* Middle module tags area */}
                <div className="flex flex-1 flex-col items-center justify-center px-3 py-6 text-center">
                  <p className="text-[12px] text-[#0D1B2E]/60">{caption}</p>
                  <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5">
                    {tags.map((tag) => {
                      const isSelected = selectedTag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setSelectedTag(prev => (prev === tag ? null : tag))}
                          aria-pressed={isSelected}
                          className={cn(
                            "inline-flex min-h-7 items-center justify-center rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-9",
                            isSelected
                              ? "bg-[#0D5093] text-white shadow-2xs"
                              : "bg-[#E2EFFC] text-[#0D5093] hover:bg-[#CBE2FA]",
                          )}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Bottom CTA */}
                <div className="border-t border-[#0D1B2E]/8 p-2">
                  <a
                    href="#acesso"
                    data-access="criar"
                    className={cn(
                      "flex h-11 w-full items-center justify-center gap-2 rounded-[14px] px-4 text-[14px] font-medium shadow-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      darkCta
                        ? "bg-[#0D1B2E] text-white hover:bg-[#1A2B44]"
                        : "bg-[#1764D2] text-white hover:bg-[#0D5093]",
                    )}
                  >
                    <span>{cta}</span>
                    <ButtonIcon className="size-4 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              </div>
            ))}
          </div>

          {/* Interactive module detail card or helper prompt */}
          <div className="mt-8 flex flex-col items-center">
            {activeDetail ? (
              <div
                role="region"
                aria-live="polite"
                className="flex w-full max-w-[680px] items-start justify-between gap-4 rounded-[20px] border border-[#0D5093]/20 bg-white px-5 py-4 text-left shadow-sm"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-[#E2EFFC] text-[#0D5093]">
                    <Sparkles className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-[#E2EFFC] px-2 py-0.5 text-[11.5px] font-medium text-[#0D5093]">
                        {selectedTag}
                      </span>
                      <h4 className="text-[15px] font-medium text-[#0D1B2E]">{activeDetail.title}</h4>
                    </div>
                    <p className="mt-1 text-[14px] leading-relaxed text-[#0D1B2E]/70">{activeDetail.description}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTag(null)}
                  aria-label="Fechar detalhe do módulo"
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[#0D1B2E]/50 transition-colors outline-none hover:bg-[#0D1B2E]/5 hover:text-[#0D1B2E] focus-visible:ring-2 focus-visible:ring-ring max-md:size-11"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <p className="flex flex-wrap items-center justify-center gap-1.5 text-center text-[13.5px] text-[#0D5093]">
                <Info className="size-4 shrink-0" aria-hidden="true" />
                <span>Clique em qualquer</span>
                <span className="rounded-md bg-[#E2EFFC] px-2 py-0.5 text-[12px] font-medium text-[#0D5093]">Módulo</span>
                <span>para ver o que ele inclui</span>
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
