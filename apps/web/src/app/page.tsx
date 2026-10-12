import type { Metadata } from "next";
import Link from "next/link";
import { Calculator, Layers, Mail, Scale, SquareCheck, Wallet } from "lucide-react";
import { BetaLabel } from "@/components/ads/beta-label";
import { LandingPreview } from "@/components/landing/landing-preview";
import { LumeMark } from "@/components/lume-mark";
import { ThemeSwitch } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const title = "Lume | Software jurídico para advogados e escritórios";
const description = "Organize documentos por caso, prepare minutas com IA e acompanhe clientes, tarefas, prazos e honorários. Para advogados autônomos e pequenos escritórios.";
const siteUrl = "https://lume.software/";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: siteUrl },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: siteUrl,
    siteName: "Lume",
    title,
    description,
    images: [{ url: `${siteUrl}icons/icon-512.png`, width: 512, height: 512, alt: "Lume" }],
  },
  twitter: { card: "summary", title, description, images: [`${siteUrl}icons/icon-512.png`] },
};

const website = { "@context": "https://schema.org", "@type": "WebSite", name: "Lume", url: siteUrl, inLanguage: "pt-BR" };

const steps = [
  { title: "Peça no painel", text: "O painel do Lume fica ao lado de todas as telas. Com um caso ou um documento aberto, o Lume já sabe de onde partir." },
  { title: "Acompanhe cada passo", text: "O plano do Lume mostra o que ele já fez e o que está fazendo. O documento que ele escreve abre numa aba, com os trechos alterados marcados." },
  { title: "Confirme antes", text: "Antes de enviar uma mensagem, apagar um arquivo, sobrescrever um rascunho ou falar com um tribunal, o Lume mostra o que vai fazer e espera você." },
];

const modules = [
  { name: "Casos", Icon: Layers, text: "Cada caso reúne documentos, páginas, tarefas, honorários e as pessoas que trabalham nele. O Lume lê os arquivos inteiros, inclusive PDFs escaneados." },
  { name: "Pesquisa", Icon: Scale, text: "Pesquise jurisprudência na web com busca rápida ou profunda. Salve a decisão no caso com o link da fonte ou comece uma peça a partir dela." },
  { name: "Escritório", Icon: SquareCheck, text: "Clientes, tarefas, reuniões e os prazos que você cadastra ficam num só calendário, com aviso no celular." },
  { name: "Honorários", Icon: Wallet, text: "Divida o honorário em parcelas e registre cada recebimento, inclusive os parciais. O saldo a receber muda a cada registro." },
  { name: "Cálculos", Icon: Calculator, beta: true, text: "Faça cálculos jurídicos e confira a memória de cálculo em uma tabela." },
  { name: "E-mails e mensagens", Icon: Mail, text: "Conecte o Gmail e leia os e-mails do escritório no Lume. Ele resume as mensagens e sugere respostas, e nada é enviado sem você." },
];

const deliverables = [
  { title: "DOCX no seu modelo", text: "A peça sai com a fonte, as margens e o espaçamento do modelo do Word do escritório." },
  { title: "Anexos para o PJe", text: "O Lume divide o PDF escaneado e nomeia cada anexo no padrão do processo eletrônico." },
  { title: "Citações conferidas", text: "O Lume compara cada citação com a fonte. As que não batem aparecem para você revisar." },
  { title: "Cada escritório no seu espaço", text: "Um escritório acessa apenas os próprios casos e documentos." },
];

const quietLink = "rounded-md px-3 text-[15px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function SectionHeading({ id, eyebrow, title, text }: { id: string; eyebrow: string; title: string; text?: string }) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
      <p className="text-[15px] text-muted-foreground">{eyebrow}</p>
      <h2 id={id} className="mt-3 text-[36px] leading-[1.1] font-normal tracking-[-0.025em] text-balance md:text-[48px]">{title}</h2>
      {text && <p className="mt-4 text-[17px] leading-relaxed text-muted-foreground text-balance">{text}</p>}
    </div>
  );
}

function Actions({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-center gap-3", className)}>
      <Button asChild className="h-11 px-5 text-[15px]"><Link prefetch={false} href="/sign-up">Criar conta</Link></Button>
      <Button asChild variant="outline" className="h-11 px-5 text-[15px]"><Link prefetch={false} href="/sign-in">Entrar</Link></Button>
    </div>
  );
}

export default function Landing() {
  return (
    <div className="type-lora min-h-dvh bg-background text-foreground">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website).replace(/</g, "\\u003c") }} />
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:border focus:bg-background focus:px-3 focus:py-2">Ir para o conteúdo</a>

      <header className="sticky top-0 z-30 border-b bg-background pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-5 md:px-8">
          <Link prefetch={false} href="/" aria-label="Lume, início" className="-ml-2 inline-flex min-h-11 items-center gap-2.5 rounded-md px-2 text-[22px] tracking-[-0.02em] transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <LumeMark width={22} height={22} aria-hidden="true" /><span className="max-sm:sr-only">Lume</span>
          </Link>
          <nav aria-label="Seções" className="ml-6 hidden items-center lg:flex">
            {[["#como-funciona", "Como funciona"], ["#modulos", "Módulos"]].map(([href, label]) => (
              <a key={href} href={href} className={cn("inline-flex h-9 items-center", quietLink)}>{label}</a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <Link prefetch={false} href="/client" className={cn("hidden h-9 items-center md:inline-flex", quietLink)}>Portal do cliente</Link>
            <ThemeSwitch />
            <Button asChild variant="ghost" className="h-11 px-3 text-[15px] md:h-9"><Link prefetch={false} href="/sign-in">Entrar</Link></Button>
            <Button asChild className="h-11 px-3.5 text-[15px] md:h-9"><Link prefetch={false} href="/sign-up">Criar conta</Link></Button>
          </div>
        </div>
      </header>

      <main id="conteudo">
        <section aria-labelledby="hero-title" className="px-5 pt-16 pb-20 md:px-8 md:pt-24 md:pb-28">
          <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
            <p className="text-[15px] text-muted-foreground">Para advogados autônomos e pequenos escritórios</p>
            <h1 id="hero-title" className="mt-4 text-[44px] leading-[1.04] font-normal tracking-[-0.03em] text-balance sm:text-[60px] md:text-[76px]">Peça ao Lume. Ele lê o caso e prepara a minuta.</h1>
            <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-muted-foreground text-balance md:text-[19px]">O Lume guarda os documentos de cada caso, organiza tarefas, prazos e honorários e escreve rascunhos com a fonte de cada citação. Antes de enviar ou apagar algo, ele pede sua confirmação.</p>
            <Actions className="mt-9" />
          </div>
          <LandingPreview className="mx-auto mt-16 max-w-6xl md:mt-20" />
        </section>

        <section id="como-funciona" aria-labelledby="como-funciona-title" className="scroll-mt-20 border-t px-5 py-20 md:px-8 md:py-28">
          <SectionHeading id="como-funciona-title" eyebrow="Como funciona" title="Você pede, acompanha e decide" text="O Lume trabalha nos casos do escritório. O que ele faz aparece na tela, e o que sai do escritório passa por você." />
          <ol className="mx-auto mt-14 grid max-w-6xl gap-3 md:grid-cols-3">
            {steps.map(({ title, text }, index) => (
              <li key={title} className="flex flex-col gap-3 rounded-xl border bg-card p-6 md:p-7">
                <span className="text-[15px] text-muted-foreground tabular-nums" aria-hidden="true">{index + 1}</span>
                <h3 className="text-[22px] leading-tight font-normal tracking-[-0.02em]">{title}</h3>
                <p className="text-[16px] leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="modulos" aria-labelledby="modulos-title" className="scroll-mt-20 border-t bg-canvas px-5 py-20 md:px-8 md:py-28">
          <SectionHeading id="modulos-title" eyebrow="Módulos" title="Tudo parte do caso" text="Os módulos usam os mesmos casos. Um prazo do Escritório aparece no caso, e o Lume lê os documentos que você guardou nele." />
          <ul className="mx-auto mt-14 grid max-w-6xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {modules.map(({ name, Icon, text, beta }) => (
              <li key={name} className="flex flex-col gap-3 rounded-xl border bg-card p-6">
                <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
                <h3 className="flex items-center gap-2 text-[20px] leading-tight font-normal tracking-[-0.02em]">{name}{beta && <BetaLabel />}</h3>
                <p className="text-[16px] leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="entregas" aria-labelledby="entregas-title" className="scroll-mt-20 border-t px-5 py-20 md:px-8 md:py-28">
          <SectionHeading id="entregas-title" eyebrow="Pronto para o processo" title="O que sai do Lume" />
          <dl className="mx-auto mt-14 grid max-w-6xl gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {deliverables.map(({ title, text }) => (
              <div key={title} className="flex flex-col gap-2 border-t pt-5">
                <dt className="text-[19px] leading-snug tracking-[-0.015em]">{title}</dt>
                <dd className="text-[16px] leading-relaxed text-muted-foreground">{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="comecar" aria-labelledby="comecar-title" className="scroll-mt-20 px-5 pb-20 md:px-8 md:pb-28">
          <div className="mx-auto flex max-w-6xl flex-col items-center rounded-3xl border bg-canvas px-6 py-16 text-center md:py-24">
            <LumeMark width={40} height={40} aria-hidden="true" />
            <h2 id="comecar-title" className="mt-6 text-[36px] leading-[1.1] font-normal tracking-[-0.025em] text-balance md:text-[52px]">Comece pelo primeiro caso</h2>
            <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-muted-foreground text-balance">Crie a conta, abra um caso e envie os documentos. Depois que o Lume ler os arquivos, peça a primeira minuta.</p>
            <Actions className="mt-9" />
          </div>
        </section>
      </main>

      <footer className="border-t px-5 pt-10 pb-[calc(2.5rem+env(safe-area-inset-bottom))] md:px-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <p className="inline-flex items-center gap-2.5 text-[20px] tracking-[-0.02em]"><LumeMark width={20} height={20} aria-hidden="true" />Lume</p>
          <nav aria-label="Rodapé" className="-mx-3 flex flex-wrap items-center">
            {[["/termos-de-uso", "Termos de uso"], ["/politica-privacidade", "Privacidade"], ["/client", "Portal do cliente"], ["/sign-in", "Entrar"], ["/sign-up", "Criar conta"]].map(([href, label]) => (
              <Link key={href} prefetch={false} href={href} className={cn("inline-flex h-11 items-center", quietLink)}>{label}</Link>
            ))}
          </nav>
          <p className="text-[14px] text-muted-foreground">© 2026 Lume</p>
        </div>
      </footer>
    </div>
  );
}
