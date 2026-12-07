"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowDownIcon, CheckIcon } from "@/components/ui/icons";
import { useScene } from "@/components/landing/atelier/motion";
import { cn } from "@/lib/utils";

/**
 * The hero's painting: Lady Justice on her pedestal under a dawn sky (public/landing/justisia-*),
 * alive as a slow film where motion is allowed: on a computer an 8-second Veo cut upscaled to 1080p
 * by Flow, played forward and back so it loops without a seam, fades in over the painting once it
 * plays. AV1 first (justisia-film-1080.webm, 2.4 MB); H.264 for browsers without it (.mp4, 8.9 MB). A phone, or reduced motion, keeps the painting, breathing slowly where it may.
 */
function HeroPainting() {
  const film = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const video = film.current;
    if (!video) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      if (query.matches) { video.pause(); video.currentTime = 0; }
      else video.play().catch(() => undefined);
    };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- the LCP painting, sized by srcset */}
      <img src="/landing/justisia-2560.webp" srcSet="/landing/justisia-1280.webp 1280w, /landing/justisia-2560.webp 2560w" sizes="100vw"
        alt="Pintura a óleo de uma estátua de mármore da Justiça vendada, com a balança erguida, sobre um pedestal sob um céu de nuvens ao amanhecer"
        fetchPriority="high" decoding="async" className="jx-cover jx-breathe object-[72%_60%]" />
      {/* The film fades in over the painting once it plays, so the first frame never jumps. */}
      <video ref={film} muted loop playsInline preload="metadata" disablePictureInPicture aria-hidden="true" tabIndex={-1}
        onPlaying={() => setPlaying(true)}
        className={cn("jx-cover hidden object-[72%_60%] transition-opacity duration-[1600ms] ease-(--ease) lg:block", playing ? "opacity-100" : "opacity-0")}>
        <source src="/landing/justisia-film-1080.webm" type='video/webm; codecs="av01.0.08M.10"' media="(min-width: 1024px)" />
        <source src="/landing/justisia-film-1080.mp4" type="video/mp4" media="(min-width: 1024px)" />
      </video>
      <div className="absolute inset-0 bg-[linear-gradient(100deg,rgb(10_14_22/0.86)_0%,rgb(10_14_22/0.62)_32%,rgb(10_14_22/0.12)_62%,rgb(10_14_22/0)_80%)] max-lg:bg-[linear-gradient(180deg,rgb(10_14_22/0.7)_0%,rgb(10_14_22/0.35)_40%,rgb(10_14_22/0.85)_100%)]" />
      <div className="absolute inset-x-0 bottom-0 h-[30vh] bg-linear-to-b from-transparent to-[var(--jx-ink)]" />
    </div>
  );
}

const delay = (ms: number) => ({ "--jx-delay": `${ms}ms` }) as CSSProperties;

/**
 * The opening scene and the office's access (`#acesso`): the headline gathers over the painting, the
 * paragraph and the access card rise beside it. As the page scrolls the painting pushes in and the
 * copy lifts away. Under reduced motion it is still.
 */
export function HeroScene({ card, trialDays }: { card: ReactNode; trialDays: number }) {
  const section = useRef<HTMLElement>(null);

  useScene(section, ({ gsap }, root) => {
    const trigger = { trigger: root, start: "top top", end: "bottom top", scrub: 0.4 };
    gsap.to("[data-hero-paint]", { scale: 1.12, yPercent: -5, ease: "none", scrollTrigger: trigger });
    gsap.to("[data-hero-copy]", { y: -120, autoAlpha: 0.15, ease: "none", scrollTrigger: { ...trigger, end: "70% top" } });
  });

  return (
    <section ref={section} id="acesso" aria-labelledby="hero-title" className="relative isolate min-h-[116dvh] overflow-hidden">
      <div data-hero-paint className="absolute inset-0 -z-10 will-change-transform"><HeroPainting /></div>

      <div className="relative mx-auto flex min-h-dvh flex-col px-[var(--jx-gutter)] pt-[calc(clamp(96px,15vh,148px)+env(safe-area-inset-top))] pb-[clamp(28px,6vh,64px)]">
        <div data-hero-copy className="grid flex-1 grid-cols-1 gap-x-[var(--jx-gutter)] gap-y-10 lg:grid-cols-6">
          <div className="flex flex-col justify-between gap-10 lg:col-span-4">
            <h1 id="hero-title" className="text-[var(--jx-pearl)]">
              <span className="jx-display block text-[clamp(40px,10.4vw,64px)] md:text-[clamp(56px,6.6vw,124px)]">
                <span className="jx-kinetic block">Peticione sem medo</span>{" "}
                <span className="jx-kinetic block md:pl-[16.666%]" style={delay(1380)}>de citação</span>{" "}
                <span className="jx-kinetic block md:pl-[33.333%]" style={delay(1510)}>inventada.</span>
              </span>{" "}
              <span className="jx-rise mt-7 block max-w-[24ch] font-serif text-[clamp(22px,2.3vw,34px)] leading-[1.18] tracking-[-0.01em] text-[var(--jx-pearl)] italic md:pl-[16.666%] lg:max-w-none" style={delay(1700)}>
                Cada julgado conferido antes da peça sair.
              </span>
            </h1>

            <div className="jx-rise grid max-w-[520px] gap-4" style={delay(1850)}>
              <p className="text-[15.5px] leading-[1.6] text-[var(--jx-pearl)] sm:text-[16.5px]">
                Para advogados autônomos e pequenos escritórios: a Justisia lê os autos, redige no modelo Word do escritório e marca o que confere antes do protocolo.
              </p>
              <p className="flex items-center gap-2 text-[14.5px] font-medium text-[var(--jx-sky)]">
                <CheckIcon className="size-4 shrink-0" aria-hidden="true" />
                <span>Comece com {trialDays} dias grátis, sem cartão.</span>
              </p>
            </div>
          </div>

          <div className="jx-rise flex flex-col justify-end lg:col-span-2 lg:col-start-5" style={delay(2000)}>
            {card}
          </div>
        </div>

        <div className="jx-rise mt-12 flex flex-wrap items-center justify-between gap-4" style={delay(2150)}>
          <p className="jx-label inline-flex items-center gap-2.5 text-[var(--jx-pearl-dim)]">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--jx-sky)]" />
            <span>Beta aberto · <span className="text-[var(--jx-pearl)]">Justisia v0.1.0 com {trialDays} dias grátis para escritórios</span></span>
          </p>
          <a href="#citacoes" className="jx-chip gap-1.5 text-[12.5px] font-medium backdrop-blur-[2px]">
            Veja a conferência na prática<ArrowDownIcon className="size-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
