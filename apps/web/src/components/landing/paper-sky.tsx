"use client";

import { useEffect, useMemo, useRef } from "react";
import { loadGsap, useNearViewport } from "@/components/landing/use-gsap-when-near";
import { cn } from "@/lib/utils";

/*
 * The papers cut out of the landing's photograph (public/media/papeis/papel-N.webp) and their size in
 * it, and the photograph's clouds made for a light page (public/media/nuvens-dia.webp): a band of
 * 2220 by 447 that repeats seamlessly sideways. The papers were cut from a blue sky and keep its cast
 * in their shading; on the page they are drained of it, so they read as white paper.
 */
const PAPERS: Record<number, number> = { 1: 49, 2: 98, 3: 75, 4: 62, 5: 155, 6: 146, 7: 152, 8: 273, 9: 294 };

/**
 * One paper's flight across the box, in fractions of its width (x) and height (y): it enters past the
 * left edge low down and leaves past the right edge high up, bending through `via`. `at` and `span`
 * are when it starts and how long it takes, in fractions of the scroll; `size` is its width as a
 * fraction of the box's. Papers in front of the text are larger, faster and softly out of focus.
 */
type Flight = { n: number; size: number; at: number; span: number; from: [number, number]; via: [number, number]; to: [number, number]; spin: number; front?: boolean };

const FLIGHTS: Flight[] = [
  { n: 4, size: 0.04, at: 0.0, span: 0.42, from: [-0.06, 0.78], via: [0.42, 0.44], to: [1.06, 0.1], spin: 40 },
  { n: 2, size: 0.07, at: 0.06, span: 0.46, from: [-0.08, 0.92], via: [0.5, 0.56], to: [1.08, 0.24], spin: -36 },
  { n: 6, size: 0.09, at: 0.16, span: 0.44, from: [-0.1, 0.7], via: [0.38, 0.4], to: [1.1, -0.06], spin: 52 },
  { n: 3, size: 0.05, at: 0.28, span: 0.42, from: [-0.06, 0.84], via: [0.56, 0.5], to: [1.06, 0.2], spin: -44 },
  { n: 7, size: 0.1, at: 0.4, span: 0.44, from: [-0.1, 0.96], via: [0.44, 0.58], to: [1.1, 0.12], spin: 60 },
  { n: 1, size: 0.035, at: 0.5, span: 0.42, from: [-0.05, 0.72], via: [0.5, 0.38], to: [1.05, 0.06], spin: -30 },
  { n: 5, size: 0.1, at: 0.6, span: 0.4, from: [-0.1, 0.88], via: [0.46, 0.52], to: [1.1, 0.2], spin: 44 },
  { n: 9, size: 0.24, at: 0.08, span: 0.34, from: [-0.24, 1.04], via: [0.36, 0.48], to: [1.2, -0.18], spin: 32, front: true },
  { n: 8, size: 0.21, at: 0.36, span: 0.32, from: [-0.22, 0.86], via: [0.5, 0.36], to: [1.2, -0.12], spin: -38, front: true },
  { n: 6, size: 0.16, at: 0.64, span: 0.3, from: [-0.18, 1.0], via: [0.52, 0.5], to: [1.18, 0.0], spin: 56, front: true },
];

/** A fixed spread per paper, so each flutters in its own time but the same on every visit. */
const spread = (index: number, salt: number) => ((Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453) % 1 + 1) % 1;

/**
 * Papers in the wind and clouds at the foot of the box, drawn straight on the page. `layer` picks
 * the papers behind the box's text ("back", with the clouds) or in front of it ("front"); the two
 * layers share their timing, so place one under the text and one over it. As `track` (a selector for
 * an ancestor, the box itself by default) scrolls by, each paper crosses from the bottom left to the
 * top right, turning and tipping as it goes, and the clouds drift sideways. Under reduced motion the
 * papers behind rest scattered down the right side, clear of the text, and those in front stay away.
 */
export function PaperSky({ className, layer = "back", track }: { className?: string; layer?: "back" | "front"; track?: string }) {
  const scope = useRef<HTMLDivElement>(null);
  const near = useNearViewport(scope);
  const flights = useMemo(
    () => FLIGHTS.map((flight, index) => ({ ...flight, index })).filter((flight) => Boolean(flight.front) === (layer === "front")),
    [layer],
  );

  useEffect(() => {
    const root = scope.current;
    if (!near || !root) return;
    let cancelled = false;
    let ctx: { revert(): void } | undefined;
    let mm: { revert(): void } | undefined;
    void loadGsap().then(({ gsap }) => {
      if (cancelled) return;
      ctx = gsap.context(() => {
        const media = gsap.matchMedia();
        mm = media;
        const sheets = gsap.utils.toArray<HTMLElement>("[data-paper]", root);
        media.add("(prefers-reduced-motion: no-preference)", () => {
          const trigger = (track && root.closest<HTMLElement>(track)) || root;
          const flight = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger, start: "top bottom", end: "bottom top", scrub: 0.8, invalidateOnRefresh: true } });
          sheets.forEach((sheet, i) => {
            const { from, via, to, at, span, spin, index } = flights[i];
            const px = (f: number) => () => root.clientWidth * f;
            const py = (f: number) => () => root.clientHeight * f;
            flight
              .fromTo(sheet, { x: px(from[0]), y: py(from[1]), rotation: -spin * 0.4, autoAlpha: 1 }, { x: px(via[0]), y: py(via[1]), rotation: 0, duration: span / 2, immediateRender: true }, at)
              .to(sheet, { x: px(to[0]), y: py(to[1]), rotation: spin, duration: span / 2 }, at + span / 2);
            // The flutter: the sheet tips and turns over in the air, out of step with the others.
            gsap.to(sheet.firstElementChild, {
              rotationX: spread(index, 1) > 0.5 ? 28 : -24, rotationY: spread(index, 2) > 0.5 ? -32 : 26, rotation: spread(index, 3) > 0.5 ? 7 : -6,
              duration: 2.4 + spread(index, 4) * 1.6, ease: "sine.inOut", repeat: -1, yoyo: true, delay: -spread(index, 5) * 3, transformPerspective: 700,
            });
          });
          if (layer === "back") {
            gsap.fromTo("[data-clouds]", { xPercent: -4 }, { xPercent: -46, ease: "none", scrollTrigger: { trigger, start: "top bottom", end: "bottom top", scrub: 1.2 } });
          }
        });
        media.add("(prefers-reduced-motion: reduce)", () => {
          if (layer === "front") return;
          sheets.forEach((sheet, i) => gsap.set(sheet, {
            x: () => root.clientWidth * (0.62 + spread(flights[i].index, 6) * 0.3),
            y: () => root.clientHeight * (0.06 + (i / sheets.length) * 0.7),
            rotation: (spread(flights[i].index, 7) - 0.5) * 50, autoAlpha: 1,
          }));
        });
      }, root);
    });
    return () => { cancelled = true; mm?.revert(); ctx?.revert(); };
  }, [near, layer, track, flights]);

  return (
    <div ref={scope} aria-hidden="true" className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      {layer === "back" && (
        // Two bands side by side, so the drift never runs out of clouds; the second overlaps the first by a
        // pixel so their fractional widths never leave a hairline between them.
        <div data-clouds className="absolute bottom-0 left-0 flex h-[min(38vh,34vw)] w-max">
          {[0, 1].map((copy) => (
            // eslint-disable-next-line @next/next/no-img-element -- a decorative band sized by its height
            <img key={copy} src="/media/nuvens-dia.webp" alt="" width={2220} height={447} loading="lazy" decoding="async" className={cn("block h-full w-auto max-w-none", copy && "-ml-px")} />
          ))}
        </div>
      )}
      {flights.map(({ n, size, front, index }) => (
        <div key={index} data-paper className="invisible absolute top-0 left-0"
          style={{ width: `max(${size * 100}%, ${Math.round(PAPERS[n] * 0.42)}px)`, filter: `saturate(0.3) brightness(1.05)${front ? " blur(1.5px)" : ""}` }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a cutout sized by its box */}
          <img src={`/media/papeis/papel-${n}.webp`} alt="" loading="lazy" decoding="async" className="block w-full" />
        </div>
      ))}
    </div>
  );
}
