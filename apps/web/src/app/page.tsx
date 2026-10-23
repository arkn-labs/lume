import type { Metadata, Viewport } from "next";
import type { ComponentType } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { AccessCard } from "@/components/landing/access-card";
import { sans } from "@/components/landing/fonts";
import { ApprovalMedia, ConversationMedia, ModulesMedia, SuggestionsMedia } from "@/components/landing/landing-media";
import { LandingHeader, LandingMotion } from "@/components/landing/landing-motion";
import { LandingPreview } from "@/components/landing/landing-preview";
import { TaskCarousel } from "@/components/landing/task-carousel";
import { LumeMark } from "@/components/lume-mark";
import { parseMessageClaimToken } from "@/components/messaging/claim-token";
import { InstallApp } from "@/components/pwa-provider";
import { getSession } from "@/lib/session";
import { turnstileSiteKey } from "@/lib/turnstile";
import { cn } from "@/lib/utils";

const title = "Lume | Software jurídico para advogados e escritórios";
const description = "Organize documentos por caso, prepare minutas com IA e acompanhe clientes, tarefas, prazos e honorários. Para advogados autônomos e pequenos escritórios.";
const siteUrl = "https://lume.software/";

/** The browser's bar takes the sky at the top of the hero. */
export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#0D5093" };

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

/** What the access card needs from the address and the session. */
async function access(searchParams: SearchParams) {
  const params = await searchParams;
  const invite = typeof params.invite === "string" && /^[A-Za-z0-9_-]{43}$/.test(params.invite) ? params.invite : undefined;
  return { invite, messageClaim: parseMessageClaimToken(params.messageClaim), signedIn: Boolean(await getSession()), challengeKey: turnstileSiteKey() };
}

/** The features, alternating text and media. Each media sits in its own panel of daylight. */
const rows: { id: string; title: string; text: string[]; panel: string; photo?: string; lines?: boolean; Media: ComponentType }[] = [
  {
    id: "dia-a-dia",
    title: "O dia a dia do escritório, mais leve",
    text: [
      "Converse com o Lume num só lugar, ao lado de todas as telas. Pergunte pelos prazos de um caso, peça o resumo dos e-mails de um cliente ou uma pesquisa de jurisprudência. Com um caso ou um documento aberto, o Lume já sabe de onde partir.",
      "Ele guarda o que você ensina sobre o escritório, e as respostas seguem o seu jeito de trabalhar.",
      "No navegador do computador e do celular, ou instalado na tela inicial.",
    ],
    // The conversation sits low on the right, over the desk and the window, clear of the person.
    panel: "items-end justify-end bg-[#E9EEF2]",
    photo: "/media/escritorio.webp",
    Media: ConversationMedia,
  },
  {
    id: "nada-sai-sem-voce",
    title: "Nada sai sem você",
    text: [
      "Antes de enviar uma mensagem, apagar um arquivo, sobrescrever um rascunho ou falar com um tribunal, o Lume mostra o que vai fazer e espera a sua confirmação.",
      "Cada escritório acessa apenas os próprios casos e documentos. Pelo Portal do cliente, você compartilha com o cliente só o que escolher de cada caso.",
    ],
    panel: "bg-linear-to-b from-[#B9D9F7] via-[#E2EFFC] to-[#F6FAFE]",
    Media: ApprovalMedia,
  },
  {
    id: "risque-da-lista",
    title: "Risque da lista",
    text: [
      "Com um caso ou um documento aberto, o painel do Lume sugere o que ele pode fazer dali: resumir o caso, redigir uma petição, pesquisar jurisprudência, conferir as citações.",
      "Escolha a sugestão e acompanhe cada passo no plano. O que sair do escritório continua passando por você.",
    ],
    panel: "bg-linear-to-br from-[#D3E7FA] via-[#EDF5FC] to-white",
    Media: SuggestionsMedia,
  },
  {
    id: "modulos",
    title: "Tudo parte do caso",
    text: [
      "Cofre, Pesquisa, Escritório, Honorários, Cálculos e E-mails usam os mesmos casos. Um prazo cadastrado no Escritório aparece no caso, e o Lume lê os documentos que você guardou nele.",
      "Divida o honorário em parcelas e registre cada recebimento. Salve uma decisão no caso com o link da fonte. Conecte o Gmail e leia os e-mails do escritório no Lume.",
    ],
    panel: "bg-linear-to-b from-[#0D5093] to-[#2F84EA]",
    lines: true,
    Media: ModulesMedia,
  },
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

/** What the product already does, set under the access like figures on a statement. */
const facts = [
  { label: "Cada citação", value: "conferida com a fonte" },
  { label: "Cada envio", value: "espera você confirmar" },
  { label: "Cada escritório", value: "vê só os próprios casos" },
];

/** What protects the office's data, each one something the product does today (docs/auditoria-e-registros.md). */
const safeguards = [
  { title: "Só o seu escritório", text: "Cada escritório acessa apenas os próprios casos e documentos. Pelo Portal do cliente, o cliente vê só o que você compartilhar." },
  { title: "Tudo fica registrado", text: "Acessos, downloads, compartilhamentos, exclusões e cada ação do Lume ficam na Atividade do escritório, sem edição, e saem em CSV quando você precisar." },
  { title: "Alertas na hora", text: "Uma entrada por um dispositivo novo, senhas erradas em sequência ou muitos downloads em pouco tempo geram um aviso. A troca de senha chega por e-mail." },
  { title: "Sessões sob controle", text: "Veja onde a conta está aberta, encerre uma sessão ou saia de todos os dispositivos de uma vez." },
  { title: "Seus dados, sua decisão", text: "Exporte os dados do escritório quando quiser ou peça a exclusão do escritório." },
  { title: "Seus casos não treinam modelos do Lume", text: "O Lume não usa o conteúdo privado dos escritórios para treinar modelos próprios de uso geral." },
];

const website = { "@context": "https://schema.org", "@type": "WebSite", name: "Lume", url: siteUrl, inLanguage: "pt-BR" };
const faq = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  inLanguage: "pt-BR",
  mainEntity: questions.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
};

const footerLinks: { label: string; links: { href: string; text: string; access?: "entrar" | "criar" }[] }[] = [
  { label: "Produto", links: [{ href: "#dia-a-dia", text: "O Lume no dia a dia" }, { href: "#nada-sai-sem-voce", text: "Nada sai sem você" }, { href: "#modulos", text: "Módulos" }, { href: "#seguranca", text: "Segurança" }, { href: "#perguntas", text: "Perguntas" }] },
  { label: "Conta", links: [{ href: "#acesso", text: "Criar conta", access: "criar" }, { href: "#acesso", text: "Entrar", access: "entrar" }, { href: "/client", text: "Portal do cliente" }] },
  { label: "Legal", links: [{ href: "/termos-de-uso", text: "Termos de uso" }, { href: "/politica-privacidade", text: "Privacidade" }] },
];

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";
const quietLink = cn("inline-flex min-h-11 items-center rounded-full px-3 text-[15px] text-[#0D1B2E]/70 transition-colors hover:text-[#0D1B2E] md:min-h-9", focusRing);
const pill = cn("inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] transition-colors", focusRing);

export default async function Landing({ searchParams }: { searchParams: SearchParams }) {
  const card = await access(searchParams);
  return (
    <div className={cn(sans.className, "landing-day type-lora min-h-dvh bg-white text-[#0D1B2E]")}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, "\\u003c") }} />
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:border focus:bg-background focus:px-4 focus:py-2">Ir para o conteúdo</a>
      <LandingMotion />

      <LandingHeader watch="acesso">
        <div className="flex h-16 items-center gap-2 px-4 sm:px-6">
          <Link prefetch={false} href="/" aria-label="Lume, início" className={cn("inline-flex min-h-11 items-center gap-2.5 rounded-full px-2 text-[20px] font-medium tracking-[-0.02em]", focusRing)}>
            <LumeMark width={22} height={22} aria-hidden="true" /><span className="max-sm:sr-only">Lume</span>
          </Link>
          <nav aria-label="Acesso" className="ml-auto flex items-center gap-1.5">
            <a href="#acesso" data-access="entrar" className={quietLink}>Entrar</a>
            <a href="#acesso" data-access="criar" className={cn(pill, "h-10 bg-[#0D1B2E] px-4 font-medium text-white hover:bg-[#1A2B44]")}>Criar conta</a>
          </nav>
        </div>
      </LandingHeader>

      <main id="conteudo">
        {/* The hero is daylight: Themis against the sky on the right, and on the open sky to the left the
            heading, the access and what the Lume guarantees, in white, with no card under them. */}
        <section id="acesso" aria-labelledby="hero-title" className="relative isolate flex flex-col overflow-hidden bg-linear-to-b from-[#0D5093] to-[#12569E] text-white lg:min-h-dvh">
          <div aria-hidden="true" className="absolute inset-0 -z-10 max-lg:hidden">
            <Image src="/media/themis.webp" alt="" fill priority unoptimized sizes="100vw" className="object-cover object-[35%_40%]" />
            {/* A breath of the sky's own blue behind the text, gone before the statue. */}
            <div className="absolute inset-0 bg-linear-to-r from-[#0D5093]/60 via-[#0D5093]/15 via-45% to-transparent to-60%" />
          </div>
          {/* Fine diagonal lines in the top left corner, like light through the air. */}
          <div aria-hidden="true" className="sky-lines pointer-events-none absolute top-0 left-0 -z-10 h-[70%] w-[min(100%,720px)]" />

          <div className="relative z-10 mx-auto flex w-full max-w-[1320px] flex-1 flex-col px-6 pt-[calc(1.75rem+env(safe-area-inset-top))] sm:px-10 lg:pt-10">
            <Link prefetch={false} href="/" aria-label="Lume, início" className="-ml-2 inline-flex min-h-11 items-center gap-2.5 self-start rounded-full px-2 text-[22px] font-medium tracking-[-0.02em] outline-none focus-visible:ring-2 focus-visible:ring-white">
              <LumeMark width={28} height={28} aria-hidden="true" />Lume
            </Link>
            <div className="flex max-w-[480px] flex-1 flex-col justify-center gap-8 py-12 lg:py-8 xl:max-w-[520px]">
              <div className="grid gap-5">
                <h1 id="hero-title" className="text-[44px] leading-[1.02] font-medium tracking-[-0.04em] text-balance sm:text-[56px] xl:text-[64px]">Faz o trabalho. Você decide.</h1>
                <p className="max-w-[440px] text-[17px] leading-relaxed text-white/85">Software jurídico para advogados e pequenos escritórios. O Lume lê o caso, prepara a minuta no modelo do escritório e confere cada citação com a fonte.</p>
              </div>
              <AccessCard anchor="acesso" {...card} />
            </div>
            <dl className="grid gap-x-6 gap-y-4 self-start border-t border-white/25 pt-5 pb-4 sm:max-w-[560px] sm:pb-10 sm:grid-cols-3 lg:max-w-none lg:grid-cols-[repeat(3,max-content)] lg:gap-x-10 lg:pb-12">
              {facts.map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-[13px] text-white/70">{label}</dt>
                  <dd className="mt-1 text-[17px] leading-snug tracking-[-0.01em]">{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* On a phone the statue comes right after the text, rising out of the same sky: the photograph is
              drawn a little larger than its box and held by its foot, so the frame keeps her and the scale
              and leaves the empty sky above out. */}
          <div aria-hidden="true" className="relative -mt-12 aspect-[4/5] overflow-hidden mask-[linear-gradient(180deg,transparent,#000_20%)] sm:aspect-[16/11] lg:hidden">
            <div className="absolute inset-x-0 bottom-0 h-[115%]">
              <Image src="/media/themis.webp" alt="" fill unoptimized sizes="100vw" className="object-cover object-[92%_100%]" />
            </div>
          </div>
        </section>

        {/* The handoff: what the Lume does with a case, and the requests it takes, flying past like the
            pages in the photograph behind them. */}
        <section id="deixe-com-o-lume" aria-labelledby="deixe-com-o-lume-title" data-reveal className="scroll-mt-20 px-3 pt-20 pb-20 sm:px-6 lg:pt-28 lg:pb-28">
          <div className="mx-auto grid max-w-[1240px] gap-5 px-3 sm:px-4 lg:grid-cols-2 lg:items-end lg:gap-16">
            <h2 id="deixe-com-o-lume-title" className="text-[40px] leading-[1.04] font-medium tracking-[-0.035em] text-balance sm:text-[48px] lg:text-[56px]">Deixe com o Lume</h2>
            <div className="grid max-w-[520px] gap-4 text-[17px] leading-relaxed text-[#0D1B2E]/70">
              <p>O Lume lê os arquivos inteiros do caso, inclusive PDFs escaneados, e escreve a minuta no modelo do Word do escritório, com a fonte, as margens e o espaçamento dele.</p>
              <p>Enquanto trabalha, ele mostra o plano: o que já fez e o que está fazendo. O documento abre numa aba, com os trechos alterados marcados, e cada citação é comparada com a fonte.</p>
            </div>
          </div>
          <div className="relative isolate mx-auto mt-10 max-w-[1240px] overflow-hidden rounded-[28px] bg-[#1B6BB5] lg:mt-14">
            <Image src="/media/papeis.webp" alt="" fill unoptimized sizes="(min-width: 1290px) 1240px, 100vw" className="-z-10 object-cover object-[50%_60%]" />
            <TaskCarousel className="py-10 sm:py-14 lg:py-16" />
          </div>
        </section>

        {/* The office on a pale morning sky, a shade lighter than the hero's, rising out of the panel's foot. */}
        <section id="apresentacao" aria-labelledby="apresentacao-title" data-reveal className="scroll-mt-20 px-3 pb-20 sm:px-6 lg:pb-28">
          <h2 id="apresentacao-title" className="sr-only">Apresentação do Lume</h2>
          {/* PLACEHOLDER: the presentation video replaces the drawn office here. */}
          <div className="mx-auto h-[420px] max-w-[1240px] overflow-hidden rounded-[28px] bg-linear-to-b from-[#B9D9F7] via-[#E2EFFC] to-[#F6FAFE] px-4 pt-10 sm:h-[560px] sm:px-12 sm:pt-16 lg:h-[680px] lg:px-20 lg:pt-20">
            <LandingPreview className="mx-auto max-w-[980px] shadow-(--shadow-float)" />
          </div>
          <p className="mx-auto mt-6 max-w-[560px] text-center text-[15px] leading-relaxed text-pretty text-[#0D1B2E]/60">O escritório numa tela só: o Lume à esquerda e, à direita, o caso, o documento ou o módulo em que ele trabalha.</p>
        </section>

        <div className="mx-auto max-w-[1240px] px-5 py-4 sm:px-8 lg:py-8">
          {rows.map(({ id, title: heading, text, panel, photo, lines, Media }, index) => (
            <section key={id} id={id} aria-labelledby={`${id}-title`} data-reveal className="grid scroll-mt-20 items-center gap-10 py-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-16">
              <div className={cn("flex max-w-[460px] flex-col gap-4", index % 2 && "lg:order-2 lg:pl-6")}>
                <h2 id={`${id}-title`} className="mb-2 text-[34px] leading-[1.06] font-medium tracking-[-0.03em] text-balance lg:text-[44px]">{heading}</h2>
                {text.map((paragraph) => <p key={paragraph} className="text-[17px] leading-relaxed text-[#0D1B2E]/70">{paragraph}</p>)}
              </div>
              {/* PLACEHOLDER: a capture of the system replaces the drawn media (landing-media.tsx). */}
              <div className={cn("relative isolate flex min-h-[380px] items-center justify-center overflow-hidden rounded-[28px] px-5 py-10 sm:p-10 lg:aspect-[4/3.2] lg:min-h-0", panel, index % 2 && "lg:order-1")}>
                {photo && <Image src={photo} alt="" fill unoptimized sizes="(min-width: 1024px) 700px, 100vw" className="-z-10 object-cover object-[30%_50%]" />}
                {lines && <div aria-hidden="true" className="sky-lines absolute top-0 left-0 -z-10 h-[70%] w-[70%]" />}
                <Media />
              </div>
            </section>
          ))}
        </div>

        {/* What protects the office's data: the seal beside the heading, and only what the product does today. */}
        <section id="seguranca" aria-labelledby="sigilo-title" data-reveal className="scroll-mt-20 px-3 py-20 sm:px-6 lg:py-28">
          <div className="mx-auto grid max-w-[1240px] gap-12 px-3 sm:px-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
            <div className="flex flex-col gap-6">
              <h2 id="sigilo-title" className="text-[40px] leading-[1.04] font-medium tracking-[-0.035em] text-balance sm:text-[48px] lg:text-[56px]">Faz o trabalho. Guarda o sigilo.</h2>
              <p className="max-w-[440px] text-[17px] leading-relaxed text-[#0D1B2E]/70">Cada caso fica no escritório que o criou, e cada acesso deixa rastro.</p>
              <div aria-hidden="true" className="relative mt-2 aspect-[4/3] overflow-hidden rounded-[28px] bg-[#E9EEF2]">
                <Image src="/media/lacre.webp" alt="" fill unoptimized sizes="(min-width: 1024px) 500px, 100vw" className="object-cover" />
              </div>
              <Link prefetch={false} href="/politica-privacidade" className={cn(pill, "self-start border border-[#0D1B2E]/15 hover:bg-[#0D1B2E]/5")}>Como protegemos seus dados</Link>
            </div>
            <ul className="grid gap-x-10 gap-y-9 self-start sm:grid-cols-2 lg:pt-3">
              {safeguards.map(({ title: name, text }) => (
                <li key={name} className="grid content-start gap-2 border-t border-[#0D1B2E]/10 pt-5">
                  <h3 className="text-[19px] leading-snug font-medium tracking-[-0.015em]">{name}</h3>
                  <p className="text-[15.5px] leading-relaxed text-[#0D1B2E]/65">{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* The manifesto: the one sentence set in Lora, the office's own face. */}
        <section aria-labelledby="manifesto-title" data-reveal className="border-y border-[#0D1B2E]/10 px-5 py-24 sm:py-32 lg:py-40">
          <h2 id="manifesto-title" className="mx-auto max-w-[960px] text-center font-(family-name:--font-lora) text-[34px] leading-[1.18] tracking-[-0.02em] text-balance md:text-[48px] lg:text-[60px]">No Lume, construímos o software jurídico que trabalha ao lado do advogado, e não no lugar dele.</h2>
        </section>

        <section id="perguntas" aria-labelledby="perguntas-title" data-reveal className="scroll-mt-20 px-5 py-20 lg:py-28">
          <div className="mx-auto max-w-[760px]">
            <h2 id="perguntas-title" className="text-center text-[40px] leading-[1.06] font-medium tracking-[-0.035em] lg:text-[52px]">Perguntas frequentes</h2>
            <div className="mt-12 border-t border-[#0D1B2E]/10">
              {questions.map(({ q, a }) => (
                <details key={q} className="group border-b border-[#0D1B2E]/10">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[18px] leading-snug tracking-[-0.01em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1764D2] [&::-webkit-details-marker]:hidden">
                    {q}
                    <ChevronDown className="size-4 shrink-0 text-[#0D1B2E]/50 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                  </summary>
                  <p className="pb-6 text-[16px] leading-relaxed text-[#0D1B2E]/70">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* The closing access, on the hero's sky. */}
        <section id="cadastro" aria-labelledby="cadastro-title" className="scroll-mt-20 px-3 sm:px-6">
          <div className="relative isolate mx-auto max-w-[1240px] overflow-hidden rounded-[28px] bg-linear-to-b from-[#0D5093] to-[#2F7FD8] px-6 py-20 text-white lg:py-28">
            <div aria-hidden="true" className="sky-lines pointer-events-none absolute top-0 left-0 -z-10 h-[70%] w-[min(100%,720px)]" />
            <div className="mx-auto flex max-w-[520px] flex-col items-center gap-10">
              <h2 id="cadastro-title" className="text-center text-[40px] leading-[1.06] font-medium tracking-[-0.035em] text-balance lg:text-[52px]">Crie sua conta no Lume</h2>
              <AccessCard anchor="cadastro" fieldPrefix="cadastro-" {...card} />
            </div>
          </div>
        </section>
      </main>

      <footer className="px-5 pt-16 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-8">
        <div className="mx-auto max-w-[1240px]">
          <div className="flex flex-col gap-10 md:flex-row md:justify-between">
            <p className="inline-flex items-center gap-2.5 self-start text-[22px] font-medium tracking-[-0.02em]"><LumeMark width={28} height={28} aria-hidden="true" />Lume</p>
            <div className="grid grid-cols-2 gap-x-12 gap-y-8 sm:grid-cols-3">
              {footerLinks.map(({ label, links }) => (
                <nav key={label} aria-label={label} className="flex flex-col">
                  <p className="text-[14px] text-[#0D1B2E]/50">{label}</p>
                  <ul className="-mx-3 mt-2 flex flex-col">
                    {links.map(({ href, text, access: mode }) => (
                      <li key={text}>{href.startsWith("#")
                        ? <a href={href} data-access={mode} className={quietLink}>{text}</a>
                        : <Link prefetch={false} href={href} className={quietLink}>{text}</Link>}</li>
                    ))}
                  </ul>
                </nav>
              ))}
            </div>
          </div>
          <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-[#0D1B2E]/10 pt-6">
            <InstallApp label="Instalar o Lume" className="rounded-full" />
            <p className="ml-auto text-[14px] text-[#0D1B2E]/50">© 2026 Lume</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
