import type { Metadata } from "next";
import Link from "next/link";
import { PublicPage } from "@/components/landing/public-frame";
import { BRAND_CANONICAL, BRAND_CONTACT_EMAIL, BRAND_SITE_URL, BRAND_TAGLINE } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Sobre a Signum",
  description: BRAND_CANONICAL,
  alternates: { canonical: `${BRAND_SITE_URL}sobre` },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: `${BRAND_SITE_URL}sobre`,
    siteName: "Signum",
    title: "Sobre a Signum",
    description: BRAND_CANONICAL,
  },
};

const points = [
  {
    title: "Conferência de citações",
    text: "Cada citação de uma minuta é comparada com a fonte. As que não batem, ou que não puderam ser conferidas, aparecem numa lista para revisão antes de a peça ser usada.",
  },
  {
    title: "O escritório num só lugar",
    text: "Casos, documentos, prazos, tarefas, clientes e honorários ficam reunidos por caso, com o Sig ao lado de todas as telas para ler, redigir e pesquisar.",
  },
  {
    title: "Confirmação antes de agir",
    text: "Enviar uma mensagem, apagar um arquivo ou falar com um tribunal só acontece depois que a pessoa confirma o que vai ser feito.",
  },
];

export default function Sobre() {
  return (
    <PublicPage>
      <main className="mx-auto w-full max-w-[820px] px-5 pt-14 sm:px-8 lg:pt-20">
        <p className="text-[14px] text-muted-foreground">{BRAND_TAGLINE}</p>
        <h1 className="mt-3 text-[40px] leading-[1.05] tracking-[-0.03em] text-balance sm:text-[52px]">Sobre a Signum</h1>
        <p className="mt-6 text-[18px] leading-relaxed text-pretty">{BRAND_CANONICAL}</p>
        <p className="mt-4 text-[16px] leading-relaxed text-pretty text-muted-foreground">
          O nome vem do latim <em>signum</em>: sinal, marca. É a marca que fica quando o trabalho está conferido — a peça sai pronta, e provada.
        </p>

        <div className="mt-14 grid gap-10 border-t border-line pt-10">
          {points.map((point) => (
            <section key={point.title}>
              <h2 className="text-[22px] leading-snug tracking-[-0.015em]">{point.title}</h2>
              <p className="mt-2 max-w-[62ch] text-[16px] leading-relaxed text-pretty text-muted-foreground">{point.text}</p>
            </section>
          ))}
        </div>

        <p className="mt-14 border-t border-line pt-10 text-[16px] leading-relaxed">
          Fale com a Signum em{" "}
          <a href={`mailto:${BRAND_CONTACT_EMAIL}`} className="underline underline-offset-4">
            {BRAND_CONTACT_EMAIL}
          </a>{" "}
          ou <Link href="/#acesso" className="underline underline-offset-4">crie sua conta</Link>.
        </p>
      </main>
    </PublicPage>
  );
}
