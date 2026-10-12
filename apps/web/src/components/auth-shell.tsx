"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LumeMark } from "@/components/lume-mark";
import { ThemeSwitch } from "@/components/theme-provider";
import { cn } from "@/lib/utils";

/**
 * The frame of the office's access screens: the mark and the theme on top, a centred heading over
 * one rounded card, and from `lg` the access video in a rounded frame on the right.
 */
export function AuthShell({ title, subtitle, children, footer }: { title: React.ReactNode; subtitle?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="type-lora grid min-h-dvh bg-canvas text-foreground lg:h-dvh lg:grid-cols-2">
      <div className="flex min-w-0 flex-col px-5 pt-[env(safe-area-inset-top)] pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-8 lg:overflow-y-auto lg:px-12">
        <header className="flex h-16 shrink-0 items-center justify-between lg:h-20">
          <Link href="/" className="-ml-2 inline-flex min-h-11 items-center gap-2.5 rounded-md px-2 text-[22px] tracking-[-0.02em] outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
            <LumeMark width={22} height={22} aria-hidden="true" />Lume
          </Link>
          <ThemeSwitch />
        </header>
        <main className="flex flex-1 flex-col items-center justify-center py-8 lg:py-12">
          <section aria-labelledby="auth-title" className="flex w-full max-w-[560px] flex-col items-center">
            <h1 id="auth-title" className="text-center text-[40px] leading-[1.08] font-normal tracking-[-0.025em] text-balance sm:text-[52px] lg:text-[60px]">{title}</h1>
            {subtitle && <p className="mt-3 max-w-[440px] text-center text-[17px] leading-snug text-muted-foreground text-balance">{subtitle}</p>}
            <div className="mt-8 w-full max-w-[440px] rounded-3xl border bg-card p-6 sm:p-8">{children}</div>
            {footer && <div className="mt-6 flex w-full max-w-[440px] flex-col items-center gap-3 text-center text-[15px]">{footer}</div>}
          </section>
        </main>
      </div>
      <AuthVideo className="hidden lg:flex lg:justify-center lg:p-6" />
    </div>
  );
}

/**
 * Five seconds of an office at work, looping. Only a wide screen loads it; until then, and under
 * reduced motion, the first frame stands still. Decorative, so it is hidden from assistive tech.
 */
function AuthVideo({ className }: { className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [wide, setWide] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { if (reduced.matches) element.pause(); else void element.play().catch(() => {}); };
    update();
    reduced.addEventListener("change", update);
    return () => reduced.removeEventListener("change", update);
  }, [wide]);

  return (
    <div aria-hidden="true" className={cn("min-h-0 items-center", className)}>
      {/* The frame keeps the video's own 9:16, so no edge is cropped, and sits centred in the right half. */}
      <div className="relative aspect-[9/16] w-[min(100%,calc((100dvh-3rem)*9/16))] overflow-hidden rounded-2xl bg-muted bg-[url(/media/acesso.jpg)] bg-cover bg-center">
        {wide && <video ref={video} src="/media/acesso.mp4" poster="/media/acesso.jpg" muted loop playsInline preload="auto" tabIndex={-1} className="absolute inset-0 size-full object-cover" />}
      </div>
    </div>
  );
}
