import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowDownIcon, CaretDownIcon, CheckIcon } from "@/components/ui/icons";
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

/** The browser's bar matches the Horizon obsidian surface. */
export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#131417" };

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
  {
    q: "Como a Justisia evita que eu protocole uma citação ou julgado inventado?",
    a: "Antes de você exportar a minuta, a Justisia compara cada artigo de lei, súmula e julgado contra a fonte original e marca no próprio texto o que confere, o que sustenta em parte, o que não tem fonte e o que contradiz — com link direto para conferência.",
  },
  {
    q: "Posso testar com os meus próprios processos antes de pagar?",
    a: `Sim. Todo escritório começa com ${TRIAL_DAYS} dias grátis, sem cadastrar cartão. Depois do teste, você pode pagar um mês por vez no PIX ou cartão, ou assinar a renovação mensal sem fidelidade.`,
  },
  {
    q: "Os dados dos meus clientes são vistos por outros escritórios ou usados para treinar IA?",
    a: "Não. Cada escritório fica isolado com seus próprios casos, documentos e pastas restritas; você só compartilha um arquivo quando decide liberar, e o conteúdo dos autos nunca é usado para treinar modelos públicos.",
  },
  {
    q: "A minuta sai formatada no modelo Word timbrado do meu escritório?",
    a: "Sim. Basta enviar o arquivo Word do seu escritório nas configurações da Justisia: as peças saem em DOCX ou PDF preservando sua fonte, cabeçalho, margens e espaçamento, sem marcações de revisão no arquivo final.",
  },
  {
    q: "A Justisia age sozinha ou pede confirmação antes de alterar ou enviar algo?",
    a: "Você controla o nível de autonomia direto na conversa. No modo Manual, toda ação que cria, edita, apaga ou envia algo mostra antes exatamente o que será feito e só executa após a sua confirmação.",
  },
  {
    q: "Ela lê PDFs escaneados, processos longos do PJe e separa anexos?",
    a: "Sim. A Justisia aplica OCR em PDFs digitalizados, analisa autos extensos no Cofre do caso e recorta anexos na ordem citada na petição, já nomeados e numerados no padrão aceito pelo PJe.",
  },
  {
    q: "Como funciona o acompanhamento de prazos, publicações do DJEN e assinatura do cliente?",
    a: "Os prazos e tarefas do escritório ficam reunidos no Início e na Agenda; com o módulo Processos, você acompanha publicações do DJEN por OAB. Pelo portal do cliente, você envia contratos e procurações para assinatura pelo celular e recebe o PDF selado direto no Cofre do caso.",
  },
  {
    q: "Qual a diferença da Justisia para assinar apenas o ChatGPT ou o Claude?",
    a: "Um chat genérico gera texto solto fora da sua rotina e exige copiar, colar e conferir julgado por julgado na mão. A Justisia reúne Cofre de casos, conferência na fonte, modelo Word, prazos, portal do cliente e trilha de auditoria num só lugar.",
  },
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
    <div className={cn(sans.className, "landing-horizon min-h-dvh bg-background text-foreground")}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organization).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareApplication).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, "\\u003c") }} />
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-[7px] focus:border focus:border-border focus:bg-popover focus:px-4 focus:py-2">Ir para o conteúdo</a>
      <LandingAnnouncement />

      <LandingHeader watch="acesso">
        <PublicHeaderLinks access="anchor" wordmark={false} />
      </LandingHeader>

      <main id="conteudo">
        {/* Horizon atmospheric hero: nocturnal dithered sky with Lady Justice clouds fading seamlessly into #131417. */}
        <section id="acesso" aria-labelledby="hero-title" className="relative isolate flex flex-col overflow-hidden bg-[#0B1730] text-foreground lg:min-h-[min(100dvh,920px)]">
          <div className="relative z-10 mx-auto flex w-full max-w-[1320px] flex-1 flex-col px-6 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-14 sm:px-10 sm:pb-16 lg:pt-6 lg:pb-28">
            <div className="flex items-center justify-between gap-6">
              <Link prefetch={false} href="/" aria-label="Justisia, início" className="inline-flex min-h-11 items-center gap-2.5 rounded-[6px] text-[18px] font-medium tracking-[-0.02em] text-white outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-9">
                <LumeLogo className="h-6" />
                <span>Justisia</span>
              </Link>
              <nav aria-label="Navegação principal" className="hidden items-center gap-6 md:flex">
                <a href="#citacoes" className={cn("text-[13.5px] text-white/75 underline-offset-4 hover:text-white hover:underline", colorShift, focusRing)}>Citações</a>
                <a href="#jornada" className={cn("text-[13.5px] text-white/75 underline-offset-4 hover:text-white hover:underline", colorShift, focusRing)}>Etapas</a>
                <a href="#comparativo" className={cn("text-[13.5px] text-white/75 underline-offset-4 hover:text-white hover:underline", colorShift, focusRing)}>Comparativo</a>
                <a href="#planos" className={cn("text-[13.5px] text-white/75 underline-offset-4 hover:text-white hover:underline", colorShift, focusRing)}>Planos</a>
              </nav>
            </div>

            <div className="flex max-w-[520px] flex-col gap-6 pt-10 lg:pt-14 xl:max-w-[560px]">
              <div className="grid gap-4">
                <h1 id="hero-title" className="text-[30px] leading-[1.12] font-medium tracking-[-0.03em] text-balance text-white sm:text-[38px] xl:text-[44px]">
                  Peticione sem medo de citação inventada. Cada julgado conferido antes da peça sair.
                </h1>
                <p className="max-w-[490px] text-[15.5px] leading-relaxed text-white/80 sm:text-[16.5px]">
                  Para advogados autônomos e pequenos escritórios: a Justisia lê os autos, redige no modelo Word do escritório e marca o que confere antes do protocolo.
                </p>
                <p className="flex items-center gap-2 text-[14.5px] font-medium text-success-ink">
                  <CheckIcon className="size-4 shrink-0" aria-hidden="true" />
                  <span>Comece com {TRIAL_DAYS} dias grátis, sem cartão.</span>
                </p>
              </div>
              <AccessCard anchor="acesso" {...card} />
            </div>
          </div>

          <div className="absolute bottom-10 left-1/2 z-10 hidden -translate-x-1/2 lg:block">
            <a href="#citacoes" className={cn("horizon-hud-pill inline-flex h-8 items-center gap-1.5 rounded-[7px] px-3 text-[12.5px] font-medium text-foreground/85 hover:text-foreground", colorShift, focusRing)}>
              Veja a conferência na prática<ArrowDownIcon className="size-3.5" aria-hidden="true" />
            </a>
          </div>

          {/* Nocturnal dithered film backdrop fading cleanly into the obsidian canvas. */}
          <div aria-hidden="true" className="relative -mt-12 aspect-[4/5] overflow-hidden max-lg:mask-[linear-gradient(180deg,transparent,#000_20%)] sm:aspect-[16/11] lg:absolute lg:inset-0 lg:-z-20 lg:mt-0 lg:aspect-auto">
            <HeroVideo className="size-full -scale-x-100 object-cover object-[10%_100%] opacity-60 brightness-[0.52] contrast-[1.24] saturate-[1.28] lg:object-[25%_50%]" />
            <div className="horizon-dither absolute inset-0 text-[#C8DCFF]/[0.11]" />
            <div className="absolute inset-0 bg-linear-to-r from-[#0B1730]/92 via-[#0B1730]/55 via-45% to-transparent to-75% max-lg:hidden" />
            <div className="absolute inset-x-0 bottom-0 h-44 bg-linear-to-b from-transparent via-background/70 to-background" />
          </div>
        </section>

        {/* Below the hero, prove the headline's mechanism immediately with an interactive citation check,
            then hydrate each animated section in its own Suspense boundary. */}
        <Suspense fallback={null}><LandingCitationProof /></Suspense>

        <Suspense fallback={null}><LandingStages /></Suspense>

        {/* The client's side: the office sends a document, the client signs it on the phone, the case has it back. */}
        <Suspense fallback={null}><LandingClient /></Suspense>

        {/* The presentation: the Horizon product showreel in a wide frame under its heading. */}
        <section id="apresentacao" aria-labelledby="apresentacao-title" className="scroll-mt-24 px-3 sm:px-6">
          <div className="mx-auto max-w-[1240px] px-2">
            <h2 id="apresentacao-title" className="text-[36px] leading-[1.08] font-medium tracking-[-0.03em] text-balance sm:text-[48px] lg:text-[56px]">Veja a Justisia em ação</h2>
            <p className="mt-4 max-w-[46ch] text-[16.5px] leading-relaxed text-pretty text-muted-foreground lg:text-[17.5px]">Do pedido à Justisia até a peça revisada: prazos, minutas, citações e clientes no mesmo lugar.</p>
          </div>
          <div className="mx-auto mt-12 max-w-[1320px] overflow-hidden rounded-[12px] border border-border bg-card shadow-[var(--shadow-float)] lg:mt-16">
            <Suspense fallback={null}><ShowreelVideo className="block aspect-video w-full" /></Suspense>
          </div>
        </section>

        {/* Sober process comparison: Justisia vs. a generic AI chat. */}
        <LandingComparison />

        {/* The manifesto between the two hands, meeting as the page scrolls. */}
        <Suspense fallback={null}><LandingManifesto /></Suspense>

        {/* Collapsible FAQ items, accessible by keyboard and still readable in HTML for answer engines. */}
        <section id="perguntas" aria-labelledby="perguntas-title" className="scroll-mt-24 px-5 py-24 sm:px-8 lg:py-32">
          <div className="mx-auto max-w-[920px]">
            <h2 id="perguntas-title" className="text-[36px] leading-[1.08] font-medium tracking-[-0.03em] sm:text-[46px] lg:text-[54px]">Perguntas frequentes</h2>
            <div className="mt-10 divide-y divide-line border-y border-line lg:mt-14">
              {questions.map(({ q, a }, index) => (
                <details key={q} open={index === 0} className="group py-1">
                  <summary className={cn("flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-left text-[17px] leading-snug font-medium tracking-[-0.015em] text-foreground marker:content-none [&::-webkit-details-marker]:hidden sm:text-[18.5px]", focusRing)}>
                    <span className="text-balance">{q}</span>
                    <CaretDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-(--ease) group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <p className="max-w-[66ch] pb-5 text-[15.5px] leading-relaxed text-pretty text-muted-foreground">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Plans: the Plano Justisia on the muted card and the extra modules beside it on paper. The prices are
            the ones offices pay today: the plan's from the billing settings, the modules' from Administração. */}
        <section id="planos" aria-labelledby="planos-title" className="scroll-mt-24 px-5 sm:px-8">
          <div className="mx-auto grid max-w-[1240px] gap-8 rounded-[12px] border border-border bg-pane p-6 sm:p-10 lg:grid-cols-2 lg:gap-12">
            <div className="flex flex-col">
              <h2 id="planos-title" className="text-[34px] leading-[1.08] font-medium tracking-[-0.03em] text-balance sm:text-[42px] lg:text-[48px]">Um plano para o escritório, módulos quando precisar</h2>
              <p className="mt-3 max-w-[50ch] text-[15.5px] leading-relaxed text-pretty text-muted-foreground">Comece com {TRIAL_DAYS} dias grátis, sem cartão. Depois, o Plano Justisia cobre o dia a dia do escritório por um valor fixo, e os módulos extras entram por um mês, sem fidelidade.</p>
              <div className="mt-8 border-t border-line pt-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[16px] font-medium tracking-[-0.01em]">{PLAN_NAME}</h3>
                  <span className="rounded-[5px] bg-success/15 px-2 py-0.5 text-[12.5px] font-medium text-success-ink">{TRIAL_DAYS} dias grátis, sem cartão</span>
                </div>
                <p className="mt-3 flex items-baseline gap-2">
                  <span className="text-[40px] leading-none font-medium tracking-[-0.03em] tabular-nums">{money(plan.price)}</span>
                  <span className="text-[14px] text-muted-foreground">por mês, por escritório</span>
                </p>
                <p className="mt-2 text-[13.5px] text-muted-foreground">Depois do teste, pague um mês por vez no PIX ou cartão, ou assine a renovação mensal.</p>
                <ul className="mt-6 grid gap-x-6 border-t border-line sm:grid-cols-2">
                  {PLAN_INCLUDES.map(item => (
                    <li key={item} className="flex items-start gap-2.5 border-b border-line py-3 text-[14.5px] leading-snug">
                      <CheckIcon className="mt-0.5 size-4 shrink-0 text-success-ink" aria-hidden="true" />{item}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-3">
                <a href="#acesso" data-access="criar" className={cn("inline-flex h-10 items-center rounded-[7px] bg-primary px-5 text-[14.5px] font-medium text-primary-foreground hover:bg-primary/85", colorShift, focusRing)}>Testar grátis por {TRIAL_DAYS} dias</a>
                <a href={`mailto:${BRAND_CONTACT_EMAIL}?subject=Demonstra%C3%A7%C3%A3o%20de%2015%20minutos%20da%20Justisia`} className={cn("inline-flex min-h-10 items-center rounded-[7px] px-2.5 text-[14px] text-muted-foreground hover:bg-accent hover:text-foreground", colorShift, focusRing)}>Prefere agendar uma demonstração de 15 min?</a>
              </div>
            </div>
            <div className="horizon-card flex flex-col rounded-[10px] border border-border bg-card p-6 sm:p-8">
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
