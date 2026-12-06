import type { Metadata } from "next";
import Link from "next/link";
import { inkPill, PublicPage, quietLink } from "@/components/landing/public-frame";
import { accessPath } from "@/lib/access-paths";
import { TRIAL_DAYS } from "@/lib/billing/plan-copy";
import { BRAND_SITE_URL } from "@/lib/brand";

const pageUrl = `${BRAND_SITE_URL}conferencia-de-citacoes`;
const title = "Conferência de citações jurídicas na fonte | Justisia";
const description =
  "Entenda como a Justisia confere cada lei, súmula e julgado contra a fonte original antes do protocolo, marcando o que confere, sustenta em parte, não tem fonte ou contradiz.";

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

const statuses = [
  {
    label: "Confere",
    tone: "text-success-ink",
    detail: "A norma ou o julgado foi localizado na fonte original e sustenta a afirmação feita na minuta.",
  },
  {
    label: "Sustenta em parte",
    tone: "text-warning-ink",
    detail: "A fonte existe, mas cobre apenas parte do argumento ou exige ajuste de redação antes do protocolo.",
  },
  {
    label: "Não tem fonte",
    tone: "text-warning-ink",
    detail: "A citação não pôde ser localizada nas fontes conferidas e aparece destacada para revisão manual.",
  },
  {
    label: "Contradiz",
    tone: "text-destructive",
    detail: "O texto original encontrado diverge do que a minuta afirmou, evitando erro material ou litigância de má-fé.",
  },
] as const;

const steps = [
  {
    title: "1. Leitura dos autos no Cofre",
    text: "Você reúne os arquivos do processo no Cofre da Justisia (incluindo PDFs digitalizados) e pede a minuta ou a revisão diretamente dentro do caso.",
  },
  {
    title: "2. Redação e extração automática das citações",
    text: "Enquanto a minuta é redigida ou revisada, a Justisia identifica cada artigo de lei, súmula e precedente mencionado no texto.",
  },
  {
    title: "3. Confronto com a fonte original",
    text: "Cada referência é comparada com a fonte e recebe a marcação correspondente direto na peça, acompanhada dos comentários de revisão.",
  },
  {
    title: "4. Revisão humana e exportação no modelo Word",
    text: "Depois de revisar as marcações, você exporta a peça em DOCX ou PDF já com a fonte, as margens e o espaçamento do modelo Word do escritório.",
  },
] as const;

const faqs = [
  {
    q: "Como a Justisia evita jurisprudência inventada em petições?",
    a: "A Justisia compara cada citação de lei ou julgado contra a fonte original e sinaliza direto no texto o que confere, o que sustenta em parte, o que não tem fonte e o que contradiz, antes de você exportar a peça.",
  },
  {
    q: "A revisão humana continua sendo necessária?",
    a: "Sim. A conferência automatizada reduz o risco de citação inexistente ou descontextualizada e organiza a lista de revisão, mas a validação final e o protocolo permanecem sob responsabilidade do advogado.",
  },
  {
    q: "Posso exportar a peça revisada no modelo do meu escritório?",
    a: "Sim. Envie o modelo Word (.docx) do escritório nas configurações da Justisia e a minuta sai em DOCX ou PDF respeitando fonte, margens e espaçamento.",
  },
];

export default function ConferenciaDeCitacoesPage() {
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
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema).replace(/</g, "\\u003c") }}
      />

      <main className="mx-auto w-full max-w-[900px] px-5 pt-14 sm:px-8 lg:pt-20">
        <p className="text-[14px] text-muted-foreground">Conferência na fonte</p>
        <h1 className="mt-3 text-[40px] leading-[1.05] tracking-[-0.03em] text-balance sm:text-[52px]">
          Como a Justisia confere cada lei e julgado antes do protocolo
        </h1>
        <p className="mt-6 max-w-[62ch] text-[17px] leading-relaxed text-pretty text-muted-foreground">
          IAs genéricas geram texto corrido que mistura normas reais com números de processos inexistentes. Na Justisia, toda citação da minuta passa por conferência contra a fonte e aparece marcada no texto antes de a peça sair do escritório.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link href={accessPath("criar")} className={inkPill}>
            Testar por {TRIAL_DAYS} dias grátis
          </Link>
          <Link href="/justisia-vs-chatgpt" className={quietLink}>
            Comparar Justisia e ChatGPT
          </Link>
        </div>

        <section aria-labelledby="estados-title" className="mt-16 border-t border-line pt-12">
          <h2 id="estados-title" className="text-[28px] leading-tight tracking-[-0.02em] sm:text-[34px]">
            Os quatro resultados exibidos na minuta
          </h2>
          <dl className="mt-8 border-t border-line">
            {statuses.map((item) => (
              <div
                key={item.label}
                className="grid gap-2 border-b border-line py-5 sm:grid-cols-[minmax(0,180px)_1fr] sm:gap-8"
              >
                <dt className={`text-[15px] font-medium ${item.tone}`}>{item.label}</dt>
                <dd className="max-w-[60ch] text-[15.5px] leading-relaxed text-muted-foreground">
                  {item.detail}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="etapas-title" className="mt-16 border-t border-line pt-12">
          <h2 id="etapas-title" className="text-[28px] leading-tight tracking-[-0.02em] sm:text-[34px]">
            Passo a passo do fluxo de revisão
          </h2>
          <div className="mt-8 grid gap-8">
            {steps.map((step) => (
              <section key={step.title}>
                <h3 className="text-[20px] leading-snug tracking-[-0.015em]">{step.title}</h3>
                <p className="mt-2 max-w-[62ch] text-[15.5px] leading-relaxed text-muted-foreground">
                  {step.text}
                </p>
              </section>
            ))}
          </div>
        </section>

        <section aria-labelledby="citacoes-faq-title" className="mt-16 border-t border-line pt-12">
          <h2 id="citacoes-faq-title" className="text-[28px] leading-tight tracking-[-0.02em] sm:text-[34px]">
            Perguntas frequentes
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
