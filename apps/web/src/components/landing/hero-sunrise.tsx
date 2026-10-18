"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

// Registration wakes GSAP's ticker; Workers forbid timers during SSR imports (see reveal.tsx).
if (typeof window !== "undefined") gsap.registerPlugin(useGSAP);

const SEEN = "lume:intro";
const ATTRIBUTE = "data-landing-intro";

/**
 * Runs while the landing's HTML is parsed (BootScript): the first visit of a session, with motion
 * allowed, keeps the hero dark until its sunrise. globals.css hides `[data-intro]` and the arc, and
 * shows them anyway after a few seconds if the script below never runs.
 */
export const introScript = `try{if(!sessionStorage.getItem("${SEEN}")&&!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.setAttribute("${ATTRIBUTE}","")}catch(e){}`;

// Read once, before hydration: a later client navigation back to the landing skips the intro.
let introPending = typeof document !== "undefined" && document.documentElement.hasAttribute(ATTRIBUTE);

/**
 * The hero's arc. On a first visit it rises from below while the page waits, then the hero comes in
 * piece by piece (`[data-intro]`); afterwards it breathes, slowly, while the hero is on screen.
 * Under reduced motion it stands still.
 */
export function HeroSunrise({ className }: { className?: string }) {
  const arc = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const element = arc.current;
    if (!element) return;
    const root = document.documentElement;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      // A reverted run (React's development double mount, a change of the motion setting) starts nothing late.
      let live = true;
      const breathe = gsap.to(element, { scale: 1.04, yPercent: -1.5, duration: 7, ease: "sine.inOut", yoyo: true, repeat: -1, paused: true, transformOrigin: "50% 100%" });
      const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) breathe.play(); else breathe.pause(); });
      if (!introPending) {
        observer.observe(element);
        return () => observer.disconnect();
      }
      const pieces = document.querySelectorAll<HTMLElement>("[data-intro]");
      const intro = gsap.timeline({
        paused: true,
        onComplete: () => {
          if (!live) return;
          introPending = false;
          try { sessionStorage.setItem(SEEN, "1"); } catch { /* The intro only plays again next time. */ }
          observer.observe(element);
        },
      });
      intro
        .fromTo(element, { autoAlpha: 0, yPercent: 45, transformOrigin: "50% 100%" }, { autoAlpha: 1, yPercent: 0, duration: 1.8, ease: "expo.out" })
        .fromTo(pieces, { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: .8, ease: "power3.out", stagger: .12, clearProps: "opacity,visibility,transform" }, 1);
      // The tweens now hold the hidden state inline, so the CSS that hid it before the first paint can go.
      root.removeAttribute(ATTRIBUTE);
      // Lora first, so the card does not change shape as it appears; never more than a moment.
      void Promise.race([document.fonts?.ready, new Promise(resolve => setTimeout(resolve, 600))]).then(() => { if (live) intro.play(); });
      return () => { live = false; observer.disconnect(); };
    });
    return () => mm.revert();
  });

  return (
    <div aria-hidden="true" className={className}>
      <div ref={arc} data-hero-arc className="hero-arc absolute inset-0 will-change-transform [--sun-h:100%] [--sun-w:260%] sm:[--sun-w:160%] lg:[--sun-w:110%]" />
    </div>
  );
}
