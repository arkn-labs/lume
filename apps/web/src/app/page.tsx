import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowDownIcon, CheckIcon } from "@/components/ui/icons";
import { AccessCard } from "@/components/landing/access-card";
import { LandingCitationProof } from "@/components/landing/citation-scene";
import { CLIENT_COPY } from "@/components/landing/client-copy";
import { LandingClient } from "@/components/landing/client-scene";
import { LandingComparison } from "@/components/landing/comparison-section";
import { sans } from "@/components/landing/fonts";
import { HeroVideo, LandingAnnouncement, LandingHeader, ShowreelVideo } from "@/components/landing/landing-hero";
import { LandingStages } from "@/components/landing/landing-sections";
import { LumeLogo } from "@/components/lume-logo";
import { colorShift, focusRing, PublicFooter, PublicHeaderLinks } from "@/components/landing/public-frame";
import { LandingManifesto } from "@/components/landing/meeting-hands";
import { parseMessageClaimToken } from "@/components/messaging/claim-token";
import { billingSettings } from "@/lib/billing/office-billing";
import { PLAN_INCLUDES, PLAN_NAME, TRIAL_DAYS } from "@/lib/billing/plan-copy";
import { modulePrices } from "@/lib/billing/modules";
import { appNavigation, navIsReleased } from "@/lib/navigation";
import { getSession } from "@/lib/session";
import { turnstileSiteKey } from "@/lib/turnstile";
import { cn } from "@/lib/utils";
import { BRAND_CANONICAL, BRAND_CONTACT_EMAIL, BRAND_SITE_URL } from "@/lib/brand";

const title = "Justisia | Software jurídico para advogados e escritórios";
const description = BRAND_CANONICAL;
const siteUrl = BRAND_SITE_URL;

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
    siteName: "Justisia",
    title,
    description,
    images: [{ url: `${siteUrl}icons/icon-512.png`, width: 512, height: 512, alt: "Justisia" }],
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

const questions = [
  { q: "Para quem é a Justisia?", a: "Para advogados autônomos e pequenos escritórios que querem reunir casos, documentos, prazos, clientes e playbooks num só lugar e trabalhar ao lado de uma agente jurídica com conferência de fontes." },
  { q: "Posso testar antes de pagar?", a: `Sim. Todo escritório novo começa com ${TRIAL_DAYS} dias grátis, sem cadastrar cartão. Depois do teste, você pode pagar um mês por vez no PIX ou cartão, ou assinar a renovação mensal sem fidelidade.` },
  { q: "A Justisia age sozinha ou pede confirmação antes de alterar algo?", a: "Você escolhe no Modo de permissão, direto na conversa. No modo Manual, toda ação que cria, altera, apaga ou envia algo mostra antes o que vai fazer e só segue depois da sua confirmação. No modo Completo, a Justisia executa diretamente usando apenas os seus acessos." },
  { q: "Como a Justisia trata as citações das minutas?", a: "A Justisia compara cada citação com a fonte original e marca o resultado direto no texto (confere, sustenta em parte, não tem fonte ou contradiz) junto aos comentários de revisão antes de você usar a peça." },
  { q: "Outros escritórios veem os meus casos?", a: "Não. Cada escritório acessa apenas os próprios casos e documentos, e você só compartilha um caso ou arquivo quando decide liberar." },
  { q: "A minuta sai no formato do meu escritório?", a: "Sim. Envie o modelo do Word do escritório nas configurações da Justisia e a peça sai em DOCX ou PDF com a fonte, as margens e o espaçamento dele." },
  CLIENT_COPY.faq,
  { q: "Funciona no celular?", a: "Sim. A Justisia funciona no navegador do celular, pode ser instalada na tela inicial e avisa sobre prazos e tarefas." },
];

const website = { "@context": "https://schema.org", "@type": "WebSite", name: "Justisia", url: siteUrl, inLanguage: "pt-BR" };
const organization = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": `${siteUrl}#org`,
  name: "Justisia",
  url: siteUrl,
  logo: `${siteUrl}icons/icon-512.png`,
  email: "contato@justisia.com.br",
  description: BRAND_CANONICAL,
  knowsAbout: [
    "Software jurídico com IA",
    "Conferência de citações jurídicas na fonte",
    "Gestão de escritórios de advocacia",
  ],
};
const faq = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  inLanguage: "pt-BR",
  mainEntity: questions.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
};

/** What the Plano Lume brings: the base modules, in the landing's words. WhatsApp waits for its rollout, so it is left out. */

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Short landing descriptions for each public extra module, keyed by slug. */
const extraModuleDescriptions: Record<string, string> = {
  publications: "Publicações do DJEN por OAB, consultas avulsas e vínculo ao caso.",
  "petition-models": "Biblioteca de modelos-base e modelos próprios do escritório.",
  calc: "16 calculadoras com índices oficiais e memória detalhada.",
};

/** Modules excluded from the public pricing card: Anúncios waits for rollout and Revisão de exemplos is internal. */
const hiddenLandingExtras = new Set(["ads", "dataset-review"]);

/** The plan's price and the extra modules on sale publicly: released commercial modules only. */
async function pricing() {
  const released = new Set<string>(appNavigation.filter(navIsReleased).map(item => item.slug));
  const extras = await modulePrices().catch(() => []);
  return { price: billingSettings().price, extras: extras.filter(item => released.has(item.module) && !hiddenLandingExtras.has(item.module)) };
}


export default async function Landing({ searchParams }: { searchParams: SearchParams }) {
  const [card, plan] = await Promise.all([access(searchParams), pricing()]);
  const softwareApplication = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": `${siteUrl}#app`,
    name: "Justisia",
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "Software jurídico",
    operatingSystem: "Web",
    inLanguage: "pt-BR",
    description: CLIENT_COPY.jsonLd,
    offers: { "@type": "Offer", price: (plan.price / 100).toFixed(2), priceCurrency: "BRL", availability: "https://schema.org/InStock", url: `${siteUrl}#planos` },
    publisher: { "@id": `${siteUrl}#org` },
  };
  return (
    <div className={cn(sans.className, "landing-day type-lora min-h-dvh bg-background text-foreground")}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organization).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareApplication).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, "\\u003c") }} />
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:border focus:bg-background focus:px-4 focus:py-2">Ir para o conteúdo</a>
      <LandingAnnouncement />

      <LandingHeader watch="acesso">
        <PublicHeaderLinks access="anchor" wordmark={false} />
      </LandingHeader>

      <main id="conteudo">
        {/* The hero is daylight: the film of Lady Justice with clouds passing on the right, and on the open
            sky to the left the heading and the access, in white, with no card under them. */}
        <section id="acesso" aria-labelledby="hero-title" className="relative isolate flex flex-col overflow-hidden bg-day-sky text-white lg:min-h-dvh">
          {/* Fine diagonal lines in the top left corner, like light through the air. */}
          <div aria-hidden="true" className="sky-lines pointer-events-none absolute top-0 left-0 -z-10 h-[70%] w-[min(100%,720px)]" />

          <div className="relative z-10 mx-auto flex w-full max-w-[1320px] flex-1 flex-col px-6 pt-[calc(1.75rem+env(safe-area-inset-top))] pb-14 sm:px-10 sm:pb-16 lg:pt-10 lg:pb-28">
            <Link prefetch={false} href="/" aria-label="Justisia, início" className="-ml-2 inline-flex min-h-11 items-center gap-2.5 self-start rounded-full px-2 text-[22px] font-medium tracking-[-0.02em] outline-none focus-visible:ring-2 focus-visible:ring-white">
              <LumeLogo className="h-11" />Justisia
            </Link>
            {/* The heading and the access sit close together, just under the mark. */}
            <div className="flex max-w-[480px] flex-col gap-6 pt-8 lg:pt-12 xl:max-w-[540px]">
              <div className="grid gap-4">
                <h1 id="hero-title" className="text-[28px] leading-[1.18] font-normal tracking-[-0.025em] text-balance sm:text-[36px] xl:text-[40px]">
                  <strong className="font-semibold text-white">Peticione sem medo</strong> de citação inventada. Cada julgado conferido na fonte antes da peça sair.
                </h1>
                <p className="max-w-[480px] text-[16px] leading-relaxed text-white/85 sm:text-[17px]">
                  Para advogados autônomos e pequenos escritórios: a Justisia lê os autos, redige no modelo Word do escritório e marca o que confere antes do protocolo.
                </p>
              </div>
              <AccessCard anchor="acesso" {...card} />
            </div>
          </div>

          {/* On a computer the hero fills the screen, so a glass pill at its foot says the page goes on. */}
          <div className="absolute bottom-16 left-1/2 z-10 hidden -translate-x-1/2 lg:block">
            <a href="#citacoes" className={cn("glass inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 text-[13.5px] text-foreground/75 hover:text-foreground", colorShift, focusRing)}>
              Veja a conferência na prática<ArrowDownIcon className="size-4" aria-hidden="true" />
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

        {/* Below the hero, prove the headline's mechanism immediately with an interactive citation check,
            then hydrate each animated section in its own Suspense boundary. */}
        <Suspense fallback={null}><LandingCitationProof /></Suspense>

        <Suspense fallback={null}><LandingStages /></Suspense>

        {/* The client's side: the office sends a document, the client signs it on the phone, the case has it back. */}
        <Suspense fallback={null}><LandingClient /></Suspense>

        {/* The presentation: the fifteen-second film, played at half speed in a wide frame under its heading. */}
        <section id="apresentacao" aria-labelledby="apresentacao-title" className="scroll-mt-24 px-3 sm:px-6">
          <div className="mx-auto max-w-[1240px] px-2">
            <h2 id="apresentacao-title" className="text-[40px] leading-[1.05] tracking-[-0.03em] text-balance sm:text-[52px] lg:text-[64px]">A Justisia em 30 segundos</h2>
            <p className="mt-5 max-w-[46ch] text-[17px] leading-relaxed text-pretty text-muted-foreground lg:text-[18px]">Do pedido à Justisia até a peça revisada: prazos, minutas, citações e clientes no mesmo lugar.</p>
          </div>
          <div className="mx-auto mt-12 max-w-[1320px] overflow-hidden rounded-4xl bg-day-sky lg:mt-16">
            <Suspense fallback={null}><ShowreelVideo className="block aspect-video w-full" /></Suspense>
          </div>
        </section>

        {/* Sober process comparison: Justisia vs. a generic AI chat. */}
        <LandingComparison />

        {/* The manifesto between the two hands, meeting as the page scrolls. */}
        <Suspense fallback={null}><LandingManifesto /></Suspense>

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

        {/* Plans: the Plano Justisia on the muted card and the extra modules beside it on paper. The prices are
            the ones offices pay today: the plan's from the billing settings, the modules' from Administração. */}
        <section id="planos" aria-labelledby="planos-title" className="scroll-mt-24 px-5 sm:px-8">
          <div className="mx-auto grid max-w-[1240px] gap-8 rounded-4xl bg-muted p-6 sm:p-12 lg:grid-cols-2 lg:gap-12">
            <div className="flex flex-col">
              <h2 id="planos-title" className="text-[36px] leading-[1.05] tracking-[-0.03em] text-balance sm:text-[44px] lg:text-[52px]">Um plano para o escritório, módulos quando precisar</h2>
              <p className="mt-3 max-w-[50ch] text-[16px] leading-relaxed text-pretty text-muted-foreground">Comece com {TRIAL_DAYS} dias grátis, sem cartão. Depois, o Plano Justisia cobre o dia a dia do escritório por um valor fixo, e os módulos extras entram por um mês, sem fidelidade.</p>
              <div className="mt-8 border-t border-line pt-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-[17px] tracking-[-0.01em]">{PLAN_NAME}</h3>
                  <span className="text-[13.5px] font-medium text-success-ink">{TRIAL_DAYS} dias grátis, sem cartão</span>
                </div>
                <p className="mt-3 flex items-baseline gap-2">
                  <span className="text-[40px] leading-none tracking-[-0.03em] tabular-nums">{money(plan.price)}</span>
                  <span className="text-[14px] text-muted-foreground">por mês, por escritório</span>
                </p>
                <p className="mt-2 text-[13.5px] text-muted-foreground">Depois do teste, pague um mês por vez no PIX ou cartão, ou assine a renovação mensal.</p>
                <ul className="mt-6 grid gap-x-6 border-t border-line sm:grid-cols-2">
                  {PLAN_INCLUDES.map(item => (
                    <li key={item} className="flex items-start gap-2.5 border-b border-line py-3 text-[15px] leading-snug">
                      <CheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{item}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
                <a href="#acesso" data-access="criar" className={cn("inline-flex h-11 items-center rounded-full bg-primary px-5 text-[15px] font-medium text-primary-foreground hover:bg-primary/85", colorShift, focusRing)}>Testar grátis por {TRIAL_DAYS} dias</a>
                <a href={`mailto:${BRAND_CONTACT_EMAIL}?subject=Demonstra%C3%A7%C3%A3o%20de%2015%20minutos%20da%20Justisia`} className={cn("inline-flex min-h-11 items-center rounded-full px-1 text-[14.5px] text-muted-foreground hover:text-foreground", colorShift, focusRing)}>Prefere agendar uma demonstração de 15 min?</a>
              </div>
            </div>
            <div className="flex flex-col rounded-xl bg-card p-6 sm:p-8">
              <h3 className="text-[17px] tracking-[-0.01em]">Módulos extras</h3>
              <p className="mt-2 max-w-[52ch] text-[15px] leading-relaxed text-muted-foreground">Cada pagamento libera um mês do módulo, sem assinatura nem renovação automática, enquanto o plano estiver em dia. Quando o mês termina, os dados continuam guardados.</p>
              {plan.extras.length ? (
                <dl className="mt-6 border-t border-line">
                  {plan.extras.map(({ module, label, priceCents }) => {
                    const summary = extraModuleDescriptions[module];
                    return (
                      <div key={module} className="flex items-baseline justify-between gap-4 border-b border-line py-3.5">
                        <dt className="min-w-0">
                          <span className="block text-[15px] font-medium">{label}</span>
                          {summary && <span className="mt-0.5 block text-[13.5px] leading-snug text-pretty text-muted-foreground">{summary}</span>}
                        </dt>
                        <dd className="shrink-0 text-[15px] tabular-nums">{money(priceCents)}<span className="ml-1 text-[13px] text-muted-foreground">por mês</span></dd>
                      </div>
                    );
                  })}
                </dl>
              ) : (
                <p className="mt-6 text-[14px] text-muted-foreground">Os preços dos módulos extras não puderam ser carregados agora.</p>
              )}
            </div>
          </div>
        </section>
      </main>

      <PublicFooter access="anchor" className="mt-20" />
    </div>
  );
}
