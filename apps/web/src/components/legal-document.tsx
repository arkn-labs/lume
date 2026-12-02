import Link from "next/link";
import type { ReactNode } from "react";
import { PublicPage } from "@/components/landing/public-frame";
import { LEGAL_UPDATED_AT, LEGAL_UPDATED_LABEL, LEGAL_VERSION } from "@/lib/legal-version";

export type LegalSection = {
  id: string;
  title: string;
  paragraphs: ReactNode[];
};

export const legalCompany = "LUME LABS INOVA SIMPLES (I.S.)";
export const legalCnpj = "69.455.979/0001-99";
export const legalAddress = "Rua Padre Inglês, nº 367, Apto 502 A, Boa Vista, Recife/PE, CEP 50.050-230, Brasil";
export const legalContact = <a href="mailto:contato@justisia.com.br">contato@justisia.com.br</a>;

export function LegalDocument({ title, introduction, sections }: {
  title: string;
  introduction: string;
  sections: LegalSection[];
}) {
  return (
    <PublicPage className="print:bg-white print:text-black print:[&_*]:text-black">
      <a href="#documento" className="sr-only focus:not-sr-only focus:block focus:p-4">Ir para o documento</a>
      <main id="documento" tabIndex={-1} className="mx-auto max-w-[1240px] px-5 outline-none sm:px-8">
        <div id="inicio" className="border-b border-line pt-14 pb-12 md:pt-20 md:pb-16">
          <p className="mb-5 text-[13px] text-muted-foreground">Documentos legais · Versão {LEGAL_VERSION}</p>
          <h1 className="max-w-4xl text-[40px] leading-[1.05] font-normal tracking-[-0.03em] text-balance sm:text-[52px] lg:text-[64px]">{title}</h1>
          <p className="mt-6 max-w-[62ch] text-[17px] leading-relaxed text-pretty text-muted-foreground">{introduction}</p>
          <p className="mt-6 text-sm text-muted-foreground">Última atualização: <time dateTime={LEGAL_UPDATED_AT}>{LEGAL_UPDATED_LABEL}</time></p>
        </div>
        <div className="grid lg:grid-cols-[280px_minmax(0,1fr)] print:block">
          <nav aria-label="Índice do documento" className="border-b border-line py-8 lg:border-r lg:border-b-0 lg:pr-10 print:hidden">
            <p className="mb-4 text-[13px] text-muted-foreground">Nesta página</p>
            <ol className="space-y-1">
              {sections.map((section, index) => <li key={section.id}><a href={`#${section.id}`} className="flex min-h-11 items-center gap-3 rounded-full py-2 text-[15px] text-muted-foreground transition-colors duration-150 ease-(--ease) hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"><span className="tabular-nums text-subtle-foreground">{String(index + 1).padStart(2, "0")}</span>{section.title}</a></li>)}
            </ol>
          </nav>
          <article className="min-w-0 lg:pl-12 [&_a]:underline [&_a]:decoration-foreground/30 [&_a]:underline-offset-4 [&_a:hover]:decoration-current [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-ring">
            {sections.map((section, index) => (
              <section key={section.id} id={section.id} aria-labelledby={`${section.id}-titulo`} className="scroll-mt-24 border-b border-line py-9 last:border-b-0 print:py-4">
                <h2 id={`${section.id}-titulo`} className="mb-5 text-[24px] leading-tight tracking-[-0.02em] text-balance print:break-after-avoid">{index + 1}. {section.title}</h2>
                <div className="max-w-[68ch] space-y-4 text-[16px] leading-relaxed text-pretty [overflow-wrap:anywhere]">{section.paragraphs.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}</div>
              </section>
            ))}
          </article>
        </div>
        <div className="mt-16 flex flex-col justify-between gap-6 border-t border-line pt-8 text-sm md:flex-row [&_a]:underline [&_a]:underline-offset-4">
          <div className="max-w-xl space-y-2"><p>{legalCompany}</p><p>CNPJ {legalCnpj}</p><p className="text-muted-foreground">{legalAddress}</p><p>{legalContact}</p></div>
          <nav aria-label="Documentos legais" className="flex flex-col items-start gap-4 print:hidden"><Link href="/termos-de-uso">Termos e condições de uso</Link><Link href="/politica-privacidade">Política de privacidade</Link><a href="#inicio">Voltar ao início</a></nav>
        </div>
      </main>
    </PublicPage>
  );
}
