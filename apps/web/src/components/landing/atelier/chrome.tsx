"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LumeLogo } from "@/components/lume-logo";
import { loadGsap } from "@/components/landing/use-gsap-when-near";
import { NAV_ITEMS } from "@/components/landing/atelier/nav";
import { cn } from "@/lib/utils";


/**
 * Smooth wheel scrolling (Lenis) kept in step with GSAP's ScrollTrigger. Anchors glide to their
 * section. Under reduced motion, or on a touch screen, the browser's own scroll stays.
 */
export function SmoothScroll() {
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const fine = window.matchMedia("(pointer: fine)");
    if (!motion.matches || !fine.matches) return;
    let cancelled = false;
    let destroy: (() => void) | undefined;
    void Promise.all([import("lenis"), loadGsap()]).then(([{ default: Lenis }, { gsap, ScrollTrigger }]) => {
      if (cancelled) return;
      const lenis = new Lenis({ lerp: 0.11, anchors: true, autoRaf: false });
      lenis.on("scroll", ScrollTrigger.update);
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
      destroy = () => { gsap.ticker.remove(tick); lenis.destroy(); };
    });
    return () => { cancelled = true; destroy?.(); };
  }, []);
  return null;
}

/**
 * The opening curtain: the mark and the name on daylight paper, then the page. Pure CSS, so a slow
 * script never holds the page; the boot line before it skips it after the first visit in the tab,
 * and reduced motion never shows it.
 */
export function Curtain() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: "try{sessionStorage.getItem('jx-seen')?document.documentElement.setAttribute('data-jx-seen',''):sessionStorage.setItem('jx-seen','1')}catch(e){}" }} />
      <div className="jx-curtain" aria-hidden="true">
        <div className="flex flex-col items-center">
          <span data-mark className="text-[var(--jx-paper-ink)]"><LumeLogo className="h-14" /></span>
          <span data-word className="mt-6 pl-[0.32em] text-[15px] font-medium uppercase">Justisia</span>
        </div>
      </div>
    </>
  );
}

/** A hairline down the right edge that fills as the page is read. */
export function ScrollProgress() {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? Math.min(1, window.scrollY / max) : 0;
      if (bar.current) bar.current.style.transform = `scaleY(${progress})`;
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); };
  }, []);
  return (
    <div aria-hidden="true" className="fixed top-1/2 right-[calc(var(--jx-gutter)/2)] z-[46] hidden h-[34vh] w-px translate-x-1/2 -translate-y-1/2 bg-[rgb(14_20_32/0.14)] md:block">
      <div ref={bar} className="h-full w-full origin-top scale-y-0 bg-[var(--jx-paper-ink)]" />
    </div>
  );
}

/**
 * The page's header: frosted daylight paper once the page moves (or immediately on subpages).
 * "Entrar" and "Criar conta" open `/sign-in` and `/sign-up`.
 */
export function SiteHeader({ variant = "hero" }: { variant?: "hero" | "page" }) {
  const [scrolled, setScrolled] = useState(variant === "page");
  useEffect(() => {
    if (variant === "page") return;
    const sync = () => setScrolled(window.scrollY > 48);
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    return () => window.removeEventListener("scroll", sync);
  }, [variant]);

  const solid = variant === "page" || scrolled;
  const hrefFor = (href: string) => {
    if (variant === "hero") return href;
    return href === "#planos" ? "/planos" : `/${href}`;
  };

  return (
    <header className={cn(
      variant === "hero" ? "fixed inset-x-0 top-0" : "sticky top-0",
      "z-50 border-b pt-[env(safe-area-inset-top)] transition-[background-color,border-color,backdrop-filter] duration-500 print:hidden",
      solid
        ? "border-[var(--jx-paper-line)] bg-[rgb(244_244_240/0.88)] backdrop-blur-md"
        : "border-transparent bg-[linear-gradient(180deg,rgb(244_244_240/0.76)_0%,rgb(244_244_240/0.28)_72%,transparent_100%)]",
    )}>
      <div className="flex h-16 items-center justify-between gap-4 px-[var(--jx-gutter)]">
        <Link prefetch={false} href="/" aria-label="Justisia, início" className="inline-flex min-h-11 shrink-0 items-center gap-2.5 text-[17px] font-medium tracking-[-0.02em] text-[var(--jx-paper-ink)]">
          <LumeLogo className="h-6" />
          <span>Justisia</span>
        </Link>
        <nav aria-label="Seções" className="hidden items-center gap-1.5 lg:flex">
          {NAV_ITEMS.map(item => (
            <Link key={item.href} prefetch={false} href={hrefFor(item.href)} className="jx-chip bg-[rgb(244_244_240/0.55)] text-[12.5px] font-medium backdrop-blur-[2px]">
              {item.label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Acesso" className="flex items-center gap-2">
          <Link prefetch={false} href="/sign-in" className="jx-chip hidden bg-[rgb(244_244_240/0.65)] text-[12.5px] font-medium backdrop-blur-[2px] sm:inline-flex">Entrar</Link>
          <Link prefetch={false} href="/sign-up" className="jx-button jx-button-ink min-h-11 px-3.5 text-[12.5px] font-medium md:min-h-8">Criar conta</Link>
        </nav>
      </div>
    </header>
  );
}
