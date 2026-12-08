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
    bar: "bg-success",
    tone: "text-success-ink",
    detail: "A norma ou o julgado foi localizado na fonte original e sustenta a afirmação feita na minuta.",
  },
  {
    label: "Sustenta em parte",
    bar: "bg-warning",
    tone: "text-warning-ink",
    detail: "A fonte existe, mas cobre apenas parte do argumento ou exige ajuste de redação antes do protocolo.",
  },
  {
    label: "Não tem fonte",
    bar: "bg-warning",
    tone: "text-warning-ink",
    detail: "A citação não pôde ser localizada nas fontes conferidas e aparece destacada para revisão manual.",
  },
  {
    label: "Contradiz",
    bar: "bg-destructive",
    tone: "text-destructive",
    detail: "O texto original encontrado diverge do que a minuta afirmou, evitando erro material ou litigância de má-fé.",
  },
] as const;

const steps = [
  {
    number: "01",
    title: "Leitura dos autos no Cofre",
    text: "Você reúne os arquivos do processo no Cofre da Justisia (incluindo PDFs digitalizados) e pede a minuta ou a revisão diretamente dentro do caso.",
  },
  {
    number: "02",
    title: "Redação e extração automática das citações",
    text: "Enquanto a minuta é redigida ou revisada, a Justisia identifica cada artigo de lei, súmula e precedente mencionado no texto.",
  },
  {
    number: "03",
    title: "Confronto com a fonte original",
    text: "Cada referência é comparada com a fonte e recebe a marcação correspondente direto na peça, acompanhada dos comentários de revisão.",
  },
  {
    number: "04",
    title: "Revisão humana e exportação no modelo Word",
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

      <main className="px-[var(--jx-gutter)] pt-14 pb-24 lg:pt-20 lg:pb-32">
        <div className="max-w-[920px]">
          <p className="jx-label text-[var(--jx-sky-deep)]">Conferência na fonte</p>
          <h1 className="jx-display mt-4 text-[clamp(38px,5.6vw,88px)] text-[var(--jx-paper-ink)]">
            Como a Justisia confere cada lei e julgado antes do protocolo
          </h1>
          <p className="mt-7 max-w-[62ch] text-[17px] leading-relaxed text-pretty text-muted-foreground">
            IAs genéricas geram texto corrido que mistura normas reais com números de processos inexistentes. Na Justisia, toda citação da minuta passa por conferência contra a fonte e aparece marcada no texto antes de a peça sair do escritório.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link prefetch={false} href={accessPath("criar")} className={inkPill}>
              Testar por {TRIAL_DAYS} dias grátis
            </Link>
            <Link prefetch={false} href="/justisia-vs-chatgpt" className={quietLink}>
              Comparar Justisia e ChatGPT
            </Link>
          </div>
        </div>

        <section aria-labelledby="estados-title" className="mt-20 border-t border-[var(--jx-paper-line-strong)] pt-14">
          <p className="jx-label text-muted-foreground">Marcações no editor</p>
          <h2 id="estados-title" className="jx-display mt-3 text-[clamp(30px,4vw,60px)] text-[var(--jx-paper-ink)]">
            Os quatro resultados exibidos na minuta
          </h2>
          <dl className="jx-crop mt-10 grid border-y border-[var(--jx-paper-line-strong)] bg-card sm:grid-cols-2 lg:grid-cols-4">
            {statuses.map((item, index) => (
              <div
                key={item.label}
                className={`relative border-b border-line p-7 sm:border-b-0 ${index > 0 ? "lg:border-l" : ""} ${index % 2 === 1 ? "sm:border-l" : ""} ${index < 2 ? "sm:border-b lg:border-b-0" : ""}`}
              >
                <span aria-hidden="true" className={`mb-4 block h-1 w-10 ${item.bar}`} />
                <dt className={`text-[16px] font-medium ${item.tone}`}>{item.label}</dt>
                <dd className="mt-2.5 text-[15px] leading-relaxed text-muted-foreground">
                  {item.detail}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="etapas-title" className="mt-20 border-t border-[var(--jx-paper-line-strong)] pt-14">
          <p className="jx-label text-muted-foreground">Fluxo de revisão</p>
          <h2 id="etapas-title" className="jx-display mt-3 text-[clamp(30px,4vw,60px)] text-[var(--jx-paper-ink)]">
            Passo a passo do fluxo de revisão
          </h2>
          <div className="mt-10 grid gap-8 md:grid-cols-2">
            {steps.map((step) => (
              <section key={step.title} className="border-t border-line pt-6">
                <p className="font-mono text-[12px] text-[var(--jx-sky-deep)] tabular-nums">{step.number}</p>
                <h3 className="mt-3 text-[21px] leading-snug font-medium tracking-[-0.015em]">{step.title}</h3>
                <p className="mt-2.5 max-w-[54ch] text-[15.5px] leading-relaxed text-muted-foreground">
                  {step.text}
                </p>
              </section>
            ))}
          </div>
        </section>

        <section aria-labelledby="citacoes-faq-title" className="mt-20 border-t border-[var(--jx-paper-line-strong)] pt-14">
          <p className="jx-label text-muted-foreground">Dúvidas comuns</p>
          <h2 id="citacoes-faq-title" className="jx-display mt-3 text-[clamp(30px,4vw,60px)] text-[var(--jx-paper-ink)]">
            Perguntas frequentes
          </h2>
          <dl className="mt-10 border-t border-line">
            {faqs.map(({ q, a }) => (
              <div
                key={q}
                className="grid gap-3 border-b border-line py-7 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-12"
              >
                <dt className="text-[19px] leading-snug font-medium tracking-[-0.015em]">{q}</dt>
                <dd className="max-w-[60ch] text-[15.5px] leading-relaxed text-muted-foreground">{a}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
    </PublicPage>
  );
}
