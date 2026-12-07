"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeftIcon, BellIcon, CheckCircleIcon, CheckSquareIcon, FilePdfIcon, FolderIcon, HouseIcon, ShieldCheckIcon, SquareIcon, SquaresFourIcon } from "@/components/ui/icons";
import { CLIENT_COPY } from "@/components/landing/client-copy";
import { appMono } from "@/components/landing/fonts";
import { script } from "@/components/sign/fonts";
import { FitScale, Tab } from "@/components/landing/demo-frame";
import { loadGsap, useNearViewport } from "@/components/landing/use-gsap-when-near";
import { useScene } from "@/components/landing/atelier/motion";
import { LumeLogo } from "@/components/lume-logo";
import { cn } from "@/lib/utils";

/*
 * "O cliente assina pelo celular": the round trip of a document between the office and its client, in
 * three frames drawn from the pieces of product-demo.tsx (the office sky, the bar and its tabs, the glass
 * canvas, the document in Lora). The office sends the PDF with a signature field placed on it, the client
 * signs it on the phone, and the case shows the sealed PDF and its certificate, filed in the Cofre. The
 * data is a demonstration, said as much under the scene, from the same Silva case as the office's demo.
 * The frames are decorative (aria-hidden); the marks under them and the facts say in words what they show.
 *
 * It draws the envelope as it ships (Phase B): on the phone, the dashed `brand` field "Assine aqui" on the
 * PDF page fills with the client's name in Great Vibes, the face the seal draws into the PDF; back in the
 * case, "Contrato de honorários — assinado.pdf" and "— certificado de assinatura.pdf", the names the
 * Cofre archive gives them.
 */

/** Where `t` (0 to 1, the scene's scroll) is between `a` and `b`, from 0 to 1. */
const seg = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));

/** The scene's moments: each frame takes a third of the scroll; on the phone the name is typed, then signed. */
const T = { open: 1 / 3, back: 2 / 3, type: [0.42, 0.54], check: 0.56, signed: 0.6 } as const;
const stepAt = (t: number) => (t >= T.back ? 2 : t >= T.open ? 1 : 0);

const CASE = "Silva vs. Construtora Horizonte";
const OFFICE = "Escritório Montenegro";
const CLIENT = "Felipe Antunes da Silva";
const DOCUMENT = "Contrato de honorários.pdf";
const SIGNED = "Contrato de honorários — assinado.pdf";
const CERTIFICATE = "Contrato de honorários — certificado de assinatura.pdf";

/** The office's ground, as DemoWindow draws it: the office sky, Lora, Geist Mono back for the figures. */
const officeGround = { background: "var(--office-sky)", ["--font-geist-mono" as string]: appMono.style.fontFamily };

function FileRow({ name, detail, tone = "muted", selected = false }: { name: string; detail: string; tone?: "muted" | "brand" | "success"; selected?: boolean }) {
  return (
    <div className={cn("flex items-start gap-3 rounded-lg px-3 py-2.5", selected && "bg-card")}>
      <FilePdfIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-[14px]">{name}</span>
        <span className={cn("truncate text-[12.5px]", tone === "brand" ? "font-medium text-brand-ink" : tone === "success" ? "font-medium text-success-ink" : "text-muted-foreground")}>{detail}</span>
      </span>
    </div>
  );
}

/** The office with the case open: frame 1 sends the contract, frame 3 has it back, signed. */
function OfficeFrame({ signed }: { signed: boolean }) {
  return (
    <div className="flex size-full flex-col overflow-hidden rounded-[12px] border border-border text-foreground" style={officeGround}>
      <div className="flex h-12 shrink-0 items-center gap-1 px-3">
        <SquaresFourIcon className="mx-2 size-4 text-muted-foreground" />
        <Tab Icon={HouseIcon} title="Início" />
        <Tab Icon={FolderIcon} title={CASE} active />
        <span className="flex-1" />
        <span className="relative mx-2.5">
          <BellIcon className="size-4 text-muted-foreground" />
          {signed && <span className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-brand" />}
        </span>
      </div>
      <div className="relative mx-2.5 mb-2.5 flex min-h-0 flex-1 flex-col gap-4 overflow-hidden rounded-[10px] border border-border bg-card px-6 pt-6">
        <h4 className="text-[24px] leading-tight tracking-[-0.02em]">{CASE}</h4>
        <div className="flex flex-col gap-1">
          <p className="px-3 text-[13px] text-muted-foreground">Arquivos</p>
          {signed ? <>
            <FileRow name={SIGNED} detail={`Selado, assinado por ${CLIENT} hoje às 14:32`} tone="success" selected />
            <FileRow name={CERTIFICATE} detail="Certificado de assinatura" />
          </> : <>
            <FileRow name={DOCUMENT} detail="Com o cliente, 0 de 1 assinou" tone="brand" selected />
            <FileRow name="Procuração.pdf" detail="Liberado no portal do cliente" />
            <FileRow name="Laudo técnico de vistoria.pdf" detail="PDF · 4,8 MB" />
          </>}
        </div>
        {signed ? (
          /* Início's "Com clientes": what came back and needs the person, with the dot of something new. */
          <div className="flex flex-col gap-2 border-t border-border pt-4">
            <p className="text-[15px]">Com clientes</p>
            <p className="flex items-center gap-2.5 text-[13.5px]"><span className="size-1.5 shrink-0 rounded-full bg-success" />Contrato de honorários assinado e selado<span className="flex-1" /><span className="text-[12.5px] text-muted-foreground">agora</span></p>
            <p className="flex items-center gap-2.5 text-[13.5px]"><span className="size-1.5 shrink-0 rounded-full bg-brand" />Felipe enviou RG e CPF.jpg<span className="flex-1" /><span className="text-[12.5px] text-muted-foreground">ontem</span></p>
          </div>
        ) : (
          /* The small dialog that sends it. */
          <div className="absolute right-5 bottom-5 flex w-[280px] flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-(--shadow-float)">
            <p className="text-[15px]">Pedir assinatura</p>
            <dl className="flex flex-col gap-1.5 text-[13px]">
              <div className="flex gap-2"><dt className="w-[72px] shrink-0 text-muted-foreground">Assina</dt><dd className="truncate">{CLIENT}</dd></div>
              <div className="flex gap-2"><dt className="w-[72px] shrink-0 text-muted-foreground">Onde</dt><dd>No portal do cliente</dd></div>
              <div className="flex gap-2"><dt className="w-[72px] shrink-0 text-muted-foreground">Campos</dt><dd className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-[3px] border border-dashed border-brand bg-brand/10" />Assinatura, página 1</dd></div>
            </dl>
            <span className="inline-flex h-8 items-center self-end rounded-full bg-primary px-4 text-[13.5px] text-primary-foreground">Enviar</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** The client's phone: the portal under its strip of sky, the PDF with the client's field, and "Assinar". */
function PhoneFrame({ t }: { t: number }) {
  const typed = seg(t, T.type[0], T.type[1]);
  const checked = t >= T.check;
  const signed = t >= T.signed;
  return (
    <div className="size-full rounded-[38px] border border-border bg-card p-2 shadow-(--shadow-float)">
      <div className="flex size-full flex-col overflow-hidden rounded-[30px] bg-background text-foreground">
        <div className="flex shrink-0 items-center gap-2 bg-day-sky px-5 pt-7 pb-3.5 text-white">
          <LumeLogo className="h-5" />
          <span className="truncate text-[13.5px]">{OFFICE}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 px-5 pt-3.5 pb-2 text-[12.5px] text-muted-foreground">
          <ArrowLeftIcon className="size-3.5" />Para você<span className="flex-1" /><span className="tabular-nums">1 de 3</span>
        </div>
        {/* The contract's first page, in the document's face. */}
        <div className="mx-5 flex min-h-0 flex-1 flex-col gap-2 overflow-hidden rounded-md border border-border bg-card px-4 pt-4 font-serif mask-[linear-gradient(to_bottom,#000_70%,transparent)]">
          <p className="text-[10px] leading-snug tracking-[0.06em] text-muted-foreground uppercase">Contrato de prestação de serviços advocatícios</p>
          {[100, 92, 97, 64, 100, 88, 95, 72].map((width, index) => (
            <span key={index} className="h-[3px] shrink-0 rounded-full bg-border-strong/70" style={{ width: `${width}%` }} />
          ))}
          {/* The client's signature field, placed by the office: dashed brand until it is filled. */}
          <div className={cn("mt-3 flex h-12 shrink-0 items-center justify-center rounded-[5px] border px-2 font-sans transition-colors duration-300 ease-(--ease)",
            typed > 0 ? "border-solid border-brand/50 bg-brand/5" : "border-dashed border-brand bg-brand/10")}>
            {typed > 0
              ? <span className={cn(script.className, "truncate text-[24px] leading-none text-foreground")} style={{ clipPath: `inset(0 ${100 - typed * 100}% 0 0)` }}>{CLIENT}</span>
              : <span className="text-[11px] font-medium text-brand-ink">Assine aqui</span>}
          </div>
          <span className="h-px w-1/2 shrink-0 bg-border-strong" />
          <span className="text-[8.5px] text-muted-foreground">{CLIENT}</span>
        </div>
        <div className="flex shrink-0 flex-col gap-2.5 border-t border-border px-5 pt-3.5 pb-6">
          <div className="flex items-center gap-2 text-[12px]">
            <span className={cn("h-1.5 flex-1 rounded-full", typed >= 1 ? "bg-success" : "bg-border-strong/60")} />
            <span className="shrink-0 tabular-nums text-muted-foreground">{typed >= 1 ? "1" : "0"} de 1 campo</span>
          </div>
          <p className="flex items-center gap-2 text-[12.5px]">
            {checked ? <CheckSquareIcon className="size-4 shrink-0" /> : <SquareIcon className="size-4 shrink-0 text-muted-foreground" />}
            Aceito assinar eletronicamente.
          </p>
          {signed ? (
            <p className="flex h-10 items-center gap-2 text-[13.5px] font-medium text-success-ink"><CheckCircleIcon className="size-4" />Assinado hoje às 14:32<ShieldCheckIcon className="ml-auto size-4 text-muted-foreground" /></p>
          ) : (
            <span className="inline-flex h-10 items-center justify-center rounded-full bg-primary text-[13.5px] text-primary-foreground">Assinar</span>
          )}
        </div>
      </div>
    </div>
  );
}

/** A mark's dot and words, lit once the scene reaches it. */
const markTone = [
  { dot: "bg-foreground", text: "text-foreground" },
  { dot: "bg-brand", text: "text-brand-ink" },
  { dot: "bg-success", text: "text-success-ink" },
] as const;

/**
 * The section. On a computer with motion allowed it holds the screen while the scroll runs the round
 * trip: the line under the frames turns to ink stretch by stretch, each mark lights in turn and its frame comes to full strength
 * while the others wait at 40%; on the phone frame the name is typed and signed. On a phone the frames
 * stand one under the other on a vertical line, each fading in 8px as it reaches the screen. Under reduced
 * motion it is a plain block in its final state: every frame at full strength and the contract signed.
 */
export function LandingClient() {
  const copy = CLIENT_COPY;
  const [mode, setMode] = useState<"still" | "scrolly" | "reveal">("still");
  const [t, setT] = useState(1);
  const scene = useRef<HTMLDivElement>(null);
  const near = useNearViewport(scene);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const wide = window.matchMedia("(min-width: 1024px)");
    const sync = () => setMode(!motion.matches ? "still" : wide.matches ? "scrolly" : "reveal");
    sync();
    motion.addEventListener("change", sync);
    wide.addEventListener("change", sync);
    return () => { motion.removeEventListener("change", sync); wide.removeEventListener("change", sync); };
  }, []);

  useEffect(() => {
    const root = scene.current;
    if (!near || !root || mode === "still") return;
    let cancelled = false;
    let ctx: { revert(): void } | undefined;
    void loadGsap().then(({ gsap, ScrollTrigger }) => {
      if (cancelled) return;
      ctx = gsap.context(() => {
        if (mode === "reveal") {
          setT(1);
          gsap.utils.toArray<HTMLElement>("[data-client-frame]", root).forEach((frame) => {
            gsap.from(frame, { autoAlpha: 0, y: 8, duration: 0.5, ease: "expo.out", scrollTrigger: { trigger: frame, start: "top 85%", once: true } });
          });
          return;
        }
        const clock = { t: 0 };
        setT(0);
        // The round trip takes most of the scroll; the last stretch holds the contract signed.
        const timeline = gsap.timeline({ defaults: { ease: "none" } }).to(clock, { t: 1, duration: 0.88, onUpdate: () => setT(clock.t) }).to({}, { duration: 0.12 });
        ScrollTrigger.create({ trigger: root, start: "top top", end: "bottom bottom", scrub: 0.6, animation: timeline });
        ScrollTrigger.refresh();
      }, root);
    });
    return () => { cancelled = true; ctx?.revert(); };
  }, [near, mode]);

  const scrolly = mode === "scrolly";
  const frameT = scrolly ? t : 1;
  const step = stepAt(frameT);

  return (
    <section id="cliente" aria-labelledby="cliente-title" className="jx-light relative scroll-mt-16 px-[var(--jx-gutter)]">
      <ClientIntro title={copy.title} paragraph={copy.paragraph} />

      <div ref={scene} className={cn(scrolly ? "h-[260dvh]" : "pt-16 lg:pt-20")}>
        <div className={cn("flex flex-col", scrolly && "sticky top-0 h-dvh justify-center pt-20 pb-6")}>
          <div className="relative">
            {/* The line the marks sit on: down the left on a phone; on a computer each mark draws its own
                stretch of it, in ink once the scene has passed. */}
            <div aria-hidden="true" className="absolute top-0 bottom-0 left-[3.5px] w-px bg-line lg:hidden" />
            <ol className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,1fr)] lg:gap-8">
              {copy.marks.map(({ label, caption }, index) => {
                const lit = index <= step;
                const strong = !scrolly || index === step;
                return (
                  <li key={label} className="relative flex flex-col gap-5 pl-7 lg:pl-0">
                    <div aria-hidden="true" className="transition-opacity duration-300 ease-(--ease)" style={{ opacity: strong ? 1 : 0.4 }}>
                      <div data-client-frame>
                        {index === 1 ? (
                          <FitScale width={320} height={640} className="h-[560px] w-full lg:h-[min(52dvh,500px)]"><PhoneFrame t={frameT} /></FitScale>
                        ) : (
                          <FitScale width={560} height={440} className="aspect-[560/440] w-full lg:aspect-auto lg:h-[min(52dvh,500px)]"><OfficeFrame signed={index === 2} /></FitScale>
                        )}
                      </div>
                    </div>
                    <p className="order-first flex flex-col gap-0.5 lg:order-none lg:items-center lg:text-center">
                      <span aria-hidden="true" className="absolute top-[7px] left-0 lg:relative lg:top-auto lg:left-auto lg:mb-2 lg:flex lg:h-2 lg:w-full lg:items-center lg:justify-center">
                        {index > 0 && <span className={cn("absolute right-1/2 -left-4 hidden h-px lg:block", step >= index ? "bg-foreground" : "bg-line")} />}
                        {index < copy.marks.length - 1 && <span className={cn("absolute -right-4 left-1/2 hidden h-px lg:block", step > index ? "bg-foreground" : "bg-line")} />}
                        <span className={cn("relative block size-2 rounded-full", lit ? markTone[index].dot : "bg-border-strong")} />
                      </span>
                      <span className={cn("jx-label", lit ? markTone[index].text : "text-muted-foreground")}>{label}</span>
                      <span className="mt-1 text-[13.5px] text-muted-foreground">{caption}</span>
                    </p>
                  </li>
                );
              })}
            </ol>
          </div>
          <p className="mt-6 self-end text-[13px] text-muted-foreground">Demonstração com dados fictícios</p>
        </div>
      </div>

      <div className="pt-12 pb-28 lg:pt-16 lg:pb-36">
        <dl className="grid border-t border-line sm:grid-cols-2 lg:grid-cols-4">
          {copy.facts.map(({ label, value }, index) => (
            <div key={label} className={cn("border-b border-line py-7 sm:px-6 lg:border-b-0 lg:px-8", index % 2 === 1 && "sm:border-l", index > 0 && "lg:border-l", "sm:first:pl-0")}>
              <dt className="jx-label text-muted-foreground">{label}</dt>
              <dd className="mt-3 max-w-[30ch] text-[17px] leading-snug tracking-[-0.01em] text-pretty">{value}</dd>
            </div>
          ))}
        </dl>
        {copy.link && (
          <a href={copy.link.href} className="mt-8 inline-flex min-h-11 items-center gap-2 border-b border-foreground/30 text-[14px] font-medium text-foreground transition-colors duration-150 ease-(--ease) outline-none hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring md:min-h-9">{copy.link.label} →</a>
        )}
      </div>
    </section>
  );
}

/**
 * The section's opening: the heading in capitals and its paragraph beside a macro of a pen signing,
 * drifting a little against the scroll.
 */
function ClientIntro({ title, paragraph }: { title: string; paragraph: string }) {
  const intro = useRef<HTMLDivElement>(null);
  useScene(intro, ({ gsap }, root) => {
    gsap.fromTo("[data-pen]", { yPercent: -8 }, { yPercent: 8, ease: "none", scrollTrigger: { trigger: root, start: "top bottom", end: "bottom top", scrub: 0.4 } });
  });
  return (
    <div ref={intro} className="grid grid-cols-1 items-end gap-12 pt-28 sm:pt-36 lg:grid-cols-6 lg:gap-x-[var(--jx-gutter)]">
      <div className="lg:col-span-3">
        <h2 id="cliente-title" className="jx-display text-[clamp(42px,6.4vw,112px)]">{title}</h2>
        <p className="mt-8 max-w-[46ch] text-[17px] leading-relaxed text-pretty text-muted-foreground lg:text-[18px]">{paragraph}</p>
      </div>
      <figure className="jx-crop relative aspect-[4/5] overflow-hidden lg:col-span-2 lg:col-start-5 lg:aspect-[3/4]">
        <div data-pen className="absolute inset-x-0 -top-[9%] h-[118%]">
          {/* eslint-disable-next-line @next/next/no-img-element -- a painting placed by the scroll */}
          <img src="/landing/caneta-1600.webp" srcSet="/landing/caneta-900.webp 900w, /landing/caneta-1600.webp 1600w" sizes="(min-width: 1024px) 30vw, 100vw"
            alt="Fotografia macro de uma caneta-tinteiro de pena dourada assinando um contrato em tinta azul" loading="lazy" decoding="async"
            className="size-full object-cover" />
        </div>
      </figure>
    </div>
  );
}
