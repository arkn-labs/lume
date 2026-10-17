import type { Metadata } from "next";
import { parseMessageClaimToken } from "@/components/messaging/claim-token";
import { AccessCard } from "@/components/landing/access-card";
import { parseAccessMode } from "@/lib/access-paths";
import { getSession } from "@/lib/session";
import { turnstileSiteKey } from "@/lib/turnstile";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Calculator, ChevronDown, Layers, Mail, Scale, SquareCheck, Wallet } from "lucide-react";
import { BetaLabel } from "@/components/ads/beta-label";
import { ApprovalFigure, CaseFigure, DocumentFigure, ScatteredFigure } from "@/components/landing/landing-figures";
import { LandingPreview } from "@/components/landing/landing-preview";
import { LumeMark } from "@/components/lume-mark";
import { ThemeSwitch } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const title = "Lume | Software jurídico para advogados e escritórios";
const description = "Organize documentos por caso, prepare minutas com IA e acompanhe clientes, tarefas, prazos e honorários. Para advogados autônomos e pequenos escritórios.";
const siteUrl = "https://lume.software/";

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
    siteName: "Lume",
    title,
    description,
    images: [{ url: `${siteUrl}icons/icon-512.png`, width: 512, height: 512, alt: "Lume" }],
  },
  twitter: { card: "summary", title, description, images: [`${siteUrl}icons/icon-512.png`] },
};

/** An invitation or a message claim carries a token in the address; no referrer may take it along. */
export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const { invite, messageClaim } = await searchParams;
  return invite || messageClaim ? { ...metadata, referrer: "no-referrer" } : metadata;
}

/** The access card's starting state, from the address and the session. */
async function access(searchParams: SearchParams) {
  const params = await searchParams;
  const invite = typeof params.invite === "string" && /^[A-Za-z0-9_-]{43}$/.test(params.invite) ? params.invite : undefined;
  return { initialMode: parseAccessMode(params.acesso), invite, messageClaim: parseMessageClaimToken(params.messageClaim), signedIn: Boolean(await getSession()), challengeKey: turnstileSiteKey() };
}

const formats = ["Word (DOCX)", "PDF escaneado", "PJe", "Gmail", "Google Drive", "WhatsApp"];

const steps = [
  { title: "Peça no painel", text: "O painel do Lume fica ao lado de todas as telas. Com um caso ou um documento aberto, o Lume já sabe de onde partir.", where: ["Painel do Lume", "Caso aberto", "Documento aberto"] },
  { title: "Acompanhe cada passo", text: "O plano do Lume mostra o que ele já fez e o que está fazendo. O documento que ele escreve abre numa aba, com os trechos alterados marcados.", where: ["Plano do Lume", "Abas", "Trechos marcados"] },
  { title: "Confirme antes", text: "Antes de enviar uma mensagem, apagar um arquivo, sobrescrever um rascunho ou falar com um tribunal, o Lume mostra o que vai fazer e espera você.", where: ["Envios", "Exclusões", "Tribunais"] },
];

const modules = [
  { name: "Cofre", Icon: Layers, text: "Cada caso reúne documentos, páginas, tarefas, honorários e as pessoas que trabalham nele. O Lume lê os arquivos inteiros, inclusive PDFs escaneados." },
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

const questions = [
  { q: "Para quem é o Lume?", a: "Para advogados autônomos e pequenos escritórios que querem reunir documentos, prazos, tarefas e honorários de cada caso num só lugar e preparar minutas com IA." },
  { q: "O Lume envia ou apaga algo sem a minha confirmação?", a: "Não. Antes de enviar uma mensagem, apagar um arquivo, sobrescrever um rascunho ou falar com um tribunal, o Lume mostra o que vai fazer e só segue depois que você confirma." },
  { q: "Como o Lume trata as citações das minutas?", a: "O Lume compara cada citação com a fonte. As que não batem, ou que não puderam ser conferidas, aparecem numa lista para você revisar antes de usar a peça." },
  { q: "Outros escritórios veem os meus casos?", a: "Não. Cada escritório acessa apenas os próprios casos e documentos." },
  { q: "A minuta sai no formato do meu escritório?", a: "Sim. Envie o modelo do Word do escritório e a peça sai em DOCX com a fonte, as margens e o espaçamento dele." },
  { q: "Meus clientes podem acompanhar o caso?", a: "Sim. Pelo Portal do cliente, você compartilha com o cliente o que escolher de cada caso." },
  { q: "Funciona no celular?", a: "Sim. O Lume funciona no navegador do celular, pode ser instalado na tela inicial e avisa sobre prazos e tarefas." },
];

const website = { "@context": "https://schema.org", "@type": "WebSite", name: "Lume", url: siteUrl, inLanguage: "pt-BR" };
const faq = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  inLanguage: "pt-BR",
  mainEntity: questions.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
};

const quietLink = "rounded-md px-3 text-[15px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** A full-width band whose content sits between the page's two vertical guide lines. */
function Band({ id, labelledBy, dark, className, children }: { id?: string; labelledBy?: string; dark?: boolean; className?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={cn("scroll-mt-16 border-t border-line md:px-8", dark && "dark bg-background text-foreground")}>
      <div className={cn("mx-auto max-w-6xl border-line px-5 md:border-x md:px-12", className)}>{children}</div>
    </section>
  );
}

function Heading({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return <h2 id={id} className={cn("text-[36px] leading-[1.08] font-normal tracking-[-0.03em] text-balance md:text-[52px]", className)}>{children}</h2>;
}

/** The one accent in a heading: Lora italic in the brand ink. */
function Accent({ children }: { children: ReactNode }) {
  return <em className="text-brand-ink italic">{children}</em>;
}

function Actions({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-center gap-3", className)}>
      <Button asChild className="h-11 px-5 text-[15px]"><Link prefetch={false} href="#acesso" data-access="criar">Criar conta</Link></Button>
      <Button asChild variant="outline" className="h-11 px-5 text-[15px]"><Link prefetch={false} href="#acesso" data-access="entrar">Entrar</Link></Button>
    </div>
  );
}

export default async function Landing({ searchParams }: { searchParams: SearchParams }) {
  const card = await access(searchParams);
  return (
    <div className="type-lora min-h-dvh bg-canvas text-foreground">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, "\\u003c") }} />
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:border focus:bg-background focus:px-3 focus:py-2">Ir para o conteúdo</a>

      <header className="sticky top-0 z-30 border-b border-line bg-canvas pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-5 md:px-8">
          <Link prefetch={false} href="/" aria-label="Lume, início" className="-ml-2 inline-flex min-h-11 items-center gap-2.5 rounded-md px-2 text-[22px] tracking-[-0.02em] transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <LumeMark width={22} height={22} aria-hidden="true" /><span className="max-sm:sr-only">Lume</span>
          </Link>
          <nav aria-label="Seções" className="ml-6 hidden items-center lg:flex">
            {[["#como-funciona", "Como funciona"], ["#modulos", "Módulos"], ["#perguntas", "Perguntas"]].map(([href, label]) => (
              <a key={href} href={href} className={cn("inline-flex h-9 items-center", quietLink)}>{label}</a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <Link prefetch={false} href="/client" className={cn("hidden h-9 items-center md:inline-flex", quietLink)}>Portal do cliente</Link>
            <ThemeSwitch />
            <Button asChild variant="ghost" className="h-11 px-3 text-[15px] md:h-9"><Link prefetch={false} href="#acesso" data-access="entrar">Entrar</Link></Button>
            <Button asChild className="h-11 px-3.5 text-[15px] md:h-9"><Link prefetch={false} href="#acesso" data-access="criar">Criar conta</Link></Button>
          </div>
        </div>
      </header>

      <main id="conteudo">
        <section id="acesso" aria-labelledby="hero-title" className="scroll-mt-16 md:px-8">
          <div className="mx-auto max-w-6xl border-line px-5 pt-16 pb-16 md:border-x md:px-12 md:pt-24 md:pb-20">
            <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
              <p className="text-[15px] text-muted-foreground">Para advogados autônomos e pequenos escritórios</p>
              <h1 id="hero-title" className="mt-4 text-[44px] leading-[1.04] font-normal tracking-[-0.035em] text-balance sm:text-[60px] md:text-[80px]">Peça ao Lume. Ele lê o caso e <Accent>prepara a minuta.</Accent></h1>
              <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-muted-foreground text-balance md:text-[19px]">Documentos, prazos, tarefas e honorários de cada caso num só lugar. Minutas com a fonte de cada citação, e nada sai do escritório sem você.</p>
              <AccessCard anchor="acesso" {...card} className="mt-9" />
            </div>
            <LandingPreview className="mt-14 md:mt-20" />
          </div>
        </section>

        <section aria-labelledby="formatos-title" className="border-t border-line md:px-8">
          <div className="mx-auto max-w-6xl border-line md:border-x">
            <h2 id="formatos-title" className="px-5 pt-6 text-center text-[14px] text-muted-foreground md:px-12">Trabalha com o que o escritório já usa</h2>
            <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
              {formats.map((format) => (
                <li key={format} className="flex h-20 items-center justify-center px-3 text-center text-[19px] tracking-[-0.02em] text-foreground/75 md:h-24 md:text-[21px]">{format}</li>
              ))}
            </ul>
          </div>
        </section>

        <Band labelledBy="sobre-title" className="py-14 md:py-20">
          <div className="dark grid items-center gap-10 overflow-hidden rounded-3xl bg-background px-7 py-10 text-foreground md:grid-cols-[minmax(0,1fr)_minmax(0,380px)] md:px-14 md:py-14">
            <h2 id="sobre-title" className="text-[26px] leading-[1.2] font-normal tracking-[-0.025em] text-balance md:text-[34px]"><span className="text-brand-ink">O Lume</span> é o software jurídico com IA que lê os documentos do caso, prepara minutas no modelo do escritório e pede sua confirmação antes de agir.</h2>
            <ApprovalFigure className="justify-self-center md:justify-self-end" />
          </div>
        </Band>

        <Band id="como-funciona" labelledBy="como-funciona-title" className="py-20 md:py-28">
          <p className="text-[15px] text-muted-foreground">Como funciona</p>
          <Heading id="como-funciona-title" className="mt-3 max-w-3xl">Você pede, acompanha e decide</Heading>
          <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-muted-foreground">O Lume trabalha nos casos do escritório. O que ele faz aparece na tela, e o que sai do escritório passa por você.</p>
          <ol className="mt-12 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ title, text, where }, index) => (
              <li key={title} className="flex flex-col overflow-hidden rounded-2xl border bg-card">
                <div className="flex flex-1 flex-col gap-3 p-6">
                  <span className="font-mono text-[13px] text-muted-foreground tabular-nums" aria-hidden="true">0{index + 1}</span>
                  <h3 className="text-[24px] leading-tight font-normal tracking-[-0.02em]">{title}</h3>
                  <p className="text-[16px] leading-relaxed text-muted-foreground">{text}</p>
                </div>
                <div className="border-t px-6 py-5">
                  <p className="text-[13px] text-muted-foreground">Onde aparece</p>
                  <ul className="mt-2.5 flex flex-wrap gap-1.5">
                    {where.map((place) => <li key={place} className="rounded-md bg-muted px-2 py-1 text-[13px] leading-none">{place}</li>)}
                  </ul>
                </div>
              </li>
            ))}
            <li className="dark flex flex-col justify-between gap-8 rounded-2xl bg-background p-6 text-foreground">
              <div className="flex flex-col gap-3">
                <LumeMark width={28} height={28} aria-hidden="true" />
                <h3 className="text-[24px] leading-tight font-normal tracking-[-0.02em]">Comece pelo primeiro caso</h3>
                <p className="text-[16px] leading-relaxed text-muted-foreground">Crie a conta, abra um caso e envie os documentos. Depois peça a primeira minuta.</p>
              </div>
              <Button asChild className="h-11 justify-between px-4 text-[15px]"><Link prefetch={false} href="#acesso" data-access="criar">Criar conta<ArrowRight aria-hidden="true" /></Link></Button>
            </li>
          </ol>
        </Band>

        <Band dark labelledBy="diferenca-title" className="py-20 md:py-28">
          <Heading id="diferenca-title" className="text-center">O caso inteiro num só lugar</Heading>
          <div className="mt-12 grid gap-3 md:grid-cols-2">
            {[
              { name: "O jeito de sempre", Figure: ScatteredFigure, text: "Documentos em pastas e e-mails, prazos numa planilha e honorários em outra. A minuta começa do zero, e cada citação é conferida à mão." },
              { name: "Com o Lume", Figure: CaseFigure, text: "Cada caso reúne documentos, tarefas, prazos e honorários. O Lume lê os arquivos inteiros, escreve a minuta no modelo do escritório e marca as citações que não batem com a fonte." },
            ].map(({ name, Figure, text }) => (
              <article key={name} className="flex flex-col overflow-hidden rounded-2xl border bg-card">
                <div className="h-60 border-b bg-pane"><Figure /></div>
                <div className="flex flex-col gap-2 p-6 md:p-7">
                  <h3 className="text-[22px] leading-tight font-normal tracking-[-0.02em]">{name}</h3>
                  <p className="text-[16px] leading-relaxed text-muted-foreground">{text}</p>
                </div>
              </article>
            ))}
          </div>
        </Band>

        <Band id="entregas" labelledBy="entregas-title" className="px-0 md:px-0">
          <div className="px-5 pt-20 pb-12 md:px-12 md:pt-28">
            <Heading id="entregas-title" className="max-w-3xl">O que sai do Lume, <Accent>pronto para o processo</Accent></Heading>
          </div>
          <div className="grid border-t border-line md:grid-cols-2">
            <div className="mx-5 overflow-hidden rounded-2xl bg-panel md:mx-0 md:rounded-none md:border-r md:border-line"><DocumentFigure /></div>
            <div className="flex flex-col px-5 py-10 md:px-12 md:py-12">
              <dl className="flex flex-col gap-7">
                {deliverables.map(({ title, text }) => (
                  <div key={title} className="flex flex-col gap-1.5">
                    <dt className="text-[19px] leading-snug tracking-[-0.015em]">{title}</dt>
                    <dd className="text-[16px] leading-relaxed text-muted-foreground">{text}</dd>
                  </div>
                ))}
              </dl>
              <Button asChild className="mt-10 h-11 self-start px-5 text-[15px]"><Link prefetch={false} href="#acesso" data-access="criar">Criar conta<ArrowRight aria-hidden="true" /></Link></Button>
            </div>
          </div>
        </Band>

        <Band id="modulos" labelledBy="modulos-title" className="py-20 md:py-28">
          <p className="text-[15px] text-muted-foreground">Módulos</p>
          <Heading id="modulos-title" className="mt-3 max-w-3xl">Tudo parte do caso</Heading>
          <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-muted-foreground">Os módulos usam os mesmos casos. Um prazo do Escritório aparece no caso, e o Lume lê os documentos que você guardou nele.</p>
          <ul className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {modules.map(({ name, Icon, text, beta }) => (
              <li key={name} className="flex flex-col gap-3 rounded-2xl border bg-card p-6">
                <span className="flex size-10 items-center justify-center rounded-lg bg-muted"><Icon className="size-5" aria-hidden="true" /></span>
                <h3 className="mt-2 flex items-center gap-2 text-[21px] leading-tight font-normal tracking-[-0.02em]">{name}{beta && <BetaLabel />}</h3>
                <p className="text-[16px] leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </Band>

        <Band id="perguntas" labelledBy="perguntas-title" className="py-20 md:py-28">
          <Heading id="perguntas-title" className="text-center">Perguntas frequentes</Heading>
          <div className="mx-auto mt-12 max-w-3xl overflow-hidden rounded-2xl border bg-card">
            <div className="px-5 md:px-7">
              {questions.map(({ q, a }) => (
                <details key={q} className="group border-b last:border-b-0">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[17px] leading-snug tracking-[-0.01em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                    {q}
                    <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                  </summary>
                  <p className="pb-5 text-[16px] leading-relaxed text-muted-foreground">{a}</p>
                </details>
              ))}
            </div>
            <p className="border-t bg-pane px-5 py-4 text-center text-[15px] text-muted-foreground md:px-7">Já tem conta? <Link prefetch={false} href="#acesso" data-access="entrar" className="rounded-sm text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">Entrar</Link></p>
          </div>
        </Band>

        <Band dark labelledBy="comecar-title" className="py-20 md:py-28">
          <div className="flex flex-col items-center text-center">
            <LumeMark width={40} height={40} aria-hidden="true" />
            <h2 id="comecar-title" className="mt-6 max-w-3xl text-[36px] leading-[1.08] font-normal tracking-[-0.03em] text-balance md:text-[56px]">O escritório organizado por caso. <span className="text-muted-foreground">Você decide o que sai dele.</span></h2>
            <Actions className="mt-10" />
          </div>
        </Band>
      </main>

      <footer className="border-t border-line pb-[env(safe-area-inset-bottom)]">
        <div className="md:px-8"><div className="mx-auto grid max-w-6xl border-line sm:grid-cols-2 md:border-x lg:grid-cols-4">
          <div className="flex flex-col gap-4 px-5 py-10 md:px-8">
            <p className="inline-flex items-center gap-2.5 text-[20px] tracking-[-0.02em]"><LumeMark width={20} height={20} aria-hidden="true" />Lume</p>
            <p className="text-[15px] leading-relaxed text-muted-foreground">Software jurídico para advogados autônomos e pequenos escritórios.</p>
          </div>
          {[
            { label: "Produto", links: [["#como-funciona", "Como funciona"], ["#modulos", "Módulos"], ["#perguntas", "Perguntas"]] },
            { label: "Conta", links: [["#acesso", "Criar conta"], ["#acesso", "Entrar"], ["/client", "Portal do cliente"]] },
            { label: "Legal", links: [["/termos-de-uso", "Termos de uso"], ["/politica-privacidade", "Privacidade"]] },
          ].map(({ label, links }) => (
            <nav key={label} aria-label={label} className="flex flex-col border-t border-line px-5 py-10 sm:border-l md:px-8 lg:border-t-0">
              <p className="text-[13px] text-muted-foreground">{label}</p>
              <ul className="-mx-3 mt-3 flex flex-col">
                {links.map(([href, text]) => (
                  <li key={text}>{href.startsWith("#") ? <a href={href} className={cn("inline-flex h-11 items-center md:h-9", quietLink)}>{text}</a> : <Link prefetch={false} href={href} className={cn("inline-flex h-11 items-center md:h-9", quietLink)}>{text}</Link>}</li>
                ))}
              </ul>
            </nav>
          ))}
        </div></div>
        <div className="border-t border-line md:px-8">
          <p className="mx-auto max-w-6xl border-line px-5 py-6 text-[14px] text-muted-foreground md:border-x md:px-8">© 2026 Lume</p>
        </div>
      </footer>
    </div>
  );
}
