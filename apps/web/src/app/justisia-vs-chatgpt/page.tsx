import type { Metadata } from "next";
import Link from "next/link";
import { LandingComparison } from "@/components/landing/comparison-section";
import { inkPill, PublicPage, quietLink } from "@/components/landing/public-frame";
import { accessPath } from "@/lib/access-paths";
import { TRIAL_DAYS } from "@/lib/billing/plan-copy";
import { BRAND_SITE_URL } from "@/lib/brand";

const pageUrl = `${BRAND_SITE_URL}justisia-vs-chatgpt`;
const title = "Justisia vs. ChatGPT para advogados | Conferência de fontes e sigilo";
const description =
  "Compare a Justisia com o ChatGPT e IAs genéricas no trabalho jurídico: conferência de citações na fonte, modelo Word do escritório, contexto dos autos, permissões e isolamento por escritório.";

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

const securityPoints = [
  {
    number: "01",
    title: "Isolamento por escritório",
    text: "Cada escritório acessa apenas os próprios casos, arquivos do Cofre, pastas restritas e histórico de atividade. O acesso no servidor deriva sempre da sessão autenticada.",
  },
  {
    number: "02",
    title: "Modo de permissão com confirmação",
    text: "No modo Manual, a Justisia mostra exatamente o que vai criar, alterar, apagar ou enviar e aguarda sua confirmação antes de executar a ação.",
  },
  {
    number: "03",
    title: "Portal do cliente separado do Cofre interno",
    text: "Quando você envia um documento para assinatura pelo celular, o cliente acessa apenas o que foi publicado no portal e nunca vê os arquivos internos do escritório.",
  },
] as const;

const faqs = [
  {
    q: "A Justisia substitui o ChatGPT na advocacia?",
    a: "Para tarefas forenses que exigem sigilo por caso, conferência de leis e julgados na fonte, exportação no modelo Word do escritório e vínculo com prazos e clientes, sim. O ChatGPT continua útil para rascunhos genéricos sem dados sigilosos.",
  },
  {
    q: "Por que não basta copiar o texto do ChatGPT para o Word?",
    a: "Além de perder tempo reformatando margens, fontes e cabeçalhos a cada peça, o advogado precisa conferir manualmente se cada acórdão e artigo citado existe e não foi inventado.",
  },
  {
    q: "Como a Justisia protege documentos confidenciais de clientes?",
    a: "Os casos e documentos ficam isolados por escritório, com controle de participantes por caso, pastas privadas ou restritas e registro de auditoria das ações realizadas.",
  },
];

export default function JustisiaVsChatgptPage() {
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

      <main className="pb-24 lg:pb-32">
        <section className="px-[var(--jx-gutter)] pt-14 lg:pt-20">
          <div className="max-w-[920px]">
            <p className="jx-label text-[var(--jx-sky-deep)]">Comparativo objetivo</p>
            <h1 className="jx-display mt-4 text-[clamp(38px,5.6vw,88px)] text-[var(--jx-paper-ink)]">
              Justisia vs. ChatGPT no dia a dia da advocacia
            </h1>
            <p className="mt-7 max-w-[62ch] text-[17px] leading-relaxed text-pretty text-muted-foreground">
              Ferramentas de chat genéricas foram feitas para conversas avulsas. A Justisia foi construída para o fluxo completo do escritório brasileiro: leitura dos autos no Cofre, conferência de cada citação contra a fonte, exportação em DOCX no modelo do escritório e assinatura pelo celular.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link prefetch={false} href={accessPath("criar")} className={inkPill}>
                Testar a Justisia por {TRIAL_DAYS} dias grátis
              </Link>
              <Link prefetch={false} href="/justisia-vs-claude" className={quietLink}>
                Ver Justisia vs. Claude
              </Link>
              <Link prefetch={false} href="/planos" className={quietLink}>
                Ver planos e preços
              </Link>
            </div>
          </div>
        </section>

        <LandingComparison showLinks={false} />

        <section
          aria-labelledby="sigilo-title"
          className="border-t border-[var(--jx-paper-line-strong)] px-[var(--jx-gutter)] pt-16"
        >
          <p className="jx-label text-muted-foreground">Governança e privacidade</p>
          <h2 id="sigilo-title" className="jx-display mt-3 text-[clamp(30px,4vw,60px)] text-[var(--jx-paper-ink)]">
            Sigilo, controle e governança do escritório
          </h2>
          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {securityPoints.map((item) => (
              <section key={item.title} className="border-t border-line pt-6">
                <p className="font-mono text-[12px] text-[var(--jx-sky-deep)] tabular-nums">{item.number}</p>
                <h3 className="mt-3 text-[20px] leading-snug font-medium tracking-[-0.015em]">{item.title}</h3>
                <p className="mt-2.5 text-[15.5px] leading-relaxed text-muted-foreground">{item.text}</p>
              </section>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="vs-faq-title"
          className="mt-20 border-t border-[var(--jx-paper-line-strong)] px-[var(--jx-gutter)] pt-16"
        >
          <p className="jx-label text-muted-foreground">Dúvidas comuns</p>
          <h2 id="vs-faq-title" className="jx-display mt-3 text-[clamp(30px,4vw,60px)] text-[var(--jx-paper-ink)]">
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
