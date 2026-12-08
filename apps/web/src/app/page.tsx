import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CaretDownIcon, CheckIcon } from "@/components/ui/icons";
import { AccessCard } from "@/components/landing/access-card";
import { LandingCitationProof } from "@/components/landing/citation-scene";
import { CLIENT_COPY } from "@/components/landing/client-copy";
import { LandingClient } from "@/components/landing/client-scene";
import { sans } from "@/components/landing/fonts";
import { LandingStages } from "@/components/landing/landing-sections";
import { Curtain, ScrollProgress, SiteHeader, SmoothScroll } from "@/components/landing/atelier/chrome";
import { AtelierFooter } from "@/components/landing/atelier/footer";
import { HeroScene } from "@/components/landing/atelier/hero";
import { ClosingScene, ComparisonScene, ManifestoScene, ShowreelScene } from "@/components/landing/atelier/scenes";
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

/** The browser's bar matches the landing's daylight paper. */
export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#F4F4F0" };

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
  const demo = `mailto:${BRAND_CONTACT_EMAIL}?subject=Demonstra%C3%A7%C3%A3o%20de%2015%20minutos%20da%20Justisia`;
  return (
    <div className={cn(sans.className, "landing-atelier min-h-dvh")}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organization).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareApplication).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, "\\u003c") }} />
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[101] focus:bg-[var(--jx-pearl)] focus:px-4 focus:py-2 focus:text-[var(--jx-ink)]">Ir para o conteúdo</a>
      <Curtain />
      <SmoothScroll />
      <ScrollProgress />
      <SiteHeader />

      <main id="conteudo">
        {/* The painting of Lady Justice at dawn, the headline and the office's access. */}
        <HeroScene card={<AccessCard anchor="acesso" {...card} />} />

        {/* Clouds rise over the hero with the citation heading, then the interactive check lies on paper. */}
        <Suspense fallback={null}><LandingCitationProof /></Suspense>

        {/* The four stages of a case over papers in the wind. */}
        <Suspense fallback={null}><LandingStages /></Suspense>

        {/* The client's side: the office sends a document, the client signs it on the phone, the case has it back. */}
        <Suspense fallback={null}><LandingClient /></Suspense>

        <Suspense fallback={null}><ShowreelScene /></Suspense>

        {/* Justisia beside a generic AI chat, under the arches of the Palace of Justice. */}
        <Suspense fallback={null}><ComparisonScene /></Suspense>

        {/* The manifesto between the two hands. */}
        <Suspense fallback={null}><ManifestoScene /></Suspense>

        {/* Questions on paper beside the library, collapsible and still readable in HTML for answer engines. */}
        <section id="perguntas" aria-labelledby="perguntas-title" className="jx-light relative scroll-mt-16 px-[var(--jx-gutter)] py-28 sm:py-36">
          <div className="grid grid-cols-1 gap-14 lg:grid-cols-6 lg:gap-x-[var(--jx-gutter)]">
            <div className="lg:col-span-2">
              <div className="lg:sticky lg:top-28">
                <h2 id="perguntas-title" className="jx-display text-[clamp(42px,5.4vw,96px)]">Perguntas frequentes</h2>
                <figure className="jx-crop relative mt-10 aspect-[4/3] overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a painting in a crop */}
                  <img src="/landing/biblioteca-1280.webp" srcSet="/landing/biblioteca-1280.webp 1280w, /landing/biblioteca-2560.webp 2560w" sizes="(min-width: 1024px) 32vw, 100vw"
                    alt="Pintura a óleo de uma antiga biblioteca jurídica pela manhã, com estantes de livros encadernados e um livro aberto sobre a mesa"
                    loading="lazy" decoding="async" className="size-full object-cover object-[30%_50%]" />
                </figure>
              </div>
            </div>
            <div className="border-t border-line lg:col-span-4 lg:col-start-3 lg:pl-[8.333%]">
              {questions.map(({ q, a }, index) => (
                <details key={q} open={index === 0} className="group border-b border-line">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-6 py-6 text-left text-[clamp(18px,1.6vw,23px)] leading-snug font-medium tracking-[-0.02em] text-foreground marker:content-none [&::-webkit-details-marker]:hidden">
                    <span className="text-balance">{q}</span>
                    <span aria-hidden="true" className="inline-flex size-9 shrink-0 items-center justify-center border border-line transition-colors duration-150 ease-(--ease) group-open:border-foreground group-open:bg-foreground group-open:text-background">
                      <CaretDownIcon className="size-4 transition-transform duration-300 ease-(--ease) group-open:rotate-180" />
                    </span>
                  </summary>
                  <p className="max-w-[62ch] pb-7 text-[16px] leading-relaxed text-pretty text-muted-foreground">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Plans: the Plano Justisia and the extra modules. The prices are the ones offices pay today:
            the plan's from the billing settings, the modules' from Administração. */}
        <section id="planos" aria-labelledby="planos-title" className="jx-light relative scroll-mt-16 border-t border-[var(--jx-paper-line)] bg-[var(--jx-paper-2)] px-[var(--jx-gutter)] py-28 sm:py-36">
          <div className="grid grid-cols-1 items-end gap-8 lg:grid-cols-6 lg:gap-x-[var(--jx-gutter)]">
            <h2 id="planos-title" className="jx-display text-[clamp(40px,5.6vw,100px)] text-[var(--jx-paper-ink)] lg:col-span-4">Um plano para o escritório, módulos quando precisar</h2>
            <p className="max-w-[44ch] text-[16px] leading-relaxed text-pretty text-muted-foreground lg:col-span-2">Comece com {TRIAL_DAYS} dias grátis, sem cartão. Depois, o Plano Justisia cobre o dia a dia do escritório por um valor fixo, e os módulos extras entram por um mês, sem fidelidade.</p>
          </div>

          <div className="jx-crop mt-16 grid grid-cols-1 border-y border-[var(--jx-paper-line-strong)] bg-card lg:mt-20 lg:grid-cols-6">
            <div className="relative flex flex-col p-8 sm:p-10 lg:col-span-3 lg:p-12">
              <span aria-hidden="true" className="absolute inset-x-0 -top-px h-[2px] bg-[var(--jx-sky-deep)]" />
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h3 className="text-[19px] font-medium tracking-[-0.015em] text-foreground">{PLAN_NAME}</h3>
                <span className="jx-label text-[var(--jx-sky-deep)]">{TRIAL_DAYS} dias grátis, sem cartão</span>
              </div>
              <p className="mt-10 flex flex-wrap items-baseline gap-x-3 gap-y-2">
                <span className="text-[clamp(56px,6vw,96px)] leading-none font-medium tracking-[-0.055em] text-foreground tabular-nums">{money(plan.price)}</span>
                <span className="text-[14px] text-muted-foreground">por mês, por escritório</span>
              </p>
              <p className="mt-3 text-[13.5px] text-muted-foreground">Depois do teste, pague um mês por vez no PIX ou cartão, ou assine a renovação mensal.</p>
              <ul className="mt-8 grid gap-x-8 border-t border-line sm:grid-cols-2">
                {PLAN_INCLUDES.map(item => (
                  <li key={item} className="flex items-start gap-2.5 border-b border-line py-3.5 text-[14.5px] leading-snug text-foreground">
                    <CheckIcon className="mt-0.5 size-4 shrink-0 text-[var(--jx-sky-deep)]" aria-hidden="true" />{item}
                  </li>
                ))}
              </ul>
              <div className="mt-10 flex flex-wrap items-center gap-x-5 gap-y-3">
                <Link prefetch={false} href="/sign-up" className="jx-button jx-button-ink">Testar grátis por {TRIAL_DAYS} dias</Link>
                <a href={demo} className="inline-flex min-h-11 items-center text-[14px] text-muted-foreground underline decoration-[var(--jx-paper-line-strong)] underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground">Prefere agendar uma demonstração de 15 min?</a>
              </div>
            </div>
            <div className="flex flex-col border-t border-[var(--jx-paper-line-strong)] bg-pane p-8 sm:p-10 lg:col-span-3 lg:border-t-0 lg:border-l lg:p-12">
              <h3 className="text-[19px] font-medium tracking-[-0.015em] text-foreground">Módulos extras</h3>
              <p className="mt-3 max-w-[52ch] text-[15px] leading-relaxed text-muted-foreground">Cada pagamento libera um mês do módulo, sem assinatura nem renovação automática, enquanto o plano estiver em dia. Quando o mês termina, os dados continuam guardados.</p>
              {plan.extras.length ? (
                <dl className="mt-8 border-t border-line">
                  {plan.extras.map(({ module, label, priceCents }) => {
                    const summary = extraModuleDescriptions[module];
                    return (
                      <div key={module} className="flex items-baseline justify-between gap-6 border-b border-line py-5">
                        <dt className="min-w-0">
                          <span className="block text-[16px] font-medium tracking-[-0.01em] text-foreground">{label}</span>
                          {summary && <span className="mt-1 block text-[13.5px] leading-snug text-pretty text-muted-foreground">{summary}</span>}
                        </dt>
                        <dd className="shrink-0 text-[17px] font-medium text-foreground tabular-nums">{money(priceCents)}<span className="ml-1 text-[13px] font-normal text-muted-foreground">por mês</span></dd>
                      </div>
                    );
                  })}
                </dl>
              ) : (
                <p className="mt-8 text-[14px] text-muted-foreground">Os preços dos módulos extras não puderam ser carregados agora.</p>
              )}
            </div>
          </div>
        </section>

        {/* The closing over the Praça dos Três Poderes at nightfall. */}
        <Suspense fallback={null}>
          <ClosingScene trialDays={TRIAL_DAYS}>
            <a href={demo} className="jx-button jx-button-line backdrop-blur-[2px]">Prefere agendar uma demonstração de 15 min?</a>
          </ClosingScene>
        </Suspense>
      </main>

      <AtelierFooter contactEmail={BRAND_CONTACT_EMAIL} description={BRAND_CANONICAL} />
    </div>
  );
}
