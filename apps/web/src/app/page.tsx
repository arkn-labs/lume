import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { ArrowRightIcon, CaretDownIcon, CheckIcon } from "@/components/ui/icons";
import { AccessCard } from "@/components/landing/access-card";
import { CLIENT_COPY } from "@/components/landing/client-copy";
import { COMPARISON_ROWS } from "@/components/landing/comparison-section";
import { sans } from "@/components/landing/fonts";
import { SiteHeader } from "@/components/landing/atelier/chrome";
import { AtelierFooter } from "@/components/landing/atelier/footer";
import { FilmCard } from "@/components/landing/day/film-card";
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

/** The browser's bar takes the blue at the top of the landing's sky. */
export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#165AA8" };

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

/**
 * What the access card needs from the address and the session. The card is on the page only for an
 * address that asks for it (`?acesso=`, an invitation or a message claim): older links and the
 * monitoring journey sign in there. Everyone else uses /sign-in and /sign-up.
 */
async function access(searchParams: SearchParams) {
  const params = await searchParams;
  const invite = typeof params.invite === "string" && /^[A-Za-z0-9_-]{43}$/.test(params.invite) ? params.invite : undefined;
  const messageClaim = parseMessageClaimToken(params.messageClaim);
  if (!invite && !messageClaim && typeof params.acesso !== "string") return null;
  const signedIn = await getSession().then(Boolean).catch(() => false);
  return { invite, messageClaim, signedIn, challengeKey: turnstileSiteKey() };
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


/** What the citation check says about each citation, in the product's own words and colors. */
const citationMarks = [
  { label: "Confere", tone: "bg-success", text: "O texto citado está na fonte, com o link para abrir." },
  { label: "Sustenta em parte", tone: "bg-warning", text: "A fonte existe, mas não diz tudo o que a frase afirma." },
  { label: "Sem fonte", tone: "bg-subtle-foreground", text: "Nada do que a Justisia leu corresponde a essa citação." },
  { label: "Contradiz", tone: "bg-destructive", text: "A fonte diz o contrário do que está escrito." },
] as const;

/** The four stages of a case, each with what the office does there. */
const stages = [
  { title: "Triagem e atendimento", text: "Receba o cliente, organize o caso no Cofre e conduza a análise inicial com playbooks e propostas." },
  { title: "Pesquisa e estratégia", text: "Leia autos longos, inclusive PDFs digitalizados, pesquise julgados e monte cálculos com memória detalhada." },
  { title: "Redação e protocolo", text: "Redija no modelo Word do escritório, revise citações e comentários no texto e separe os anexos para o PJe." },
  { title: "Acompanhamento e gestão", text: "Controle prazos, publicações do DJEN, honorários, e-mails e a trilha de atividade do escritório." },
] as const;

const section = "mx-auto max-w-[1240px] px-[var(--jx-gutter)]";
const lead = "max-w-[56ch] text-[16.5px] leading-relaxed text-pretty text-muted-foreground";
const shot = "block h-auto w-full rounded-[12px] border border-border-strong bg-card shadow-(--shadow-float)";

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
  const trial = `Testar grátis por ${TRIAL_DAYS} dias`;
  return (
    <div className={cn(sans.className, "landing-atelier min-h-dvh")}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organization).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareApplication).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, "\\u003c") }} />
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[101] focus:rounded-lg focus:bg-card focus:px-4 focus:py-2 focus:text-foreground">Ir para o conteúdo</a>
      <SiteHeader />

      <main id="conteudo">
        {/* The workspace's own day sky, the headline, one action and the film of the product. */}
        <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-[min(760px,92dvh)]">
            <div className="absolute inset-0 bg-linear-to-b from-[#165AA8] via-[#4D8FD6] via-58% to-[var(--background)]" />
            <div className="absolute inset-0 bg-cover bg-no-repeat opacity-[0.86] contrast-[1.12] saturate-[1.24]" style={{ backgroundImage: "url('/media/nuvens-dia.webp')", backgroundPosition: "center 100%" }} />
            {/* The upper sky stays deep behind the headline; the clouds gather around the film. */}
            <div className="absolute inset-x-0 top-0 h-[62%] bg-[linear-gradient(180deg,rgb(16_70_140/0.92)_0%,rgb(22_90_168/0.72)_46%,transparent_100%)]" />
            <div className="jx-dither absolute inset-0 text-[#0A2540]/[0.15] [mask-image:linear-gradient(180deg,rgb(0_0_0/0.9)_0%,rgb(0_0_0/0.72)_56%,transparent_94%)]" />
            <div className="absolute inset-x-0 bottom-0 h-[44%] bg-linear-to-b from-transparent to-[var(--background)]" />
          </div>

          <div className={cn(section, "pt-[calc(7.5rem+env(safe-area-inset-top))] pb-20 text-center sm:pt-[calc(9rem+env(safe-area-inset-top))]")}>
            <h1 id="hero-title" className="mx-auto max-w-[18ch] text-[clamp(36px,5.4vw,64px)] leading-[1.04] font-medium tracking-[-0.035em] text-balance text-white [text-shadow:0_1px_24px_rgb(10_37_64/0.28)]">
              Peticione sem medo de citação inventada.
            </h1>
            <p className="mx-auto mt-5 max-w-[52ch] text-[17px] leading-relaxed text-pretty text-white/92 [text-shadow:0_1px_16px_rgb(10_37_64/0.3)] sm:text-[18.5px]">
              A Justisia lê os autos, redige no modelo do seu escritório e confere cada artigo e julgado na fonte antes de a peça sair.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link prefetch={false} href="/sign-up" className="jx-button jx-button-ink px-5">{trial}<ArrowRightIcon className="size-4" aria-hidden="true" /></Link>
              <Link prefetch={false} href="/sign-in" className="jx-button jx-button-sky px-5">Entrar</Link>
            </div>
            <p className="mt-4 text-[13.5px] font-medium text-[#0F2A4D]/85">Sem cartão. Para advogados autônomos e pequenos escritórios.</p>

            <div className="mx-auto mt-12 max-w-[1112px] sm:mt-14">
              <FilmCard src="/media/justisia-lancamento.mp4" poster="/media/justisia-lancamento-1920.webp" posterSet="/media/justisia-lancamento-960.webp 960w, /media/justisia-lancamento-1920.webp 1920w" label="Apresentação da Justisia, 30 segundos" />
            </div>
          </div>
        </section>

        {card && (
          <section id="acesso" aria-label="Acesso" className={cn(section, "scroll-mt-20 pb-20")}>
            <div className="mx-auto max-w-[440px]"><AccessCard anchor="acesso" {...card} /></div>
          </section>
        )}

        {/* The citation check: what the product marks, beside the screen where it marks it. */}
        <section id="citacoes" aria-labelledby="citacoes-title" className={cn(section, "scroll-mt-20 py-20 sm:py-28")}>
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-x-16">
            <div className="lg:col-span-5">
              <h2 id="citacoes-title" className="jx-display">Cada citação conferida antes do protocolo</h2>
              <p className={cn(lead, "mt-5")}>Antes de você exportar a minuta, a Justisia compara cada artigo de lei, súmula e julgado com a fonte original e marca o resultado no próprio texto.</p>
              <dl className="mt-8 border-t border-line">
                {citationMarks.map(mark => (
                  <div key={mark.label} className="flex gap-3.5 border-b border-line py-4">
                    <span aria-hidden="true" className={cn("mt-[7px] size-2.5 shrink-0 rounded-full", mark.tone)} />
                    <div>
                      <dt className="text-[15px] font-medium text-foreground">{mark.label}</dt>
                      <dd className="mt-0.5 text-[14.5px] leading-relaxed text-muted-foreground">{mark.text}</dd>
                    </div>
                  </div>
                ))}
              </dl>
              <Link prefetch={false} href="/conferencia-de-citacoes" className="mt-6 inline-flex min-h-11 items-center gap-1.5 text-[14.5px] font-medium text-brand-ink underline-offset-4 hover:underline">
                Como a conferência funciona<ArrowRightIcon className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="lg:col-span-7">
              {/* eslint-disable-next-line @next/next/no-img-element -- a screen of the product, sized by srcset */}
              <img src="/landing/tela-citacoes-1600.webp" srcSet="/landing/tela-citacoes-800.webp 800w, /landing/tela-citacoes-1600.webp 1600w" sizes="(min-width: 1024px) 660px, 92vw" width={1600} height={1100} loading="lazy" decoding="async"
                alt="Tela da Justisia com uma petição aberta e, ao lado, a lista de citações com o resultado da conferência de cada uma" className={shot} />
            </div>
          </div>
        </section>

        {/* The stages of a case over the screen of a case. */}
        <section id="jornada" aria-labelledby="jornada-title" className="scroll-mt-20 border-y border-line bg-card py-20 sm:py-28">
          <div className={section}>
            <h2 id="jornada-title" className="jx-display max-w-[20ch]">O caso inteiro no mesmo lugar</h2>
            <p className={cn(lead, "mt-5")}>Uma agente jurídica trabalha ao lado de cada tela do escritório: ela vê o caso aberto, lê os arquivos do Cofre e segue as regras que você definiu.</p>
            <ol className="mt-12 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {stages.map((stage, index) => (
                <li key={stage.title} className="border-t border-line pt-5">
                  <p className="text-[13px] font-medium text-subtle-foreground tabular-nums">{index + 1} de {stages.length}</p>
                  <h3 className="mt-2 text-[18px] font-medium tracking-[-0.015em] text-foreground">{stage.title}</h3>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-muted-foreground">{stage.text}</p>
                </li>
              ))}
            </ol>
            <div className="mt-14 grid gap-6 lg:grid-cols-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- a screen of the product, sized by srcset */}
              <img src="/landing/tela-caso-1600.webp" srcSet="/landing/tela-caso-800.webp 800w, /landing/tela-caso-1600.webp 1600w" sizes="(min-width: 1024px) 560px, 92vw" width={1600} height={1000} loading="lazy" decoding="async"
                alt="Tela de um caso no Cofre da Justisia, com os documentos, as tarefas e a conversa do caso" className={shot} />
              {/* eslint-disable-next-line @next/next/no-img-element -- a screen of the product, sized by srcset */}
              <img src="/landing/tela-agenda-1600.webp" srcSet="/landing/tela-agenda-800.webp 800w, /landing/tela-agenda-1600.webp 1600w" sizes="(min-width: 1024px) 560px, 92vw" width={1600} height={1000} loading="lazy" decoding="async"
                alt="Agenda da Justisia com as reuniões e os prazos da semana" className={shot} />
            </div>
          </div>
        </section>

        {/* The client's side: three marks and the facts of the signature. */}
        <section id="cliente" aria-labelledby="cliente-title" className={cn(section, "scroll-mt-20 py-20 sm:py-28")}>
          <div className="grid gap-12 lg:grid-cols-12 lg:gap-x-16">
            <div className="lg:col-span-5">
              <h2 id="cliente-title" className="jx-display">{CLIENT_COPY.title}</h2>
              <p className={cn(lead, "mt-5")}>{CLIENT_COPY.paragraph}</p>
              <ol className="mt-8 flex flex-wrap gap-x-8 gap-y-4">
                {CLIENT_COPY.marks.map((mark, index) => (
                  <li key={mark.label} className="flex items-center gap-3">
                    <span aria-hidden="true" className="flex size-7 items-center justify-center rounded-full bg-brand-soft text-[13px] font-medium text-brand-ink tabular-nums">{index + 1}</span>
                    <span>
                      <span className="block text-[14.5px] font-medium text-foreground">{mark.label}</span>
                      <span className="block text-[13px] text-muted-foreground">{mark.caption}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <dl className="border-t border-line lg:col-span-7">
              {CLIENT_COPY.facts.map(fact => (
                <div key={fact.label} className="grid gap-1 border-b border-line py-5 sm:grid-cols-[9rem_1fr] sm:gap-6">
                  <dt className="text-[14.5px] font-medium text-foreground">{fact.label}</dt>
                  <dd className="text-[14.5px] leading-relaxed text-muted-foreground">{fact.value}</dd>
                </div>
              ))}
              {CLIENT_COPY.link && (
                <Link prefetch={false} href={CLIENT_COPY.link.href} className="mt-5 inline-flex min-h-11 items-center gap-1.5 text-[14.5px] font-medium text-brand-ink underline-offset-4 hover:underline">
                  {CLIENT_COPY.link.label}<ArrowRightIcon className="size-4" aria-hidden="true" />
                </Link>
              )}
            </dl>
          </div>
        </section>

        {/* Justisia beside a generic AI chat, row by row. */}
        <section id="comparativo" aria-labelledby="comparativo-title" className="scroll-mt-20 border-y border-line bg-card py-20 sm:py-28">
          <div className={section}>
            <h2 id="comparativo-title" className="jx-display max-w-[22ch]">Justisia ou uma assinatura genérica de IA</h2>
            <p className={cn(lead, "mt-5")}>Um chat genérico entrega texto solto, fora da rotina do escritório. Na Justisia, a agente trabalha dentro dos casos, dos prazos e dos documentos.</p>
            <div className="mt-12">
              <div aria-hidden="true" className="hidden border-b border-border-strong pb-3 text-[13px] font-medium md:grid md:grid-cols-12 md:gap-x-8">
                <span className="col-span-3 text-subtle-foreground">Etapa</span>
                <span className="col-span-5 text-brand-ink">Na Justisia</span>
                <span className="col-span-4 text-subtle-foreground">No ChatGPT, Claude ou IA genérica</span>
              </div>
              <dl>
                {COMPARISON_ROWS.map(row => (
                  <div key={row.topic} className="grid gap-3 border-b border-line py-6 md:grid-cols-12 md:gap-x-8">
                    <dt className="text-[16px] font-medium tracking-[-0.01em] text-foreground md:col-span-3">{row.topic}</dt>
                    <dd className="flex items-start gap-2.5 text-[14.5px] leading-relaxed text-foreground md:col-span-5">
                      <CheckIcon className="mt-1 size-4 shrink-0 text-brand" aria-hidden="true" />
                      <span><span className="mb-1 block text-[13px] font-medium text-brand-ink md:hidden">Na Justisia</span>{row.justisia}</span>
                    </dd>
                    <dd className="pl-[26px] text-[14.5px] leading-relaxed text-muted-foreground md:col-span-4 md:pl-0">
                      <span className="mb-1 block text-[13px] font-medium text-subtle-foreground md:hidden">No ChatGPT, Claude ou IA genérica</span>{row.generic}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[14.5px] font-medium">
                <Link prefetch={false} href="/justisia-vs-chatgpt" className="inline-flex min-h-11 items-center text-brand-ink underline-offset-4 hover:underline">Justisia e ChatGPT</Link>
                <Link prefetch={false} href="/justisia-vs-claude" className="inline-flex min-h-11 items-center text-brand-ink underline-offset-4 hover:underline">Justisia e Claude</Link>
              </div>
            </div>
          </div>
        </section>

        {/* Plans: the Plano Justisia and the extra modules. The prices are the ones offices pay today:
            the plan's from the billing settings, the modules' from Administração. */}
        <section id="planos" aria-labelledby="planos-title" className={cn(section, "scroll-mt-20 py-20 sm:py-28")}>
          <h2 id="planos-title" className="jx-display max-w-[20ch]">Um plano para o escritório, módulos quando precisar</h2>
          <p className={cn(lead, "mt-5")}>Comece com {TRIAL_DAYS} dias grátis, sem cartão. Depois, o Plano Justisia cobre o dia a dia do escritório por um valor fixo, e os módulos extras entram por um mês, sem fidelidade.</p>

          <div className="mt-12 grid overflow-hidden rounded-[14px] border border-border-strong bg-card shadow-(--shadow-sheet) lg:grid-cols-2">
            <div className="flex flex-col p-7 sm:p-9">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h3 className="text-[18px] font-medium tracking-[-0.015em] text-foreground">{PLAN_NAME}</h3>
                <span className="text-[13.5px] font-medium text-success-ink">{TRIAL_DAYS} dias grátis, sem cartão</span>
              </div>
              <p className="mt-7 flex flex-wrap items-baseline gap-x-3 gap-y-2">
                <span className="text-[clamp(44px,5vw,64px)] leading-none font-medium tracking-[-0.045em] text-foreground tabular-nums">{money(plan.price)}</span>
                <span className="text-[14px] text-muted-foreground">por mês, por escritório</span>
              </p>
              <p className="mt-3 text-[13.5px] text-muted-foreground">Depois do teste, pague um mês por vez no PIX ou cartão, ou assine a renovação mensal.</p>
              <ul className="mt-7 grid gap-x-8 border-t border-line sm:grid-cols-2">
                {PLAN_INCLUDES.map(item => (
                  <li key={item} className="flex items-start gap-2.5 border-b border-line py-3 text-[14.5px] leading-snug text-foreground">
                    <CheckIcon className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />{item}
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
                <Link prefetch={false} href="/sign-up" className="jx-button jx-button-ink">{trial}</Link>
                <a href={demo} className="inline-flex min-h-11 items-center text-[14px] text-muted-foreground underline decoration-border-strong underline-offset-4 transition-colors duration-150 ease-(--ease) hover:text-foreground">Agendar uma demonstração de 15 min</a>
              </div>
            </div>
            <div className="flex flex-col border-t border-line bg-pane p-7 sm:p-9 lg:border-t-0 lg:border-l">
              <h3 className="text-[18px] font-medium tracking-[-0.015em] text-foreground">Módulos extras</h3>
              <p className="mt-3 max-w-[52ch] text-[14.5px] leading-relaxed text-muted-foreground">Cada pagamento libera um mês do módulo, sem assinatura nem renovação automática, enquanto o plano estiver em dia. Quando o mês termina, os dados continuam guardados.</p>
              {plan.extras.length ? (
                <dl className="mt-7 border-t border-line">
                  {plan.extras.map(({ module, label, priceCents }) => {
                    const summary = extraModuleDescriptions[module];
                    return (
                      <div key={module} className="flex items-baseline justify-between gap-6 border-b border-line py-4">
                        <dt className="min-w-0">
                          <span className="block text-[15.5px] font-medium tracking-[-0.01em] text-foreground">{label}</span>
                          {summary && <span className="mt-1 block text-[13.5px] leading-snug text-pretty text-muted-foreground">{summary}</span>}
                        </dt>
                        <dd className="shrink-0 text-[16px] font-medium text-foreground tabular-nums">{money(priceCents)}<span className="ml-1 text-[13px] font-normal text-muted-foreground">por mês</span></dd>
                      </div>
                    );
                  })}
                </dl>
              ) : (
                <p className="mt-7 text-[14px] text-muted-foreground">Os preços dos módulos extras não puderam ser carregados agora.</p>
              )}
            </div>
          </div>
        </section>

        {/* Questions, collapsible and still readable in HTML for answer engines. */}
        <section id="perguntas" aria-labelledby="perguntas-title" className="scroll-mt-20 border-t border-line bg-card py-20 sm:py-28">
          <div className={cn(section, "grid gap-10 lg:grid-cols-12 lg:gap-x-16")}>
            <h2 id="perguntas-title" className="jx-display lg:col-span-4">Perguntas frequentes</h2>
            <div className="border-t border-line lg:col-span-8">
              {questions.map(({ q, a }, index) => (
                <details key={q} open={index === 0} className="group border-b border-line">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-6 py-5 text-left text-[16.5px] leading-snug font-medium tracking-[-0.01em] text-foreground marker:content-none [&::-webkit-details-marker]:hidden">
                    <span className="text-balance">{q}</span>
                    <CaretDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-(--ease) group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <p className="max-w-[66ch] pb-6 text-[15px] leading-relaxed text-pretty text-muted-foreground">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* The closing: the one painting of the page, still, behind the invitation to start. */}
        <section aria-labelledby="comece-title" className={cn(section, "py-20 sm:py-28")}>
          <div className="jx-dark relative isolate overflow-hidden rounded-[18px]">
            {/* eslint-disable-next-line @next/next/no-img-element -- the page's one painting, sized by srcset */}
            <img src="/landing/justisia-1280.webp" srcSet="/landing/justisia-1280.webp 1280w, /landing/justisia-2560.webp 2560w" sizes="(min-width: 1240px) 1112px, 92vw" loading="lazy" decoding="async"
              alt="Pintura a óleo de uma estátua de mármore da Justiça vendada, com a balança erguida, sob um céu de nuvens ao amanhecer" className="jx-cover -z-10 object-[72%_38%]" />
            <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgb(14_21_34/0.78)_0%,rgb(14_21_34/0.52)_46%,rgb(14_21_34/0.08)_100%)] max-lg:bg-[rgb(14_21_34/0.62)]" />
            <div className="px-7 py-16 sm:px-12 sm:py-20 lg:max-w-[60%] lg:py-24">
              <h2 id="comece-title" className="jx-display text-white">Comece com {TRIAL_DAYS} dias grátis, sem cartão</h2>
              <p className="mt-4 max-w-[46ch] text-[16.5px] leading-relaxed text-white/85">Traga um caso real, peça a primeira minuta e confira as citações na fonte.</p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link prefetch={false} href="/sign-up" className="jx-button jx-button-sky px-5">{trial}<ArrowRightIcon className="size-4" aria-hidden="true" /></Link>
                <a href={demo} className="jx-button jx-button-line px-5">Agendar uma demonstração</a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <AtelierFooter contactEmail={BRAND_CONTACT_EMAIL} description={BRAND_CANONICAL} />
    </div>
  );
}
