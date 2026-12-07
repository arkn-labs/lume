import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { sans } from "@/components/landing/fonts";
import { LumeLogo } from "@/components/lume-logo";
import { InstallApp } from "@/components/pwa-provider";
import { accessPath } from "@/lib/access-paths";
import { cn } from "@/lib/utils";

/** Shared public link and button tokens aligned with the Horizon square-ish HUD geometry. */
export const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const colorShift = "transition-colors duration-150 ease-(--ease)";
export const quietLink = cn(
  "inline-flex min-h-11 items-center rounded-[7px] px-3 text-[13.5px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground md:min-h-8",
  colorShift,
  focusRing,
);
export const inkPill = cn(
  "inline-flex min-h-11 items-center rounded-[7px] bg-primary px-3.5 text-[13.5px] font-medium text-primary-foreground hover:bg-primary/85 md:min-h-8",
  colorShift,
  focusRing,
);
const footerLink = cn(
  "inline-flex min-h-11 items-center rounded-[7px] px-2.5 text-[13.5px] text-muted-foreground hover:bg-accent hover:text-foreground md:min-h-8",
  colorShift,
  focusRing,
);

/** Where "Entrar" and "Criar conta" lead: the landing's own card in place, or the landing from elsewhere. */
type Access = "anchor" | "route";
const accessLink = (access: Access, mode: "entrar" | "criar") => access === "anchor"
  ? { href: "#acesso", "data-access": mode }
  : { href: accessPath(mode) };

/** The Horizon translucent header bar held at the top of public pages. */
export function PublicHeader() {
  return (
    <header className="sticky top-0 z-40 flex justify-center px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] print:hidden">
      <div className="horizon-hud-pill flex h-12 w-max items-center gap-1 rounded-[9px] py-1.5 pr-1.5 pl-2.5 shadow-[var(--shadow-float)]">
        <PublicHeaderLinks access="route" />
      </div>
    </header>
  );
}

/**
 * The contents of a public header bar. The landing's bar only appears after the hero, which already
 * shows the name, so it passes `wordmark={false}` and shows the logo alone.
 */
export function PublicHeaderLinks({ access, wordmark = true }: { access: Access; wordmark?: boolean }) {
  return (
    <>
      <Link prefetch={false} href="/" aria-label="Justisia, início" className={cn("inline-flex min-h-11 items-center gap-2 rounded-[7px] px-2 text-[15.5px] font-medium tracking-[-0.015em] text-foreground md:min-h-8", focusRing)}>
        <LumeLogo className="h-5" />
        {wordmark && <span className="max-sm:sr-only">Justisia</span>}
      </Link>
      <nav aria-label="Acesso" className="ml-2 flex items-center gap-1">
        <a {...accessLink(access, "entrar")} className={quietLink}>Entrar</a>
        <a {...accessLink(access, "criar")} className={inkPill}>Criar conta</a>
      </nav>
    </>
  );
}

/** The landing's footer: an obsidian bordered grid with the logo and links, over a nocturnal courthouse horizon. */
export function PublicFooter({ access = "route", className }: { access?: Access; className?: string }) {
  return (
    <footer className={cn("border-t border-line bg-background print:hidden", className)}>
      <div className="border-b border-line">
        <div className="mx-auto max-w-[1320px] px-3 sm:px-6">
          <div className="grid border-x border-line lg:grid-cols-5">
            <div className="flex flex-col items-center justify-center border-b border-line p-10 lg:border-r lg:border-b-0">
              <Link prefetch={false} href="/" aria-label="Justisia, início" className={cn("flex flex-col items-center gap-3 rounded-[10px] p-3 text-foreground", focusRing)}>
                <LumeLogo className="h-14" />
                <span className="text-[24px] leading-none font-medium tracking-[-0.03em] text-foreground">Justisia</span>
              </Link>
            </div>
            <nav aria-label="Rodapé" className="flex flex-wrap content-center items-center justify-center gap-x-1 gap-y-1 p-6 sm:p-10 lg:col-span-4 lg:justify-start">
              <a {...accessLink(access, "entrar")} className={footerLink}>Entrar</a>
              <a {...accessLink(access, "criar")} className={footerLink}>Criar conta</a>
              <Link prefetch={false} href="/planos" className={footerLink}>Planos</Link>
              <Link prefetch={false} href="/conferencia-de-citacoes" className={footerLink}>Conferência de citações</Link>
              <Link prefetch={false} href="/justisia-vs-chatgpt" className={footerLink}>Justisia vs. ChatGPT</Link>
              <Link prefetch={false} href="/justisia-vs-claude" className={footerLink}>Justisia vs. Claude</Link>
              <Link prefetch={false} href="/client" className={footerLink}>Portal do cliente</Link>
              <a href={access === "anchor" ? "#perguntas" : "/#perguntas"} className={footerLink}>Perguntas</a>
              <a href="mailto:contato@justisia.com.br" className={footerLink}>contato@justisia.com.br</a>
              <Link prefetch={false} href="/sobre" className={footerLink}>Sobre</Link>
              <Link prefetch={false} href="/politica-privacidade" className={footerLink}>Privacidade</Link>
              <Link prefetch={false} href="/termos-de-uso" className={footerLink}>Termos de uso</Link>
              <InstallApp label="Instalar a Justisia" className="rounded-[7px] text-[13.5px]" />
              <span className="px-2.5 text-[13px] text-subtle-foreground">© 2026 Justisia</span>
            </nav>
          </div>
        </div>
      </div>

      {/* Nocturnal dithered courthouse horizon fading smoothly out of the obsidian canvas. */}
      <div aria-hidden="true" className="relative aspect-[16/7] w-full overflow-hidden bg-[#0B1730] sm:aspect-[16/5.5]">
        <Image src="/media/footer-tribunal.webp" alt="" fill unoptimized sizes="100vw" loading="lazy" decoding="async" className="object-cover object-[50%_28%] opacity-55 brightness-[0.55] contrast-[1.18] saturate-[1.15]" />
        <div className="horizon-dither pointer-events-none absolute inset-0 text-[#C8DCFF]/[0.10]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-linear-to-b from-background via-background/75 to-transparent" />
      </div>
    </footer>
  );
}

/**
 * A public page outside the landing (legal pages, plans, comparisons, errors), unified under the
 * Horizon obsidian design language.
 */
export function PublicPage({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn(sans.className, "landing-horizon flex min-h-dvh flex-col bg-background text-foreground")}>
      <PublicHeader />
      <div className={cn("flex-1", className)}>{children}</div>
      <PublicFooter className="mt-20" />
    </div>
  );
}
