import type { Metadata, Viewport } from "next";
import type { ComponentType, ReactNode } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { BootScript } from "@/components/boot-script";
import { AccessCard } from "@/components/landing/access-card";
import { HeroSunrise, introScript } from "@/components/landing/hero-sunrise";
import { ApprovalMedia, ConversationMedia, HandoffMedia, ModulesMedia, SuggestionsMedia } from "@/components/landing/landing-media";
import { LandingHeader, LandingMotion } from "@/components/landing/landing-motion";
import { LandingPreview } from "@/components/landing/landing-preview";
import { TaskCarousel } from "@/components/landing/task-carousel";
import { LoopingVideo } from "@/components/looping-video";
import { LumeMark } from "@/components/lume-mark";
import { parseMessageClaimToken } from "@/components/messaging/claim-token";
import { InstallApp } from "@/components/pwa-provider";
import { getSession } from "@/lib/session";
import { turnstileSiteKey } from "@/lib/turnstile";
import { cn } from "@/lib/utils";

const title = "Lume | Software jurídico para advogados e escritórios";
const description = "Organize documentos por caso, prepare minutas com IA e acompanhe clientes, tarefas, prazos e honorários. Para advogados autônomos e pequenos escritórios.";
const siteUrl = "https://lume.software/";

/** The browser's bar takes the night of the page. */
export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#0B0E16" };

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
  return { invite, messageClaim: parseMessageClaimToken(params.messageClaim), signedIn: Boolean(await getSession()), challengeKey: turnstileSiteKey() };
}

const rows: { id: string; title: string; text: string[]; sky: string; Media: ComponentType }[] = [
  {
    id: "dia-a-dia",
    title: "O dia a dia do escritório, mais leve",
    text: [
      "Converse com o Lume num só lugar, ao lado de todas as telas. Pergunte pelos prazos de um caso, peça o resumo dos e-mails de um cliente ou uma pesquisa de jurisprudência. Com um caso ou um documento aberto, o Lume já sabe de onde partir.",
      "Ele guarda o que você ensina sobre o escritório, e as respostas seguem o seu jeito de trabalhar.",
      "No navegador do computador e do celular, ou instalado na tela inicial.",
    ],
    sky: "sunrise sunrise-rose",
    Media: ConversationMedia,
  },
  {
    id: "deixe-com-o-lume",
    title: "Deixe com o Lume",
    text: [
      "O Lume lê os arquivos inteiros do caso, inclusive PDFs escaneados, e escreve a minuta no modelo do Word do escritório, com a fonte, as margens e o espaçamento dele.",
      "Enquanto trabalha, ele mostra o plano: o que já fez e o que está fazendo. O documento abre numa aba, com os trechos alterados marcados, e cada citação é comparada com a fonte.",
    ],
    sky: "sunrise",
    Media: HandoffMedia,
  },
  {
    id: "nada-sai-sem-voce",
    title: "Nada sai sem você",
    text: [
      "Antes de enviar uma mensagem, apagar um arquivo, sobrescrever um rascunho ou falar com um tribunal, o Lume mostra o que vai fazer e espera a sua confirmação.",
      "Cada escritório acessa apenas os próprios casos e documentos. Pelo Portal do cliente, você compartilha com o cliente só o que escolher de cada caso.",
    ],
    sky: "sunrise sunrise-tide",
    Media: ApprovalMedia,
  },
  {
    id: "risque-da-lista",
    title: "Risque da lista",
    text: [
      "Com um caso ou um documento aberto, o painel do Lume sugere o que ele pode fazer dali: resumir o caso, redigir uma petição, pesquisar jurisprudência, conferir as citações.",
      "Escolha a sugestão e acompanhe cada passo no plano. O que sair do escritório continua passando por você.",
    ],
    sky: "sunrise sunrise-gold [--sun-x:30%]",
    Media: SuggestionsMedia,
  },
  {
    id: "modulos",
    title: "Tudo parte do caso",
    text: [
      "Cofre, Pesquisa, Escritório, Honorários, Cálculos e E-mails usam os mesmos casos. Um prazo cadastrado no Escritório aparece no caso, e o Lume lê os documentos que você guardou nele.",
      "Divida o honorário em parcelas e registre cada recebimento. Salve uma decisão no caso com o link da fonte. Conecte o Gmail e leia os e-mails do escritório no Lume.",
    ],
    sky: "sunrise sunrise-tide [--sun-x:70%]",
    Media: ModulesMedia,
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

const website = { "@context": "https://schema.org", "@type": "WebSite", name: "Lume", url: siteUrl, inLanguage: "pt-BR" };
const faq = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  inLanguage: "pt-BR",
  mainEntity: questions.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
};

const footerLinks: { label: string; links: { href: string; text: string; access?: "entrar" | "criar" }[] }[] = [
  { label: "Produto", links: [{ href: "#dia-a-dia", text: "O Lume no dia a dia" }, { href: "#nada-sai-sem-voce", text: "Nada sai sem você" }, { href: "#modulos", text: "Módulos" }, { href: "#perguntas", text: "Perguntas" }] },
  { label: "Conta", links: [{ href: "#acesso", text: "Criar conta", access: "criar" }, { href: "#acesso", text: "Entrar", access: "entrar" }, { href: "/client", text: "Portal do cliente" }] },
  { label: "Legal", links: [{ href: "/termos-de-uso", text: "Termos de uso" }, { href: "/politica-privacidade", text: "Privacidade" }] },
];

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";
const quietLink = cn("inline-flex min-h-11 items-center rounded-full px-3 text-[15px] text-foreground/80 transition-colors hover:text-foreground md:min-h-9", focusRing);
const pill = cn("inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] transition-colors", focusRing);

function Statement({ id, children, href, action, sunrise }: { id: string; children: ReactNode; href: string; action: string; sunrise?: string }) {
  return (
    <section aria-labelledby={id} data-reveal className="relative isolate overflow-hidden px-5 py-24 sm:py-32 lg:py-40">
      {/* A sunrise rising behind the sentence. */}
      {sunrise && <div aria-hidden="true" className={cn("horizon-arc absolute inset-x-[-40%] bottom-0 -z-10 h-[46%] sm:inset-x-[-10%] lg:inset-x-[8%]", sunrise)} />}
      <div className="mx-auto flex max-w-[960px] flex-col items-center text-center">
        <h2 id={id} className="text-[44px] leading-[1.06] font-normal tracking-[-0.03em] text-balance md:text-[64px] lg:text-[80px]">{children}</h2>
        <Link prefetch={false} href={href} className={cn(pill, "glass mt-10 hover:bg-selected")}>{action}</Link>
      </div>
    </section>
  );
}

export default async function Landing({ searchParams }: { searchParams: SearchParams }) {
  const card = await access(searchParams);
  return (
    <div className="dark landing-night type-lora min-h-dvh bg-background text-foreground">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, "\\u003c") }} />
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:border focus:bg-background focus:px-4 focus:py-2">Ir para o conteúdo</a>
      <BootScript code={introScript} />
      <LandingMotion />

      <LandingHeader watch="ceu">
        <div className="flex h-16 items-center gap-2 px-4 sm:px-6">
          <Link prefetch={false} href="/" aria-label="Lume, início" className={cn("inline-flex min-h-11 items-center gap-2.5 rounded-full px-2 text-[24px] tracking-[-0.02em]", focusRing)}>
            <LumeMark width={22} height={22} aria-hidden="true" /><span className="max-sm:sr-only">Lume</span>
          </Link>
          <nav aria-label="Acesso" className="ml-auto flex items-center gap-1.5">
            <a href="#acesso" data-access="entrar" className={quietLink}>Entrar</a>
            <a href="#acesso" data-access="criar" className={cn(pill, "glass h-10 px-4")}>Criar conta</a>
          </nav>
        </div>
      </LandingHeader>

      <main id="conteudo">
        <div id="ceu" className="night-sky sky-warm relative isolate pb-16 lg:pb-24">
          {/* The arc rises on a first visit and breathes after (HeroSunrise). */}
          <HeroSunrise className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" />
          {/* The sky sinks into the night of the page. */}
          <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-48 bg-linear-to-b from-transparent to-background" />
          {/* The access on the left and the video, a little narrower than half, on the right: shorter than the screen and away from its edge. */}
          <section id="acesso" aria-labelledby="hero-title" className="relative grid grid-cols-[minmax(0,1fr)] gap-3 p-3 lg:min-h-dvh lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            {/* The mark and the name, still, in the top left corner. The heading stays for search and screen readers. */}
            <div data-intro className="absolute top-6 left-6 z-10 flex items-center gap-2.5 sm:top-8 sm:left-8">
              <LumeMark width={32} height={32} aria-hidden="true" />
              <span className="text-[24px] font-medium tracking-[-0.02em]">Lume</span>
            </div>
            <h1 id="hero-title" className="sr-only">Lume: o software jurídico que lê o caso e prepara a minuta. Você pede, acompanha e decide.</h1>
            <div data-intro className="flex flex-col items-center justify-center px-2 pt-20 pb-10 lg:py-16">
              <AccessCard anchor="acesso" {...card} />
            </div>
            <div data-intro aria-hidden="true" className="relative h-[520px] sm:h-[640px] lg:mr-10 lg:h-[min(90dvh,820px)] lg:self-center xl:mr-16">
              <LoopingVideo src="/media/acesso.mp4" poster="/media/acesso.jpg" focus="35% 70%" className="absolute inset-0 rounded-[28px]" />
            </div>
          </section>
          <div data-intro><TaskCarousel className="mt-14 lg:mt-20" /></div>
        </div>

        <section id="apresentacao" aria-labelledby="apresentacao-title" data-reveal className="scroll-mt-20 px-3 pt-20 sm:px-6 lg:pt-28">
          <h2 id="apresentacao-title" className="sr-only">Apresentação do Lume</h2>
          {/* PLACEHOLDER: the presentation video replaces the drawn office here. */}
          <div className="sunrise sunrise-rose mx-auto [--sun-h:62%] [--sun-w:130%] sm:[--sun-w:95%] h-[420px] max-w-[1160px] overflow-hidden rounded-[28px] px-4 pt-10 sm:h-[560px] sm:px-12 sm:pt-16 lg:h-[680px] lg:px-20 lg:pt-20">
            <LandingPreview className="mx-auto max-w-[980px] shadow-(--shadow-float)" />
          </div>
        </section>

        <div className="mx-auto max-w-[1240px] px-5 py-12 sm:px-8 lg:py-20">
          {rows.map(({ id, title: heading, text, sky, Media }, index) => (
            <section key={id} id={id} aria-labelledby={`${id}-title`} data-reveal className="grid scroll-mt-20 items-center gap-10 py-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-16">
              <div className={cn("flex max-w-[460px] flex-col gap-4", index % 2 && "lg:order-2 lg:pl-6")}>
                <h2 id={`${id}-title`} className="mb-2 text-[34px] leading-[1.1] font-normal tracking-[-0.025em] text-balance lg:text-[40px]">{heading}</h2>
                {text.map((paragraph) => <p key={paragraph} className="text-[16px] leading-relaxed text-foreground/85">{paragraph}</p>)}
              </div>
              {/* PLACEHOLDER: a capture of the system replaces the drawn media (landing-media.tsx). */}
              <div className={cn("flex min-h-[380px] items-center justify-center overflow-hidden rounded-[28px] px-5 py-10 sm:p-10 lg:aspect-[4/3.2] lg:min-h-0", sky, index % 2 && "lg:order-1")}>
                <Media />
              </div>
            </section>
          ))}
        </div>

        <Statement id="sigilo-title" href="/politica-privacidade" action="Como protegemos seus dados" sunrise="sunrise-tide">Faz o trabalho. Guarda o sigilo.</Statement>
        <Statement id="manifesto-title" href="/politica-privacidade" action="Nossa política de privacidade">No Lume, construímos o software jurídico que trabalha ao lado do advogado, e não no lugar dele.</Statement>

        <section id="perguntas" aria-labelledby="perguntas-title" data-reveal className="scroll-mt-20 px-5 py-20 lg:py-28">
          <div className="mx-auto max-w-[760px]">
            <h2 id="perguntas-title" className="text-center text-[40px] leading-[1.1] font-normal tracking-[-0.025em] lg:text-[52px]">Perguntas frequentes</h2>
            <div className="mt-12 border-t">
              {questions.map(({ q, a }) => (
                <details key={q} className="group border-b">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[18px] leading-snug tracking-[-0.01em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                    {q}
                    <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                  </summary>
                  <p className="pb-6 text-[16px] leading-relaxed text-foreground/80">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="cadastro" aria-labelledby="cadastro-title" className="relative isolate scroll-mt-20 overflow-hidden px-5 pt-20 pb-28 lg:pt-28 lg:pb-40">
          <div aria-hidden="true" className="horizon-arc absolute inset-x-[-20%] bottom-0 -z-10 h-[70%] sm:inset-x-0 sm:h-[74%]" />
          <div className="flex flex-col items-center text-center">
            <h2 id="cadastro-title" className="text-[40px] leading-[1.1] font-normal tracking-[-0.025em] text-balance lg:text-[52px]">Crie sua conta no Lume</h2>
            <AccessCard anchor="cadastro" fieldPrefix="cadastro-" {...card} className="mt-10" />
          </div>
        </section>
      </main>

      <footer className="px-5 pt-14 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-8">
        <div className="mx-auto max-w-[1240px]">
          <div className="flex flex-col gap-10 md:flex-row md:justify-between">
            <p className="inline-flex items-center gap-2.5 self-start text-[22px] tracking-[-0.02em]"><LumeMark width={30} height={30} aria-hidden="true" />Lume</p>
            <div className="grid grid-cols-2 gap-x-12 gap-y-8 sm:grid-cols-3">
              {footerLinks.map(({ label, links }) => (
                <nav key={label} aria-label={label} className="flex flex-col">
                  <p className="text-[14px] text-muted-foreground">{label}</p>
                  <ul className="-mx-3 mt-2 flex flex-col">
                    {links.map(({ href, text, access: mode }) => (
                      <li key={text}>{href.startsWith("#")
                        ? <a href={href} data-access={mode} className={quietLink}>{text}</a>
                        : <Link prefetch={false} href={href} className={quietLink}>{text}</Link>}</li>
                    ))}
                  </ul>
                </nav>
              ))}
            </div>
          </div>
          <div className="mt-14 flex flex-wrap items-center justify-between gap-4">
            <InstallApp label="Instalar o Lume" className="rounded-full" />
            <p className="ml-auto text-[14px] text-muted-foreground">© 2026 Lume</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
