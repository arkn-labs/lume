"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LumeLogo } from "@/components/lume-logo";
import { NAV_ITEMS } from "@/components/landing/atelier/nav";
import { cn } from "@/lib/utils";

/**
 * The public pages' header, drawn as the workspace's top bar: the mark and the name, the page's
 * sections, "Entrar" and the one ink action. Over the landing's sky it is clear with white chips;
 * once the page moves, or on any other public page, it sits on paper with a hairline.
 */
export function SiteHeader({ variant = "hero" }: { variant?: "hero" | "page" }) {
  const [scrolled, setScrolled] = useState(variant === "page");
  useEffect(() => {
    if (variant === "page") return;
    const sync = () => setScrolled(window.scrollY > 24);
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    return () => window.removeEventListener("scroll", sync);
  }, [variant]);

  const solid = variant === "page" || scrolled;
  const hrefFor = (href: string) => {
    if (variant === "hero") return href;
    return href === "#planos" ? "/planos" : `/${href}`;
  };
  const quiet = cn(
    "inline-flex min-h-11 items-center rounded-lg px-3 text-[14px] font-medium transition-colors duration-150 ease-(--ease) md:min-h-9",
    solid ? "text-muted-foreground hover:bg-accent hover:text-foreground" : "text-white/90 hover:bg-white/15 hover:text-white",
  );

  return (
    <header className={cn(
      variant === "hero" ? "fixed inset-x-0 top-0" : "sticky top-0",
      "z-50 border-b pt-[env(safe-area-inset-top)] transition-[background-color,border-color] duration-200 ease-(--ease) print:hidden",
      solid ? "border-line bg-background/88 backdrop-blur-md" : "border-transparent",
    )}>
      <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-4 px-[var(--jx-gutter)]">
        <Link prefetch={false} href="/" aria-label="Justisia, início"
          className={cn("inline-flex min-h-11 shrink-0 items-center gap-2.5 text-[17px] font-medium tracking-[-0.02em] transition-colors duration-150 ease-(--ease)", solid ? "text-foreground" : "text-white")}>
          <LumeLogo className="h-6" />
          <span>Justisia</span>
        </Link>
        <nav aria-label="Seções" className="hidden items-center gap-1 lg:flex">
          {NAV_ITEMS.map(item => (
            <Link key={item.href} prefetch={false} href={hrefFor(item.href)} className={quiet}>{item.label}</Link>
          ))}
        </nav>
        <nav aria-label="Acesso" className="flex items-center gap-1.5">
          <Link prefetch={false} href="/sign-in" className={cn(quiet, "hidden sm:inline-flex")}>Entrar</Link>
          <Link prefetch={false} href="/sign-up"
            className={cn("jx-button min-h-11 px-4 md:min-h-9", solid ? "jx-button-ink" : "jx-button-sky")}>Criar conta</Link>
        </nav>
      </div>
    </header>
  );
}
