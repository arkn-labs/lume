import type { Metadata, Viewport } from "next";
import type { ComponentType } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { AccessCard } from "@/components/landing/access-card";
import { sans } from "@/components/landing/fonts";
import { ApprovalMedia, ConversationMedia, ModulesMedia, SuggestionsMedia } from "@/components/landing/landing-media";
import { LandingAnnouncement, LandingCaseJourney, LandingHeader, LandingMotion, LandingTestimonials } from "@/components/landing/landing-motion";
import { LandingPreview } from "@/components/landing/landing-preview";
import { TaskCarousel } from "@/components/landing/task-carousel";
import { LumeMark } from "@/components/lume-mark";
import { parseMessageClaimToken } from "@/components/messaging/claim-token";
import { InstallApp } from "@/components/pwa-provider";
import { getSession } from "@/lib/session";
import { turnstileSiteKey } from "@/lib/turnstile";
import { cn } from "@/lib/utils";

const title = "Lume | Software jurídico para advogados e escritórios";
const description = "Organize documentos por caso, prepare minutas com IA e acompanhe clientes, tarefas, prazos e honorários. Para advogados autônomos e pequenos escritórios.";
const siteUrl = "https://lume.software/";

/** The browser's bar takes the sky at the top of the hero. */
export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#0D5093" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: siteUrl },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: siteUrl,
    siteName: "Lume",
    title,
    description,
    images: [{ url: `${siteUrl}icons/icon-512.png`, width: 512, height: 512, alt: "Lume" }],
  },
  twitter: { card: "summary", title, description, images: [`${siteUrl}icons/icon-512.png`] },
};

/** An invitation or a message claim carries a token in the address; no referrer may take it along. */
export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const { invite, messageClaim } = await searchParams;
  return invite || messageClaim ? { ...metadata, referrer: "no-referrer" } : metadata;
}

/** What the access card needs from the address and the session. */
async function access(searchParams: SearchParams) {
  const params = await searchParams;
  const invite = typeof params.invite === "string" && /^[A-Za-z0-9_-]{43}$/.test(params.invite) ? params.invite : undefined;
  const signedIn = await getSession().then(Boolean).catch(() => false);
  return { invite, messageClaim: parseMessageClaimToken(params.messageClaim), signedIn, challengeKey: turnstileSiteKey() };
}

/** The features, alternating text and media. Each media sits in its own panel of daylight. */
const rows: { id: string; title: string; text: string[]; panel: string; photo?: string; lines?: boolean; Media: ComponentType }[] = [
  {
    id: "dia-a-dia",
    title: "O dia a dia do escritório, mais leve",
    text: [
      "Converse com o Lume num só lugar, ao lado de todas as telas. Pergunte pelos prazos de um caso, peça o resumo dos e-mails de um cliente ou uma pesquisa de jurisprudência. Com um caso ou um documento aberto, o Lume já sabe de onde partir.",
      "Ele guarda o que você ensina sobre o escritório, e as respostas seguem o seu jeito de trabalhar.",
      "No navegador do computador e do celular, ou instalado na tela inicial.",
    ],
    // The conversation sits low on the right, over the desk and the window, clear of the person.
    panel: "items-end justify-end bg-[#E9EEF2]",
    photo: "/media/escritorio.webp",
    Media: ConversationMedia,
  },
];

const questions = [
  { q: "Para quem é o Lume?", a: "Para advogados autônomos e pequenos escritórios que querem reunir documentos, prazos, tarefas e honorários de cada caso num só lugar e preparar minutas com IA." },
  { q: "O Lume envia ou apaga algo sem a minha confirmação?", a: "Não. Antes de enviar uma mensagem, apagar um arquivo, sobrescrever um rascunho ou falar com um tribunal, o Lume mostra o que vai fazer e só segue depois que você confirma." },
  { q: "Como o Lume trata as citações das minutas?", a: "O Lume compara cada citação com a fonte. As que não batem, ou que não puderam ser conferidas, aparecem numa lista para você revisar antes de usar a peça." },
  { q: "Outros escritórios veem os meus casos?", a: "Não. Cada escritório acessa apenas os próprios casos e documentos." },
  { q: "A minuta sai no formato do meu escritório?", a: "Sim. Envie o modelo do Word do escritório e a peça sai em DOCX com a fonte, as margens e o espaçamento dele." },
  { q: "Meus clientes podem acompanhar o caso?", a: "Sim. Pelo Portal do cliente, você compartilha com o cliente o que escolher de cada caso." },
  { q: "Funciona no celular?", a: "Sim. O Lume funciona no navegador do celular, pode ser instalado na tela inicial e avisa sobre prazos e tarefas." },
];

/** What the product already does, set under the access like figures on a statement. */
const facts = [
  { label: "Cada citação", value: "conferida com a fonte" },
  { label: "Cada envio", value: "espera você confirmar" },
  { label: "Cada escritório", value: "vê só os próprios casos" },
];

/** What protects the office's data, each one something the product does today (docs/auditoria-e-registros.md). */
const safeguards = [
  { title: "Só o seu escritório", text: "Cada escritório acessa apenas os próprios casos e documentos. Pelo Portal do cliente, o cliente vê só o que você compartilhar." },
  { title: "Tudo fica registrado", text: "Acessos, downloads, compartilhamentos, exclusões e cada ação do Lume ficam na Atividade do escritório, sem edição, e saem em CSV quando você precisar." },
  { title: "Alertas na hora", text: "Uma entrada por um dispositivo novo, senhas erradas em sequência ou muitos downloads em pouco tempo geram um aviso. A troca de senha chega por e-mail." },
  { title: "Sessões sob controle", text: "Veja onde a conta está aberta, encerre uma sessão ou saia de todos os dispositivos de uma vez." },
  { title: "Seus dados, sua decisão", text: "Exporte os dados do escritório quando quiser ou peça a exclusão do escritório." },
  { title: "Seus casos não treinam modelos do Lume", text: "O Lume não usa o conteúdo privado dos escritórios para treinar modelos próprios de uso geral." },
];

const website = { "@context": "https://schema.org", "@type": "WebSite", name: "Lume", url: siteUrl, inLanguage: "pt-BR" };
const faq = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  inLanguage: "pt-BR",
  mainEntity: questions.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
};

const footerColumns: { label: string; links: { href: string; text: string; access?: "entrar" | "criar" }[] }[] = [
  {
    label: "ETAPAS DO CASO",
    links: [
      { href: "#jornada", text: "Triagem e Atendimento" },
      { href: "#jornada", text: "Pesquisa e Estratégia" },
      { href: "#jornada", text: "Redação e Protocolo" },
      { href: "#jornada", text: "Acompanhamento e Gestão" },
      { href: "#explorar-modulos", text: "Módulos principais" },
    ],
  },
  {
    label: "PARA QUEM",
    links: [
      { href: "#plataforma", text: "Advocacia Autônoma" },
      { href: "#plataforma", text: "Pequenos Escritórios" },
      { href: "#depoimentos", text: "Sociedades e Associados" },
      { href: "#vantagem", text: "Contencioso Cível e Trabalhista" },
      { href: "#vantagem", text: "Consultivo e Empresarial" },
    ],
  },
  {
    label: "PLATAFORMA",
    links: [
      { href: "#dia-a-dia", text: "O Lume no dia a dia" },
      { href: "#nada-sai-sem-voce", text: "Nada sai sem você" },
      { href: "#modulos", text: "Tudo parte do caso" },
      { href: "#seguranca", text: "Segurança e Sigilo" },
      { href: "/labs", text: "Lume Labs" },
      { href: "#depoimentos", text: "Depoimentos" },
    ],
  },
  {
    label: "RECURSOS",
    links: [
      { href: "#acesso", text: "Criar conta", access: "criar" },
      { href: "#acesso", text: "Entrar no escritório", access: "entrar" },
      { href: "/client", text: "Portal do cliente" },
      { href: "#perguntas", text: "Perguntas frequentes" },
      { href: "#apresentacao", text: "Apresentação" },
    ],
  },
];

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";
const quietLink = cn("inline-flex min-h-11 items-center rounded-full px-3 text-[15px] text-[#0D1B2E]/70 transition-colors hover:text-[#0D1B2E] md:min-h-9", focusRing);
const footerCellLink = cn("inline-flex min-h-10 items-center rounded-lg px-2.5 py-1.5 text-[14px] text-[#0D1B2E]/70 transition-colors hover:bg-[#0D1B2E]/5 hover:text-[#0D1B2E]", focusRing);
const footerMetaLink = cn("inline-flex min-h-9 items-center rounded-full px-2.5 text-[13.5px] text-[#0D1B2E]/65 transition-colors hover:text-[#0D1B2E]", focusRing);
const pill = cn("inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] transition-colors", focusRing);

export default async function Landing({ searchParams }: { searchParams: SearchParams }) {
  const card = await access(searchParams);
  return (
    <div className={cn(sans.className, "landing-day type-lora min-h-dvh bg-white text-[#0D1B2E]")}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, "\\u003c") }} />
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:border focus:bg-background focus:px-4 focus:py-2">Ir para o conteúdo</a>
      <LandingMotion />
      <LandingAnnouncement />

      <LandingHeader watch="acesso">
        <div className="flex h-16 items-center gap-2 px-4 sm:px-6">
          <Link prefetch={false} href="/" aria-label="Lume, início" className={cn("inline-flex min-h-11 items-center gap-2.5 rounded-full px-2 text-[20px] font-medium tracking-[-0.02em]", focusRing)}>
            <LumeMark width={22} height={22} aria-hidden="true" /><span className="max-sm:sr-only">Lume</span>
          </Link>
          <nav aria-label="Acesso" className="ml-auto flex items-center gap-1.5">
            <a href="#acesso" data-access="entrar" className={quietLink}>Entrar</a>
            <a href="#acesso" data-access="criar" className={cn(pill, "h-10 bg-[#0D1B2E] px-4 font-medium text-white hover:bg-[#1A2B44]")}>Criar conta</a>
          </nav>
        </div>
      </LandingHeader>

      <main id="conteudo">
        {/* The hero is daylight: Themis against the sky on the right, and on the open sky to the left the
            heading, the access and what the Lume guarantees, in white, with no card under them. */}
        <section id="acesso" aria-labelledby="hero-title" className="relative isolate flex flex-col overflow-hidden bg-linear-to-b from-[#0D5093] to-[#12569E] text-white lg:min-h-dvh">
          <div aria-hidden="true" className="absolute inset-0 -z-10 max-lg:hidden">
            <Image src="/media/themis.webp" alt="" fill priority unoptimized sizes="100vw" className="object-cover object-[35%_40%]" />
            {/* A breath of the sky's own blue behind the text, gone before the statue. */}
            <div className="absolute inset-0 bg-linear-to-r from-[#0D5093]/60 via-[#0D5093]/15 via-45% to-transparent to-60%" />
          </div>
          {/* Fine diagonal lines in the top left corner, like light through the air. */}
          <div aria-hidden="true" className="sky-lines pointer-events-none absolute top-0 left-0 -z-10 h-[70%] w-[min(100%,720px)]" />

          <div className="relative z-10 mx-auto flex w-full max-w-[1320px] flex-1 flex-col px-6 pt-[calc(1.75rem+env(safe-area-inset-top))] sm:px-10 lg:pt-10">
            <Link prefetch={false} href="/" aria-label="Lume, início" className="-ml-2 inline-flex min-h-11 items-center gap-2.5 self-start rounded-full px-2 text-[22px] font-medium tracking-[-0.02em] outline-none focus-visible:ring-2 focus-visible:ring-white">
              <LumeMark width={28} height={28} aria-hidden="true" />Lume
            </Link>
            <div className="flex max-w-[480px] flex-1 flex-col justify-center gap-8 py-12 lg:py-8 xl:max-w-[540px]">
              <div className="grid gap-5">
                <h1 id="hero-title" className="text-[28px] leading-[1.18] font-normal tracking-[-0.025em] text-balance sm:text-[36px] xl:text-[40px]">
                  <strong className="font-semibold text-white">O Lume</strong> é a plataforma jurídica de ponta a ponta, nativa em Superinteligência, feita para advogados e escritórios.
                </h1>
                <p className="max-w-[480px] text-[16px] leading-relaxed text-white/85 sm:text-[17px]">
                  Isso significa peças jurídicas rápidas com conferência de fontes, acompanhamento de casos e gestão de clientes que entendem a sua rotina.
                </p>
              </div>
              <AccessCard anchor="acesso" {...card} />
            </div>
            <dl className="grid gap-x-6 gap-y-4 self-start border-t border-white/25 pt-5 pb-4 sm:max-w-[560px] sm:pb-10 sm:grid-cols-3 lg:max-w-none lg:grid-cols-[repeat(3,max-content)] lg:gap-x-10 lg:pb-12">
              {facts.map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-[13px] text-white/70">{label}</dt>
                  <dd className="mt-1 text-[17px] leading-snug tracking-[-0.01em]">{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* On a phone the statue comes right after the text, rising out of the same sky: the photograph is
              drawn a little larger than its box and held by its foot, so the frame keeps her and the scale
              and leaves the empty sky above out. */}
          <div aria-hidden="true" className="relative -mt-12 aspect-[4/5] overflow-hidden mask-[linear-gradient(180deg,transparent,#000_20%)] sm:aspect-[16/11] lg:hidden">
            <div className="absolute inset-x-0 bottom-0 h-[115%]">
              <Image src="/media/themis.webp" alt="" fill unoptimized sizes="100vw" className="object-cover object-[92%_100%]" />
            </div>
          </div>
        </section>

        <LandingTestimonials />
        <LandingCaseJourney />

        <div className="mx-auto max-w-[1240px] px-5 py-4 sm:px-8 lg:py-8">
          {rows.map(({ id, title: heading, text, panel, photo, lines, Media }, index) => (
            <section key={id} id={id} aria-labelledby={`${id}-title`} data-reveal className="grid scroll-mt-20 items-center gap-10 py-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-16">
              <div className={cn("flex max-w-[460px] flex-col gap-4", index % 2 && "lg:order-2 lg:pl-6")}>
                <h2 id={`${id}-title`} className="mb-2 text-[34px] leading-[1.06] font-medium tracking-[-0.03em] text-balance lg:text-[44px]">{heading}</h2>
                {text.map((paragraph) => <p key={paragraph} className="text-[17px] leading-relaxed text-[#0D1B2E]/70">{paragraph}</p>)}
              </div>
              {/* PLACEHOLDER: a capture of the system replaces the drawn media (landing-media.tsx). */}
              <div className={cn("relative isolate flex min-h-[380px] items-center justify-center overflow-hidden rounded-[28px] px-5 py-10 sm:p-10 lg:aspect-[4/3.2] lg:min-h-0", panel, index % 2 && "lg:order-1")}>
                {photo && <Image src={photo} alt="" fill unoptimized sizes="(min-width: 1024px) 700px, 100vw" className="-z-10 object-cover object-[30%_50%]" />}
                {lines && <div aria-hidden="true" className="sky-lines absolute top-0 left-0 -z-10 h-[70%] w-[70%]" />}
                <Media />
              </div>
            </section>
          ))}
        </div>

        {/* The manifesto: the one sentence set in Lora, the office's own face. */}
        <section aria-labelledby="manifesto-title" data-reveal className="border-y border-[#0D1B2E]/10 px-5 py-24 sm:py-32 lg:py-40">
          <h2 id="manifesto-title" className="mx-auto max-w-[960px] text-center font-(family-name:--font-lora) text-[34px] leading-[1.18] tracking-[-0.02em] text-balance md:text-[48px] lg:text-[60px]">No Lume, construímos o software jurídico que trabalha ao lado do advogado, e não no lugar dele.</h2>
        </section>

        <section id="perguntas" aria-labelledby="perguntas-title" data-reveal className="scroll-mt-20 px-5 py-20 lg:py-28">
          <div className="mx-auto max-w-[760px]">
            <h2 id="perguntas-title" className="text-center text-[40px] leading-[1.06] font-medium tracking-[-0.035em] lg:text-[52px]">Perguntas frequentes</h2>
            <div className="mt-12 border-t border-[#0D1B2E]/10">
              {questions.map(({ q, a }) => (
                <details key={q} className="group border-b border-[#0D1B2E]/10">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[18px] leading-snug tracking-[-0.01em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1764D2] [&::-webkit-details-marker]:hidden">
                    {q}
                    <ChevronDown className="size-4 shrink-0 text-[#0D1B2E]/50 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                  </summary>
                  <p className="pb-6 text-[16px] leading-relaxed text-[#0D1B2E]/70">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="mt-20 border-t border-[#0D1B2E]/10 bg-white">
        {/* 5-column bordered grid */}
        <div className="border-b border-[#0D1B2E]/10">
          <div className="mx-auto max-w-[1320px] px-3 sm:px-6">
            <div className="grid border-x border-[#0D1B2E]/10 sm:grid-cols-2 lg:grid-cols-5">
              {/* Column 1: Stacked Lume mark & brand */}
              <div className="flex flex-col items-center justify-center border-b border-[#0D1B2E]/10 p-10 sm:col-span-2 lg:col-span-1 lg:border-r lg:border-b-0">
                <Link
                  prefetch={false}
                  href="/"
                  aria-label="Lume, início"
                  className={cn("group flex flex-col items-center gap-3 rounded-2xl p-3 text-[#0D5093] transition-colors hover:text-[#1764D2]", focusRing)}
                >
                  <LumeMark width={64} height={64} aria-hidden="true" />
                  <span className="text-[28px] leading-none font-semibold tracking-[-0.03em] text-[#0D1B2E]">Lume</span>
                </Link>
              </div>

              {/* Columns 2-5: Navigation groups */}
              {footerColumns.map(({ label, links }, colIndex) => (
                <nav
                  key={label}
                  aria-label={label}
                  className={cn(
                    "flex flex-col p-6 sm:p-8",
                    colIndex < footerColumns.length - 1 && "border-b border-[#0D1B2E]/10 lg:border-r lg:border-b-0",
                    colIndex % 2 === 0 && "sm:max-lg:border-r sm:max-lg:border-[#0D1B2E]/10",
                  )}
                >
                  <p className="px-2.5 text-[12px] font-semibold tracking-[0.04em] text-[#0D1B2E] uppercase">
                    {label}
                  </p>
                  <ul className="mt-4 flex flex-col gap-1">
                    {links.map(({ href, text, access: mode }) => (
                      <li key={text}>
                        {href.startsWith("#") ? (
                          <a href={href} data-access={mode} className={footerCellLink}>{text}</a>
                        ) : (
                          <Link prefetch={false} href={href} className={footerCellLink}>{text}</Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </nav>
              ))}
            </div>
          </div>
        </div>

        {/* Legal & social inline row */}
        <div className="mx-auto max-w-[1320px] px-3 sm:px-6">
          <div className="border-x border-[#0D1B2E]/10 py-8">
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 px-4 text-center">
              <Link prefetch={false} href="/politica-privacidade" className={footerMetaLink}>Privacidade</Link>
              <Link prefetch={false} href="/termos-de-uso" className={footerMetaLink}>Termos de uso</Link>
              <a href="#perguntas" className={footerMetaLink}>Perguntas</a>
              <span aria-hidden="true" className="mx-2 hidden h-px w-10 bg-[#0D1B2E]/15 sm:inline-block" />
              <a href="mailto:contato@lume.software" className={footerMetaLink}>E-mail</a>
              <a href="#acesso" data-access="entrar" className={footerMetaLink}>Entrar</a>
              <InstallApp label="Instalar o Lume" className="rounded-full text-[13.5px]" />
              <span className="px-2.5 text-[13.5px] text-[#0D1B2E]/50">© 2026 Lume</span>
            </div>
          </div>
        </div>

        {/* Panoramic daylight courthouse artwork occupying the full viewport width */}
        <div aria-hidden="true" className="relative aspect-[16/7] w-full overflow-hidden border-t border-[#0D1B2E]/10 sm:aspect-[16/5.5]">
          <Image
            src="/media/footer-horizon.webp"
            alt=""
            fill
            unoptimized
            sizes="100vw"
            className="object-cover object-[50%_15%]"
          />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-linear-to-b from-white via-white/70 to-transparent" />
        </div>
      </footer>
    </div>
  );
}
