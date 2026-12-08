import type { Metadata } from "next";
import Link from "next/link";
import { inkPill, PublicPage, quietLink } from "@/components/landing/public-frame";
import { accessPath } from "@/lib/access-paths";
import { BRAND_CANONICAL, BRAND_CONTACT_EMAIL, BRAND_SITE_URL, BRAND_TAGLINE } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Sobre a Justisia",
  description: BRAND_CANONICAL,
  alternates: { canonical: `${BRAND_SITE_URL}sobre` },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: `${BRAND_SITE_URL}sobre`,
    siteName: "Justisia",
    title: "Sobre a Justisia",
    description: BRAND_CANONICAL,
  },
};

const points = [
  {
    number: "01",
    title: "Conferência de citações",
    text: "Cada citação de uma minuta é comparada com a fonte. As que não batem, ou que não puderam ser conferidas, aparecem numa lista para revisão antes de a peça ser usada.",
  },
  {
    number: "02",
    title: "O escritório num só lugar",
    text: "Casos, documentos, prazos, tarefas, clientes e honorários ficam reunidos por caso, com a Justisia ao lado de todas as telas para ler, redigir e pesquisar.",
  },
  {
    number: "03",
    title: "Confirmação antes de agir",
    text: "Enviar uma mensagem, apagar um arquivo ou falar com um tribunal só acontece depois que a pessoa confirma o que vai ser feito.",
  },
];

export default function Sobre() {
  return (
    <PublicPage>
      <main className="px-[var(--jx-gutter)] pt-14 pb-24 lg:pt-20 lg:pb-32">
        <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-6 lg:gap-x-[var(--jx-gutter)]">
          <div className="lg:col-span-3">
            <p className="jx-label text-[var(--jx-sky-deep)]">{BRAND_TAGLINE}</p>
            <h1 className="jx-display mt-4 text-[clamp(40px,5.6vw,88px)] text-[var(--jx-paper-ink)]">
              Sobre a Justisia
            </h1>
            <p className="mt-7 max-w-[54ch] text-[18px] leading-relaxed text-pretty text-foreground">
              {BRAND_CANONICAL}
            </p>
            <p className="mt-4 max-w-[54ch] font-serif text-[20px] leading-relaxed text-pretty text-muted-foreground italic">
              O nome nasce do rigor no trabalho jurídico: cada peça sai revisada, fundamentada e conferida na fonte.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link prefetch={false} href={accessPath("criar")} className={inkPill}>
                Criar conta grátis
              </Link>
              <Link prefetch={false} href="/planos" className={quietLink}>
                Ver planos e preços
              </Link>
            </div>
          </div>

          <figure className="jx-crop relative aspect-[4/3] overflow-hidden border border-[var(--jx-paper-line-strong)] lg:col-span-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- atelier oil painting */}
            <img
              src="/landing/biblioteca-1280.webp"
              srcSet="/landing/biblioteca-1280.webp 1280w, /landing/biblioteca-2560.webp 2560w"
              sizes="(min-width: 1024px) 48vw, 100vw"
              alt="Pintura a óleo de uma antiga biblioteca jurídica pela manhã, com estantes de livros encadernados e um livro aberto sobre a mesa"
              loading="eager"
              decoding="async"
              className="size-full object-cover object-[30%_50%]"
            />
          </figure>
        </div>

        <div className="mt-20 grid gap-8 border-t border-[var(--jx-paper-line-strong)] pt-14 md:grid-cols-3">
          {points.map((point) => (
            <section key={point.title} className="border-t border-line pt-6 md:border-t-0 md:pt-0">
              <p className="font-mono text-[12px] text-[var(--jx-sky-deep)] tabular-nums">{point.number}</p>
              <h2 className="mt-3 text-[22px] leading-snug font-medium tracking-[-0.02em]">{point.title}</h2>
              <p className="mt-3 text-[15.5px] leading-relaxed text-pretty text-muted-foreground">{point.text}</p>
            </section>
          ))}
        </div>

        <div className="mt-20 border-t border-line pt-10 text-[16px] leading-relaxed text-muted-foreground">
          Fale com a Justisia em{" "}
          <a href={`mailto:${BRAND_CONTACT_EMAIL}`} className="text-foreground underline decoration-[var(--jx-paper-line-strong)] underline-offset-4 hover:decoration-foreground">
            {BRAND_CONTACT_EMAIL}
          </a>{" "}
          ou{" "}
          <Link prefetch={false} href={accessPath("criar")} className="text-foreground underline decoration-[var(--jx-paper-line-strong)] underline-offset-4 hover:decoration-foreground">
            crie sua conta
          </Link>
          .
        </div>
      </main>
    </PublicPage>
  );
}
