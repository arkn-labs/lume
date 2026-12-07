"use client";

import Link from "next/link";
import { Fragment, useRef, type ReactNode } from "react";
import { CheckIcon } from "@/components/ui/icons";
import { COMPARISON_ROWS } from "@/components/landing/comparison-section";
import { ShowreelVideo } from "@/components/landing/landing-hero";
import { useScene } from "@/components/landing/atelier/motion";
import { cn } from "@/lib/utils";

/** The presentation film in a cropped frame that settles into place as it arrives. */
export function ShowreelScene() {
  const section = useRef<HTMLElement>(null);
  useScene(section, ({ gsap }, root) => {
    gsap.fromTo("[data-reel]", { scale: 0.88, clipPath: "inset(8% 6% 8% 6%)" }, {
      scale: 1, clipPath: "inset(0% 0% 0% 0%)", ease: "none",
      scrollTrigger: { trigger: root, start: "top 85%", end: "center 55%", scrub: 0.5 },
    });
  });
  return (
    <section ref={section} id="apresentacao" aria-labelledby="apresentacao-title" className="jx-dark relative scroll-mt-16 px-[var(--jx-gutter)] py-28 sm:py-36">
      <div className="grid grid-cols-1 items-end gap-8 lg:grid-cols-6 lg:gap-x-[var(--jx-gutter)]">
        <h2 id="apresentacao-title" className="jx-display text-[clamp(40px,6.4vw,112px)] lg:col-span-4">Veja a Justisia em ação</h2>
        <p className="max-w-[40ch] text-[16.5px] leading-relaxed text-pretty text-[var(--jx-pearl-dim)] lg:col-span-2">Do pedido à Justisia até a peça revisada: prazos, minutas, citações e clientes no mesmo lugar.</p>
      </div>
      <div className="jx-crop mt-14 lg:mt-20">
        <div data-reel className="overflow-hidden border border-[var(--jx-line-strong)] bg-[var(--jx-ink-2)] will-change-transform">
          <ShowreelVideo className="block aspect-video w-full" />
        </div>
      </div>
    </section>
  );
}

/**
 * Justisia beside a generic AI chat, under the painting of the Palace of Justice's arches: the heading
 * and the paragraph beside the painting, then the rows on hairlines.
 */
export function ComparisonScene() {
  const section = useRef<HTMLElement>(null);
  useScene(section, ({ gsap }) => {
    gsap.fromTo("[data-arches]", { yPercent: -9 }, { yPercent: 9, ease: "none", scrollTrigger: { trigger: "[data-arches-frame]", start: "top bottom", end: "bottom top", scrub: 0.4 } });
    gsap.utils.toArray<HTMLElement>("[data-row]").forEach((row) => {
      gsap.from(row, { autoAlpha: 0, y: 24, duration: 0.9, ease: "expo.out", scrollTrigger: { trigger: row, start: "top 88%", once: true } });
    });
  });
  return (
    <section ref={section} id="comparativo" aria-labelledby="comparativo-title" className="jx-dark relative scroll-mt-16 px-[var(--jx-gutter)] py-28 sm:py-36">
      <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-6 lg:gap-x-[var(--jx-gutter)]">
        <figure data-arches-frame className="jx-crop relative aspect-[4/5] overflow-hidden lg:col-span-2 lg:aspect-[3/4]">
          <div data-arches className="absolute inset-x-0 -top-[9%] h-[118%]">
            {/* eslint-disable-next-line @next/next/no-img-element -- a painting placed by the scroll */}
            <img src="/landing/palacio-1600.webp" srcSet="/landing/palacio-900.webp 900w, /landing/palacio-1600.webp 1600w" sizes="(min-width: 1024px) 30vw, 100vw"
              alt="Pintura a óleo dos arcos do Palácio da Justiça, em Brasília, com as cascatas de água entre eles refletidas no espelho d'água"
              loading="lazy" decoding="async" className="size-full object-cover" />
          </div>
        </figure>
        <div className="lg:col-span-4 lg:col-start-3 lg:pl-[12.5%]">
          <h2 id="comparativo-title" className="jx-display text-[clamp(36px,4.6vw,84px)]">Justisia e assinaturas genéricas de IA (ChatGPT, Claude)</h2>
          <p className="mt-8 max-w-[56ch] text-[16.5px] leading-relaxed text-pretty text-[var(--jx-pearl-dim)] lg:text-[17.5px]">
            Um chat genérico gera texto solto fora da sua rotina. Na Justisia, todo o escritório funciona integrado ao lado de uma agente jurídica capaz de atuar em todas as áreas do caso — da leitura dos autos e conferência na fonte até os prazos, o Word do escritório e a assinatura do cliente.
          </p>
        </div>
      </div>

      <div className="mt-24 sm:mt-32">
        <div aria-hidden="true" className="hidden border-b border-[var(--jx-line-strong)] pb-4 md:grid md:grid-cols-6 md:gap-x-[var(--jx-gutter)]">
          <span className="jx-label col-span-2 text-[var(--jx-pearl-faint)]">Etapa</span>
          <span className="jx-label col-span-2 text-[var(--jx-sky)]">Na Justisia</span>
          <span className="jx-label col-span-2 text-[var(--jx-pearl-faint)]">No ChatGPT, Claude ou IA genérica</span>
        </div>
        <dl>
          {COMPARISON_ROWS.map(row => (
            <div key={row.topic} data-row className="grid gap-4 border-b border-[var(--jx-line)] py-8 md:grid-cols-6 md:gap-x-[var(--jx-gutter)]">
              <dt className="text-[clamp(20px,1.8vw,28px)] leading-[1.12] font-medium tracking-[-0.03em] text-balance md:col-span-2">{row.topic}</dt>
              <dd className="flex items-start gap-3 text-[15.5px] leading-relaxed text-pretty md:col-span-2">
                <CheckIcon className="mt-1 size-4 shrink-0 text-[var(--jx-sky)]" aria-hidden="true" />
                <span>
                  <span className="jx-label mb-2 block text-[var(--jx-sky)] md:hidden">Na Justisia</span>
                  {row.justisia}
                </span>
              </dd>
              <dd className="pl-7 text-[15.5px] leading-relaxed text-pretty text-[var(--jx-pearl-faint)] md:col-span-2 md:pl-0">
                <span className="jx-label mb-2 block md:hidden">No ChatGPT, Claude ou IA genérica</span>
                {row.generic}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-10 flex flex-wrap items-center gap-2">
          <span className="mr-2 text-[14px] text-[var(--jx-pearl-dim)]">Veja o comparativo detalhado:</span>
          <Link prefetch={false} href="/justisia-vs-chatgpt" className="jx-chip text-[13px] font-medium">Justisia vs. ChatGPT →</Link>
          <Link prefetch={false} href="/justisia-vs-claude" className="jx-chip text-[13px] font-medium">Justisia vs. Claude →</Link>
          <Link prefetch={false} href="/conferencia-de-citacoes" className="jx-chip text-[13px] font-medium">Conferência de citações na fonte →</Link>
        </div>
      </div>
    </section>
  );
}

const SENTENCE = "Na Justisia, construímos o software jurídico que trabalha ao lado do advogado, e não no lugar dele.";

/**
 * The star of Justisia's mark (public/brand/lume-logo-*), drawn again as a vector so it stays sharp at
 * any size: a four-pointed star with concave sides, four dots and two strokes about it, as it floats
 * above the open hand in the logo. Warm pearl, with a halo so it reads over the pale clouds.
 */
function MarkStar({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 290" aria-hidden="true" className={cn("overflow-visible", className)}>
      <defs>
        <radialGradient id="jx-star-fill" cx="50%" cy="50%" r="55%">
          <stop offset="0%" stopColor="#FFFDF6" />
          <stop offset="55%" stopColor="#FFEFC8" />
          <stop offset="100%" stopColor="#F4D28E" />
        </radialGradient>
      </defs>
      <g className="[filter:drop-shadow(0_0_6px_rgb(255_214_140/0.95))_drop-shadow(0_0_28px_rgb(255_196_110/0.7))]">
        <path d="M158 15 Q166 137 283 145 Q166 153 158 273 Q150 153 33 145 Q150 137 158 15 Z" fill="url(#jx-star-fill)" />
      </g>
      <g fill="#FFEDC4" stroke="#FFEDC4" strokeWidth="6" strokeLinecap="round" className="[filter:drop-shadow(0_0_6px_rgb(255_206_130/0.9))]">
        <circle data-star-bit cx="82" cy="64" r="11" stroke="none" />
        <circle data-star-bit cx="208" cy="38" r="5" stroke="none" />
        <circle data-star-bit cx="272" cy="95" r="8.5" stroke="none" />
        <circle data-star-bit cx="43" cy="192" r="9" stroke="none" />
        <circle data-star-bit cx="235" cy="220" r="11" stroke="none" />
        <circle data-star-bit cx="108" cy="247" r="5" stroke="none" />
        <line data-star-bit x1="218" y1="84" x2="301" y2="3" />
        <line data-star-bit x1="96" y1="203" x2="15" y2="283" />
      </g>
    </svg>
  );
}

/**
 * The manifesto over the painting of two hands about to meet (maos-palma-*): the person's reaching
 * from the left, Justisia's open from the right, and above its palm the star of the mark, a layer of
 * its own so it can float, as in the earlier drawing. The painting sits in a plate sized like
 * `object-fit: cover` (`jx-plate`), so the star keeps its place over the palm on any screen; a phone
 * shifts the plate right to keep both hands. With motion allowed the section holds the screen: the
 * painting closes in on the hands, the sentence lights word by word, and the star, floating all the
 * while, grows and brightens as the words reach their end. Under reduced motion it is a still block.
 */
export function ManifestoScene() {
  const section = useRef<HTMLElement>(null);
  const motion = useScene(section, ({ gsap }, root) => {
    gsap.set("[data-word]", { opacity: 0.16 });
    gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: root, start: "top top", end: "bottom bottom", scrub: 0.6 } })
      .fromTo("[data-hands]", { scale: 1.02, yPercent: 0 }, { scale: 1.2, yPercent: -3, duration: 1 }, 0)
      .to("[data-word]", { opacity: 1, duration: 0.05, stagger: { amount: 0.6 } }, 0.12)
      .fromTo("[data-star]", { scale: 0.72, autoAlpha: 0.6 }, { scale: 1, autoAlpha: 1, duration: 0.5, ease: "power1.out" }, 0.2)
      .fromTo("[data-halo]", { opacity: 0.25 }, { opacity: 1, duration: 0.3 }, 0.6);
    // The star floats over the palm out of step with the scroll, and the dots about it twinkle.
    gsap.to("[data-star-float]", { yPercent: -7, rotation: 3, duration: 2.8, ease: "sine.inOut", yoyo: true, repeat: -1 });
    gsap.fromTo("[data-star-bit]", { opacity: 1 }, { opacity: 0.35, duration: 1.3, ease: "sine.inOut", yoyo: true, repeat: -1, stagger: { each: 0.35, from: "random" } });
  });
  return (
    <section ref={section} id="manifesto" aria-labelledby="manifesto-title" className={cn("jx-dark relative", motion ? "h-[260dvh]" : "")}>
      <div className={cn("relative overflow-hidden", motion ? "sticky top-0 h-dvh" : "min-h-[110vh]")}>
        <div data-hands className="absolute inset-0 origin-[59%_60%] will-change-transform [container-type:size]">
          <div className="jx-plate [--ar:1.7917] [--px:0.63] [--py:0.62] lg:[--px:0.5]">
            {/* eslint-disable-next-line @next/next/no-img-element -- a full-bleed painting in its plate */}
            <img src="/landing/maos-palma-2560.webp" srcSet="/landing/maos-palma-1280.webp 1280w, /landing/maos-palma-2560.webp 2560w" sizes="(min-aspect-ratio: 16/9) 100vw, 180vh"
              alt="Pintura a óleo de duas mãos que se aproximam sob um céu de nuvens: uma estende o indicador, a outra se abre com a estrela da Justisia flutuando acima da palma"
              loading="lazy" decoding="async" className="absolute inset-0 size-full" />
            <div data-halo aria-hidden="true" className="absolute top-[56.5%] left-[59.2%] size-[26%] -translate-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_226_170/0.55),rgb(255_214_150/0.18)_55%,transparent)] mix-blend-screen" />
            <div aria-hidden="true" className="absolute top-[56.5%] left-[59.2%] w-[13%] -translate-1/2">
              <div data-star-float><div data-star><MarkStar className="block h-auto w-full" /></div></div>
            </div>
          </div>
        </div>
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(10_14_22/0.55)_0%,rgb(10_14_22/0.1)_45%,rgb(10_14_22/0)_60%,rgb(10_14_22/0.6)_100%)]" />
        <div className="relative flex h-full min-h-[inherit] items-start justify-center px-[var(--jx-gutter)] pt-[16vh]">
          <h2 id="manifesto-title" className="max-w-[24ch] text-center font-serif text-[clamp(28px,4vw,64px)] leading-[1.14] tracking-[-0.015em] text-balance text-[var(--jx-pearl)]">
            {SENTENCE.split(" ").map((word, index) => (
              <Fragment key={index}>{index > 0 && " "}<span data-word>{word}</span></Fragment>
            ))}
          </h2>
        </div>
      </div>
    </section>
  );
}

/**
 * The closing over the Praça dos Três Poderes at nightfall: the trial in large capitals and the way
 * back to the access card, pushed in as the page reaches its end.
 */
export function ClosingScene({ trialDays, children }: { trialDays: number; children?: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  useScene(section, ({ gsap }, root) => {
    const scrollTrigger = { trigger: root, start: "top bottom", end: "bottom bottom", scrub: 0.5 };
    gsap.fromTo("[data-plaza]", { scale: 1.16 }, { scale: 1, ease: "none", scrollTrigger });
    gsap.fromTo("[data-closing-title]", { y: 90 }, { y: 0, ease: "none", scrollTrigger });
  });
  return (
    <section ref={section} aria-labelledby="comece-title" className="relative min-h-[108vh] overflow-hidden">
      <div data-plaza className="absolute inset-0 will-change-transform">
        {/* eslint-disable-next-line @next/next/no-img-element -- a full-bleed painting */}
        <img src="/landing/praca-2560.webp" srcSet="/landing/praca-1280.webp 1280w, /landing/praca-2560.webp 2560w" sizes="100vw"
          alt="Pintura a óleo da Praça dos Três Poderes, em Brasília, ao anoitecer, com o Congresso Nacional no horizonte"
          loading="lazy" decoding="async" className="jx-cover object-[50%_70%]" />
      </div>
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(10_14_22/0.35)_0%,rgb(10_14_22/0)_40%,rgb(10_14_22/0.15)_70%,rgb(10_14_22/0.85)_100%)]" />
      <div className="relative flex min-h-[108vh] flex-col justify-between gap-16 px-[var(--jx-gutter)] pt-[18vh] pb-[var(--jx-gutter)]">
        <h2 id="comece-title" data-closing-title className="jx-display text-[clamp(44px,8.4vw,150px)] text-[var(--jx-pearl)]">
          <span className="block">Comece com</span>{" "}
          <span className="block md:pl-[16.666%]">{trialDays} dias grátis,</span>{" "}
          <span className="block md:pl-[33.333%]">sem cartão.</span>
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <a href="#acesso" data-access="criar" className="jx-button jx-button-sky">Testar grátis por {trialDays} dias</a>
          {children}
        </div>
      </div>
    </section>
  );
}
