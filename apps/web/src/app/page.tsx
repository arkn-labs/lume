import type { Metadata, Viewport } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowDown, Check } from "lucide-react";
import { AccessCard } from "@/components/landing/access-card";
import { sans } from "@/components/landing/fonts";
import { HeroVideo, LandingAnnouncement, LandingHeader, LandingStages, ShowreelVideo } from "@/components/landing/landing-sections";
import { LumeLogo } from "@/components/landing/lume-logo";
import { LandingManifesto } from "@/components/landing/meeting-hands";
import { LandingDemo } from "@/components/landing/product-demo";
import { parseMessageClaimToken } from "@/components/messaging/claim-token";
import { InstallApp } from "@/components/pwa-provider";
import { billingSettings, PLAN_NAME } from "@/lib/billing/office-billing";
import { modulePrices } from "@/lib/billing/modules";
import { appNavigation, navIsReleased } from "@/lib/navigation";
import { getSession } from "@/lib/session";
import { turnstileSiteKey } from "@/lib/turnstile";
import { cn } from "@/lib/utils";

const title = "Lume | Software jurídico para advogados e escritórios";
const description = "Organize documentos por caso, prepare minutas com IA e acompanhe clientes, tarefas, prazos e honorários. Para advogados autônomos e pequenos escritórios.";
const siteUrl = "https://lume.software/";

/** The browser's bar takes the sky at the top of the hero (the `--day-sky` token). */
export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#0063B8" };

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

/** What the product already does, set under the access like figures on a statement. */
const facts = [
  { label: "Cada citação", value: "conferida com a fonte" },
  { label: "Cada envio", value: "espera você confirmar" },
  { label: "Cada escritório", value: "vê só os próprios casos" },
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

/** What the Plano Lume brings: the base modules, in the landing's words. WhatsApp waits for its rollout, so it is left out. */
const included = ["O Lume, ao lado de todas as telas", "Cofre de casos e documentos", "Calendário, tarefas e prazos", "Clientes e Atividade do escritório", "E-mails e mensagens", "Integrações do escritório"];

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** The plan's price and the extra modules on sale, as Plano shows them: released ones only, and not Anúncios, which waits for a per-office rollout. */
async function pricing() {
  const released = new Set<string>(appNavigation.filter(navIsReleased).map(item => item.slug));
  const extras = await modulePrices().catch(() => []);
  return { price: billingSettings().price, extras: extras.filter(item => released.has(item.module) && item.module !== "ads") };
}

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";
const colorShift = "transition-colors duration-150 ease-(--ease)";
const quietLink = cn("inline-flex min-h-11 items-center rounded-full px-3 text-[14px] text-muted-foreground hover:text-foreground md:min-h-9", colorShift, focusRing);
const inkPill = cn("inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-[14px] font-medium text-primary-foreground hover:bg-primary/85 md:min-h-9", colorShift, focusRing);
const footerLink = cn("inline-flex min-h-11 items-center rounded-full px-2.5 text-[14px] text-muted-foreground hover:text-foreground md:min-h-9", colorShift, focusRing);

export default async function Landing({ searchParams }: { searchParams: SearchParams }) {
  const [card, plan] = await Promise.all([access(searchParams), pricing()]);
  return (
    <div className={cn(sans.className, "landing-day type-lora min-h-dvh bg-background text-foreground")}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, "\\u003c") }} />
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:border focus:bg-background focus:px-4 focus:py-2">Ir para o conteúdo</a>
      <LandingAnnouncement />

      <LandingHeader watch="acesso">
        <Link prefetch={false} href="/" aria-label="Lume, início" className={cn("inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-[17px] font-medium tracking-[-0.01em] md:min-h-9", focusRing)}>
          <LumeLogo className="h-7" /><span className="max-sm:sr-only">Lume</span>
        </Link>
        <nav aria-label="Acesso" className="ml-2 flex items-center gap-1">
          <a href="#acesso" data-access="entrar" className={quietLink}>Entrar</a>
          <a href="#acesso" data-access="criar" className={inkPill}>Criar conta</a>
        </nav>
      </LandingHeader>

      <main id="conteudo">
        {/* The hero is daylight: the film of Lady Justice with clouds passing on the right, and on the open
            sky to the left the heading, the access and what the Lume guarantees, in white, with no card under them. */}
        <section id="acesso" aria-labelledby="hero-title" className="relative isolate flex flex-col overflow-hidden bg-day-sky text-white lg:min-h-dvh">
          {/* Fine diagonal lines in the top left corner, like light through the air. */}
          <div aria-hidden="true" className="sky-lines pointer-events-none absolute top-0 left-0 -z-10 h-[70%] w-[min(100%,720px)]" />

          <div className="relative z-10 mx-auto flex w-full max-w-[1320px] flex-1 flex-col px-6 pt-[calc(1.75rem+env(safe-area-inset-top))] sm:px-10 lg:pt-10">
            <Link prefetch={false} href="/" aria-label="Lume, início" className="-ml-2 inline-flex min-h-11 items-center gap-2.5 self-start rounded-full px-2 text-[22px] font-medium tracking-[-0.02em] outline-none focus-visible:ring-2 focus-visible:ring-white">
              <LumeLogo className="h-11" />Lume
            </Link>
            {/* The heading, the access and the facts sit close together, just under the mark. */}
            <div className="flex max-w-[480px] flex-col gap-6 pt-8 lg:pt-12 xl:max-w-[540px]">
              <div className="grid gap-4">
                <h1 id="hero-title" className="text-[28px] leading-[1.18] font-normal tracking-[-0.025em] text-balance sm:text-[36px] xl:text-[40px]">
                  <strong className="font-semibold text-white">O Lume</strong> é a plataforma de superinteligência jurídica de ponta a ponta.
                </h1>
                <p className="max-w-[480px] text-[16px] leading-relaxed text-white/85 sm:text-[17px]">
                  Isso significa peças jurídicas rápidas com conferência de fontes, acompanhamento de casos e gestão de clientes que entendem a sua rotina.
                </p>
              </div>
              <AccessCard anchor="acesso" {...card} />
            </div>
            <dl className="mt-12 grid lg:mt-20 gap-x-6 gap-y-4 self-start border-t border-white/25 pt-5 pb-4 sm:max-w-[560px] sm:grid-cols-3 sm:pb-10 lg:max-w-none lg:grid-cols-[repeat(3,max-content)] lg:gap-x-10 lg:pb-12">
              {facts.map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-[13px] text-white/70">{label}</dt>
                  <dd className="mt-1 text-[17px] leading-snug tracking-[-0.01em]">{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* On a computer the hero fills the screen, so a glass pill at its foot says the page goes on. */}
          <div className="absolute bottom-16 left-1/2 z-10 hidden -translate-x-1/2 lg:block">
            <a href="#jornada" className={cn("glass inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 text-[13.5px] text-foreground/75 hover:text-foreground", colorShift, focusRing)}>
              Conheça o Lume<ArrowDown className="size-4" aria-hidden="true" />
            </a>
          </div>

          {/* The film, mirrored so Lady Justice stands on the right, clear of the text. On a computer it fills
              the hero behind everything, with the sky's own blue over its left side so the clouds passing
              there never take the text; on a phone it comes right after the text, rising out of the same sky. */}
          <div aria-hidden="true" className="relative -mt-12 aspect-[4/5] overflow-hidden max-lg:mask-[linear-gradient(180deg,transparent,#000_20%)] sm:aspect-[16/11] lg:absolute lg:inset-0 lg:-z-20 lg:mt-0 lg:aspect-auto">
            <HeroVideo className="size-full -scale-x-100 object-cover object-[10%_100%] lg:object-[25%_50%]" />
            <div className="absolute inset-0 bg-linear-to-r from-day-sky/85 via-day-sky/40 via-40% to-transparent to-60% max-lg:hidden" />
          </div>
        </section>

        <LandingStages />

        {/* The Lume beside every screen: the office as it is in the app, played by the scroll. */}
        <LandingDemo />

        {/* The presentation: the fifteen-second film, played at half speed in a wide frame under its heading. */}
        <section id="apresentacao" aria-labelledby="apresentacao-title" className="scroll-mt-24 px-3 sm:px-6">
          <div className="mx-auto max-w-[1240px] px-2">
            <h2 id="apresentacao-title" className="text-[40px] leading-[1.05] tracking-[-0.03em] text-balance sm:text-[52px] lg:text-[64px]">O Lume em 30 segundos</h2>
            <p className="mt-5 max-w-[46ch] text-[17px] leading-relaxed text-pretty text-muted-foreground lg:text-[18px]">Do pedido à confirmação: prazos, minutas, citações e clientes num só lugar.</p>
          </div>
          <div className="mx-auto mt-12 max-w-[1320px] overflow-hidden rounded-4xl bg-day-sky lg:mt-16">
            <ShowreelVideo className="block aspect-video w-full" />
          </div>
        </section>

        {/* The manifesto between the two hands, meeting as the page scrolls. */}
        <LandingManifesto />

        {/* Questions and answers side by side, all open: plain text for people and for answer engines. */}
        <section id="perguntas" aria-labelledby="perguntas-title" className="scroll-mt-24 px-5 py-24 sm:px-8 lg:py-32">
          <div className="mx-auto max-w-[1240px]">
            <h2 id="perguntas-title" className="text-[40px] leading-[1.05] tracking-[-0.03em] sm:text-[52px] lg:text-[64px]">Perguntas frequentes</h2>
            <dl className="mt-12 border-t border-line lg:mt-16">
              {questions.map(({ q, a }) => (
                <div key={q} className="grid gap-2 border-b border-line py-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-16">
                  <dt className="text-[19px] leading-snug tracking-[-0.015em] text-balance lg:text-[20px]">{q}</dt>
                  <dd className="max-w-[62ch] text-[16px] leading-relaxed text-pretty text-muted-foreground">{a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Plans: the Plano Lume on the muted card and the extra modules beside it on paper. The prices are
            the ones offices pay today: the plan's from the billing settings, the modules' from Administração. */}
        <section id="planos" aria-labelledby="planos-title" className="scroll-mt-24 px-5 sm:px-8">
          <div className="mx-auto grid max-w-[1240px] gap-8 rounded-4xl bg-muted p-6 sm:p-12 lg:grid-cols-2 lg:gap-12">
            <div className="flex flex-col">
              <h2 id="planos-title" className="text-[36px] leading-[1.05] tracking-[-0.03em] text-balance sm:text-[44px] lg:text-[52px]">Um plano para o escritório, módulos quando precisar</h2>
              <p className="mt-3 max-w-[50ch] text-[16px] leading-relaxed text-pretty text-muted-foreground">O Plano Lume traz o que o dia a dia pede. Os módulos extras entram por um mês, quando o trabalho pedir.</p>
              <div className="mt-8 border-t border-line pt-6">
                <h3 className="text-[17px] tracking-[-0.01em]">{PLAN_NAME}</h3>
                <p className="mt-3 flex items-baseline gap-2">
                  <span className="text-[40px] leading-none tracking-[-0.03em] tabular-nums">{money(plan.price)}</span>
                  <span className="text-[14px] text-muted-foreground">por mês</span>
                </p>
                <p className="mt-2 text-[13.5px] text-muted-foreground">Pague um mês por vez ou assine a renovação mensal.</p>
                <ul className="mt-6 grid gap-x-6 border-t border-line sm:grid-cols-2">
                  {included.map(item => (
                    <li key={item} className="flex items-start gap-2.5 border-b border-line py-3 text-[15px] leading-snug">
                      <Check className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{item}
                    </li>
                  ))}
                </ul>
              </div>
              <a href="#acesso" data-access="criar" className={cn("mt-8 inline-flex h-11 items-center self-start rounded-full bg-primary px-5 text-[15px] font-medium text-primary-foreground hover:bg-primary/85", colorShift, focusRing)}>Criar conta</a>
            </div>
            <div className="flex flex-col rounded-xl bg-card p-6 sm:p-8">
              <h3 className="text-[17px] tracking-[-0.01em]">Módulos extras</h3>
              <p className="mt-2 max-w-[52ch] text-[15px] leading-relaxed text-muted-foreground">Cada pagamento libera um mês do módulo, sem assinatura nem renovação automática, enquanto o plano estiver em dia. Os dados ficam guardados quando o mês acaba.</p>
              {plan.extras.length ? (
                <dl className="mt-6 border-t border-line">
                  {plan.extras.map(({ module, label, priceCents }) => (
                    <div key={module} className="flex items-baseline justify-between gap-4 border-b border-line py-3.5">
                      <dt className="text-[15px]">{label}</dt>
                      <dd className="text-[15px] tabular-nums">{money(priceCents)}<span className="ml-1 text-[13px] text-muted-foreground">por mês</span></dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="mt-6 text-[14px] text-muted-foreground">Os preços dos módulos extras não puderam ser carregados agora.</p>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="mt-20 border-t border-line">
        {/* The bordered grid: the stacked mark in its own cell, and every link in one row beside it. */}
        <div className="border-b border-line">
          <div className="mx-auto max-w-[1320px] px-3 sm:px-6">
            <div className="grid border-x border-line lg:grid-cols-5">
              <div className="flex flex-col items-center justify-center border-b border-line p-10 lg:border-r lg:border-b-0">
                <Link prefetch={false} href="/" aria-label="Lume, início" className={cn("flex flex-col items-center gap-3 rounded-2xl p-3 text-foreground", focusRing)}>
                  <LumeLogo className="h-16" />
                  <span className="text-[28px] leading-none font-medium tracking-[-0.03em] text-foreground">Lume</span>
                </Link>
              </div>
              <nav aria-label="Rodapé" className="flex flex-wrap content-center items-center justify-center gap-x-1 gap-y-1 p-6 sm:p-10 lg:col-span-4 lg:justify-start">
                <a href="#acesso" data-access="entrar" className={footerLink}>Entrar</a>
                <a href="#acesso" data-access="criar" className={footerLink}>Criar conta</a>
                <Link prefetch={false} href="/client" className={footerLink}>Portal do cliente</Link>
                <Link prefetch={false} href="/labs" className={footerLink}>Lume Labs</Link>
                <a href="#perguntas" className={footerLink}>Perguntas</a>
                <a href="mailto:contato@lume.software" className={footerLink}>contato@lume.software</a>
                <Link prefetch={false} href="/politica-privacidade" className={footerLink}>Privacidade</Link>
                <Link prefetch={false} href="/termos-de-uso" className={footerLink}>Termos de uso</Link>
                <InstallApp label="Instalar o Lume" className="rounded-full text-[14px]" />
                <span className="px-2.5 text-[13.5px] text-subtle-foreground">© 2026 Lume</span>
              </nav>
            </div>
          </div>
        </div>

        {/* The courthouse under the day sky, across the full width. */}
        <div aria-hidden="true" className="relative aspect-[16/7] w-full overflow-hidden sm:aspect-[16/5.5]">
          <Image src="/media/footer-tribunal.webp" alt="" fill unoptimized sizes="100vw" className="object-cover object-[50%_28%]" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-linear-to-b from-background via-background/70 to-transparent" />
        </div>
      </footer>
    </div>
  );
}
