import type { Metadata } from "next";
import Link from "next/link";
import { CheckIcon } from "@/components/ui/icons";
import { inkPill, PublicPage, quietLink } from "@/components/landing/public-frame";
import { accessPath } from "@/lib/access-paths";
import { billingSettings } from "@/lib/billing/office-billing";
import { modulePrices } from "@/lib/billing/modules";
import { PLAN_INCLUDES, PLAN_NAME, TRIAL_DAYS } from "@/lib/billing/plan-copy";
import { BRAND_CANONICAL, BRAND_CONTACT_EMAIL, BRAND_SITE_URL } from "@/lib/brand";
import { appNavigation, navIsReleased } from "@/lib/navigation";

const pageUrl = `${BRAND_SITE_URL}planos`;
const title = "Planos e preços da Justisia | 14 dias grátis sem cartão";
const description =
  "Um plano fixo por escritório, 14 dias grátis sem cadastrar cartão, pagamento mensal no PIX ou cartão e sem fidelidade. Veja o que está incluído no Plano Justisia e nos módulos extras.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: pageUrl },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: pageUrl,
    siteName: "Justisia",
    title,
    description,
  },
};

const money = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const extraModuleDescriptions: Record<string, string> = {
  publications: "Publicações do DJEN por OAB, consultas avulsas e vínculo direto ao caso.",
  "petition-models": "Biblioteca de modelos-base e modelos próprios do escritório em Word.",
  calc: "16 calculadoras jurídicas com índices oficiais e memória de cálculo detalhada.",
};

const hiddenLandingExtras = new Set(["ads", "dataset-review"]);

const faqs = [
  {
    q: "A Justisia tem teste grátis sem cartão de crédito?",
    a: `Sim. Todo escritório novo começa com ${TRIAL_DAYS} dias grátis, com acesso completo e sem cadastrar cartão de crédito.`,
  },
  {
    q: "A cobrança é por usuário ou por escritório?",
    a: "O Plano Justisia tem preço fixo mensal por escritório, pensado para advogados autônomos e pequenos escritórios que não querem pagar licenças caras por usuário.",
  },
  {
    q: "Existe fidelidade ou multa de cancelamento?",
    a: "Não. Depois do período de teste, você pode pagar um mês por vez no PIX ou cartão, ou assinar a renovação mensal sem fidelidade e cancelar quando quiser.",
  },
  {
    q: "Como funcionam os módulos extras?",
    a: "Módulos opcionais (como Publicações do DJEN por OAB, Modelos de petições e Calculadoras jurídicas) podem ser contratados por um mês, quando o escritório precisar, sem compromisso anual.",
  },
];

async function loadPricing() {
  const released = new Set<string>(appNavigation.filter(navIsReleased).map((item) => item.slug));
  const extras = await modulePrices().catch(() => []);
  return {
    price: billingSettings().price,
    extras: extras.filter((item) => released.has(item.module) && !hiddenLandingExtras.has(item.module)),
  };
}

export default async function PlanosPage() {
  const plan = await loadPricing();

  const softwareApplication = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Justisia",
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "Software jurídico",
    operatingSystem: "Web",
    inLanguage: "pt-BR",
    url: pageUrl,
    description: BRAND_CANONICAL,
    offers: {
      "@type": "Offer",
      name: PLAN_NAME,
      price: (plan.price / 100).toFixed(2),
      priceCurrency: "BRL",
      availability: "https://schema.org/InStock",
      url: pageUrl,
    },
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: "pt-BR",
    mainEntity: faqs.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  };

  return (
    <PublicPage>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareApplication).replace(/</g, "\\u003c") }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema).replace(/</g, "\\u003c") }}
      />

      <main className="mx-auto w-full max-w-[1040px] px-5 pt-14 sm:px-8 lg:pt-20">
        <p className="text-[14px] text-muted-foreground">Planos e preços transparentes</p>
        <h1 className="mt-3 max-w-[18ch] text-[40px] leading-[1.05] tracking-[-0.03em] text-balance sm:text-[52px]">
          Um plano fixo por escritório, sem fidelidade
        </h1>
        <p className="mt-6 max-w-[60ch] text-[17px] leading-relaxed text-pretty text-muted-foreground">
          Comece com {TRIAL_DAYS} dias grátis, sem cadastrar cartão de crédito. Depois do teste, o {PLAN_NAME} reúne a agente jurídica com conferência de citações, casos, documentos, prazos e portal do cliente por um valor fixo mensal.
        </p>

        <div className="mt-10 flex flex-wrap items-center gap-3">
          <Link href={accessPath("criar")} className={inkPill}>
            Começar {TRIAL_DAYS} dias grátis
          </Link>
          <Link href="/conferencia-de-citacoes" className={quietLink}>
            Como funciona a conferência de citações
          </Link>
        </div>

        <section
          aria-labelledby="plano-base-title"
          className="mt-14 grid gap-8 rounded-4xl bg-muted p-6 sm:p-10 lg:grid-cols-2 lg:gap-12"
        >
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="plano-base-title" className="text-[20px] tracking-[-0.015em]">
                {PLAN_NAME}
              </h2>
              <span className="text-[13.5px] font-medium text-success-ink">
                {TRIAL_DAYS} dias grátis, sem cartão
              </span>
            </div>
            <p className="mt-4 flex items-baseline gap-2">
              <span className="text-[42px] leading-none tracking-[-0.03em] tabular-nums">
                {money(plan.price)}
              </span>
              <span className="text-[14px] text-muted-foreground">por mês, por escritório</span>
            </p>
            <p className="mt-3 text-[14.5px] leading-relaxed text-muted-foreground">
              Pague um mês por vez no PIX ou cartão, ou assine a renovação mensal. Cancele quando quiser, sem multa e sem retenção dos seus arquivos.
            </p>
            <ul className="mt-6 grid gap-x-6 border-t border-line sm:grid-cols-2">
              {PLAN_INCLUDES.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 border-b border-line py-3 text-[15px] leading-snug"
                >
                  <CheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col justify-between rounded-3xl bg-card p-6 sm:p-8">
            <div>
              <h2 className="text-[20px] tracking-[-0.015em]">Módulos extras sob demanda</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
                Ative apenas no mês em que precisar, sem fidelidade anual.
              </p>
              <dl className="mt-6 border-t border-line">
                {plan.extras.length > 0 ? (
                  plan.extras.map((extra) => (
                    <div key={extra.module} className="border-b border-line py-4">
                      <div className="flex items-baseline justify-between gap-4">
                        <dt className="text-[16px] font-medium">{extra.label}</dt>
                        <dd className="text-[15px] tabular-nums text-foreground">
                          {money(extra.priceCents)}/mês
                        </dd>
                      </div>
                      {extraModuleDescriptions[extra.module] && (
                        <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">
                          {extraModuleDescriptions[extra.module]}
                        </p>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="border-b border-line py-4 text-[14.5px] text-muted-foreground">
                    Publicações do DJEN por OAB, Modelos de petições e Calculadoras jurídicas disponíveis na área de planos do escritório.
                  </div>
                )}
              </dl>
            </div>
            <p className="mt-6 text-[13.5px] text-muted-foreground">
              Dúvidas sobre migração ou plano para seu escritório? Escreva para{" "}
              <a href={`mailto:${BRAND_CONTACT_EMAIL}`} className="underline underline-offset-4">
                {BRAND_CONTACT_EMAIL}
              </a>
              .
            </p>
          </div>
        </section>

        <section aria-labelledby="planos-faq-title" className="mt-16 border-t border-line pt-12">
          <h2 id="planos-faq-title" className="text-[28px] leading-tight tracking-[-0.02em] sm:text-[34px]">
            Perguntas frequentes sobre planos e pagamento
          </h2>
          <dl className="mt-8 border-t border-line">
            {faqs.map(({ q, a }) => (
              <div
                key={q}
                className="grid gap-2 border-b border-line py-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-12"
              >
                <dt className="text-[18px] leading-snug tracking-[-0.015em]">{q}</dt>
                <dd className="max-w-[60ch] text-[15.5px] leading-relaxed text-muted-foreground">{a}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
    </PublicPage>
  );
}
