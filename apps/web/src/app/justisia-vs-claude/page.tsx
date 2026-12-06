import type { Metadata } from "next";
import Link from "next/link";
import { LandingComparison } from "@/components/landing/comparison-section";
import { inkPill, PublicPage, quietLink } from "@/components/landing/public-frame";
import { accessPath } from "@/lib/access-paths";
import { TRIAL_DAYS } from "@/lib/billing/plan-copy";
import { BRAND_SITE_URL } from "@/lib/brand";

const pageUrl = `${BRAND_SITE_URL}justisia-vs-claude`;
const title = "Justisia vs. Claude para advogados | Escritório integrado e fontes conferidas";
const description =
  "Compare a Justisia com o Claude (Pro/Team) na rotina jurídica: agente integrada a casos, prazos, Cofre, DJEN, honorários e portal do cliente, com conferência de citações na fonte e exportação em Word (.docx).";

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

const claudeDifferences = [
  {
    title: "Casos integrados vs. Projetos isolados",
    text: "No Claude, cada Projeto exige subir anexos novamente e vive desconectado de prazos, intimações do DJEN, clientes e honorários. Na Justisia, o Cofre de cada caso já reúne arquivos, prazos, tarefas, clientes e histórico no mesmo lugar.",
  },
  {
    title: "Agente que atua em todas as áreas do escritório",
    text: "Em vez de apenas responder texto numa janela de chat, a Justisia lê os autos no Cofre, organiza prazos na Agenda, prepara minutas com conferência de citações, envia documentos pelo portal do cliente e registra tudo com sua confirmação.",
  },
  {
    title: "Conferência automática de citações e saída em DOCX",
    text: "O Claude redige bem em texto corrido, mas não verifica cada lei e julgado contra a fonte nem entrega a peça pronta no papel timbrado do escritório. A Justisia marca cada citação no texto e exporta em DOCX ou PDF no modelo Word do escritório.",
  },
] as const;

const faqs = [
  {
    q: "Qual a diferença entre usar Claude Projects e a Justisia no escritório?",
    a: "O Claude Projects é um chat com anexos avulsos: ele não controla prazos, publicações do DJEN, honorários, portal do cliente ou assinatura pelo celular, nem confere automaticamente se cada jurisprudência citada existe na fonte. A Justisia integra a agente a toda a operação do escritório.",
  },
  {
    q: "A Justisia exporta a petição pronta no modelo Word do escritório?",
    a: "Sim. Diferente de copiar texto do chat e reformatar manualmente, você cadastra o modelo Word (.docx) do escritório uma vez e exporta minutas em DOCX ou PDF com a fonte, margens e espaçamento originais.",
  },
  {
    q: "A Justisia pede confirmação antes de alterar dados ou enviar algo ao cliente?",
    a: "Sim. No modo de permissão Manual, toda ação que cria, altera, apaga ou envia algo mostra antes o que vai fazer e só executa depois da sua confirmação.",
  },
];

export default function JustisiaVsClaudePage() {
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

      <main>
        <section className="mx-auto w-full max-w-[1240px] px-5 pt-14 sm:px-8 lg:pt-20">
          <p className="text-[14px] text-muted-foreground">Comparativo objetivo</p>
          <h1 className="mt-3 max-w-[18ch] text-[40px] leading-[1.05] tracking-[-0.03em] text-balance sm:text-[52px]">
            Justisia vs. Claude na rotina do escritório
          </h1>
          <p className="mt-6 max-w-[62ch] text-[17px] leading-relaxed text-pretty text-muted-foreground">
            O Claude é um ótimo chat para leitura e rascunho de textos longos, mas trabalha fora do seu escritório. A Justisia reúne casos, Cofre, prazos, clientes, honorários e uma agente jurídica que atua em todas as telas com conferência de citações na fonte.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href={accessPath("criar")} className={inkPill}>
              Testar a Justisia por {TRIAL_DAYS} dias grátis
            </Link>
            <Link href="/justisia-vs-chatgpt" className={quietLink}>
              Ver Justisia vs. ChatGPT
            </Link>
            <Link href="/planos" className={quietLink}>
              Ver planos e preços
            </Link>
          </div>
        </section>

        <LandingComparison showLinks={false} />

        <section
          aria-labelledby="claude-diff-title"
          className="mx-auto w-full max-w-[1240px] border-t border-line px-5 pt-16 sm:px-8"
        >
          <h2 id="claude-diff-title" className="text-[28px] leading-tight tracking-[-0.02em] sm:text-[34px]">
            Onde um chat genérico para e o escritório integrado começa
          </h2>
          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {claudeDifferences.map((item) => (
              <section key={item.title}>
                <h3 className="text-[19px] leading-snug tracking-[-0.015em]">{item.title}</h3>
                <p className="mt-2 text-[15.5px] leading-relaxed text-muted-foreground">{item.text}</p>
              </section>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="claude-faq-title"
          className="mx-auto mt-16 w-full max-w-[1240px] border-t border-line px-5 pt-16 sm:px-8"
        >
          <h2 id="claude-faq-title" className="text-[28px] leading-tight tracking-[-0.02em] sm:text-[34px]">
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
