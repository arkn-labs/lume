"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { loadGsap, useNearViewport } from "@/components/landing/use-gsap-when-near";
import { cn } from "@/lib/utils";

/*
 * The two drawings (public/media/mao-*.webp), 1600 by 1195, both drawn at the width --w. Where their
 * features are, as fractions of each: the reaching hand's index fingertip, and the star the offering
 * hand holds out (a layer of its own, so it can float). Each arm leaves its drawing at the edge it
 * comes from, so a drawing flush with the screen's edge has its arm come from the edge.
 *
 * Where they meet: on a wide screen each arm flush with its edge, the fingertip and the star
 * mirrored about the centre; on a narrow one, the two closer than that would allow, a fifth of a
 * drawing apart about the centre, the arms running past the edges. --tip is the fingertip's distance
 * from the left edge, and the star stands as far from the right one.
 */
const TIP = { x: 0.8825, y: 0.2891 };
const STAR = { left: 0.2304, top: 0.1674, width: 0.2033, x: 0.3316, y: 0.3055 };
const TIP_AT = `min(calc(var(--w) * ${(1 - STAR.x).toFixed(4)}), calc(50% - var(--w) * 0.11))`;
/** The tip and the star share a height; the band holds both drawings from the star's top to the offering arm's foot. */
const RATIO = 1195 / 1600;
const BAND = { top: 0.1506, height: 0.773 };
const SENTENCE = "Na Justisia, construímos o software jurídico que trabalha ao lado do advogado, e não no lugar dele.";

/**
 * The manifesto between two hands on the page itself: the person's, reaching in from the left edge,
 * and the Lume's, coming from the right with a star in its open palm. With motion allowed the section
 * holds the screen while the scroll brings the hands together, until the fingertip almost touches the
 * star, and the sentence above them lights up word by word as they come. Under reduced motion the
 * hands are already together and the sentence is whole.
 */
export function LandingManifesto() {
  const [scrolly, setScrolly] = useState(false);
  const section = useRef<HTMLElement>(null);
  const near = useNearViewport(section);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const sync = () => setScrolly(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const root = section.current;
    if (!near || !scrolly || !root) return;
    let cancelled = false;
    let ctx: { revert(): void } | undefined;
    void loadGsap().then(({ gsap, ScrollTrigger }) => {
      if (cancelled) return;
      ctx = gsap.context(() => {
        const stage = root.querySelector<HTMLElement>("[data-stage]")!;
        const width = () => stage.querySelector<HTMLElement>("[data-hand]")!.offsetWidth;
        // How far each hand starts from where they meet: a good part of its own width, or of the screen.
        const apart = () => Math.max(width() * 0.42, window.innerWidth * 0.22);
        // The words start dim, all of them, and light up one after another as the hands come.
        gsap.set("[data-word]", { opacity: 0.18 });
        const timeline = gsap.timeline({ defaults: { ease: "power2.out" } });
        timeline
          .fromTo("[data-hand='person']", { x: () => -apart(), y: () => width() * 0.04, rotation: -6 }, { x: 0, y: 0, rotation: 0, duration: 0.9 }, 0)
          .fromTo("[data-hand='lume']", { x: () => apart(), y: () => -width() * 0.05, rotation: 6 }, { x: 0, y: 0, rotation: 0, duration: 0.9 }, 0)
          .to("[data-word]", { opacity: 1, ease: "none", duration: 0.08, stagger: { amount: 0.66 } }, 0.04)
          // The star brightens a little as the fingertip arrives.
          .fromTo("[data-star]", { scale: 0.92 }, { scale: 1.1, ease: "power1.inOut", duration: 0.3 }, 0.66)
          .set({}, {}, 1);
        ScrollTrigger.create({ trigger: root, start: "top top", end: "bottom bottom", scrub: 0.6, animation: timeline, invalidateOnRefresh: true });
        // The star floats in the open palm all the while, out of step with the scroll.
        gsap.to("[data-star-float]", { y: -8, rotation: 4, duration: 2.8, ease: "sine.inOut", yoyo: true, repeat: -1 });
        ScrollTrigger.refresh();
      }, root);
    });
    return () => { cancelled = true; ctx?.revert(); };
  }, [near, scrolly]);

  return (
    <section ref={section} id="manifesto" aria-labelledby="manifesto-title" className={cn(scrolly ? "h-[260dvh]" : "py-24 lg:py-32")}>
      <div data-stage className={cn("relative flex flex-col items-center justify-center gap-8 overflow-hidden pt-16 [--w:104vw] md:[--w:min(60vw,calc((100dvh_-_400px)/0.58),1100px)] lg:gap-10",
        scrolly && "sticky top-0 h-dvh")}>
        <h2 id="manifesto-title" className="mx-auto max-w-[30ch] px-6 text-center font-(family-name:--font-lora) text-[30px] leading-[1.2] tracking-[-0.02em] text-balance sm:text-[44px] lg:text-[56px]">
          {SENTENCE.split(" ").map((word, index) => (
            <Fragment key={index}>{index > 0 && " "}<span data-word>{word}</span></Fragment>
          ))}
        </h2>

        {/* The hands, drawn on the page itself, each arm coming from its own edge of the screen. */}
        <div aria-hidden="true" className="relative w-full shrink-0" style={{ height: `calc(var(--w) * ${(RATIO * BAND.height).toFixed(4)})`, ["--tip" as string]: TIP_AT }}>
          <div data-hand="person" className="absolute origin-[0%_60%]"
            style={{ width: "var(--w)", left: `calc(var(--tip) - var(--w) * ${TIP.x})`, top: `calc(var(--w) * ${(-RATIO * BAND.top).toFixed(4)})` }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a drawing placed by its own geometry */}
            <img src="/media/mao-alcance.webp" alt="" width={1600} height={1195} loading="lazy" decoding="async" className="block h-auto w-full" />
          </div>
          <div data-hand="lume" className="absolute origin-[100%_70%]"
            style={{ width: "var(--w)", left: `calc(100% - var(--tip) - var(--w) * ${STAR.x})`, top: `calc(var(--w) * ${(-RATIO * (BAND.top + STAR.y - TIP.y)).toFixed(4)})` }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a drawing placed by its own geometry */}
            <img src="/media/mao-oferta.webp" alt="" width={1600} height={1195} loading="lazy" decoding="async" className="block h-auto w-full" />
            <div data-star className="absolute" style={{ left: `${STAR.left * 100}%`, top: `${STAR.top * 100}%`, width: `${STAR.width * 100}%` }}>
              <div data-star-float>
                {/* eslint-disable-next-line @next/next/no-img-element -- the star's own layer */}
                <img src="/media/mao-oferta-estrela.webp" alt="" width={325} height={335} loading="lazy" decoding="async" className="block h-auto w-full" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
