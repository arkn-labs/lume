"use client";

import Link from "next/link";
import { LumeMark } from "@/components/lume-mark";
import { LoopingVideo } from "@/components/looping-video";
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

/** Five seconds of an office at work, looping, in a frame that keeps the video's own 9:16. */
function AuthVideo({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("min-h-0 items-center", className)}>
      {/* The frame keeps the video's own 9:16, so no edge is cropped, and sits centred in the right half. */}
      <LoopingVideo src="/media/acesso.mp4" poster="/media/acesso.jpg" className="aspect-[9/16] w-[min(100%,calc((100dvh-3rem)*9/16))] rounded-2xl" />
    </div>
  );
}
